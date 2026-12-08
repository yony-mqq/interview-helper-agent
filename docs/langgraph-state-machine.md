# Interview Agent 中 LangGraph 状态机的实现分析

> 状态：当前实现分析
>
> 分析日期：2026-12-08
>
> 依据代码：`packages/ai-engine/src/graph/interviewGraph.ts`

## 1. 结论

本项目使用 `StateGraph` 实现的是一个**单次请求内、带共享状态的有限流程状态机**。

它不像传统有限状态机那样只维护一个 `currentState` 字符串，而是同时维护两部分内容：

1. **控制状态**：当前执行到哪个节点，以及下一步通过哪条边转移。
2. **数据状态**：问题、意图分类、检索上下文和最高相似度等业务数据。

当前流程可以概括为：

```text
意图分类状态
    ├─ 简历相关问题 → 知识库检索状态 → 结束
    ├─ 社交寒暄问题 → 结束
    └─ 无关问题     → 结束
```

其中 `category` 是状态转移的守卫条件，决定是否执行有外部副作用的检索节点。

需要明确的是：当前图只负责“意图分类和条件检索”，最终答案生成仍在图外完成。

## 2. 状态机概念与代码的对应关系

| 状态机概念 | 当前项目中的实现                                |
| ---------- | ----------------------------------------------- |
| 状态集合   | `START`、`think`、`retrieve`、`END` 等运行位置  |
| 数据状态   | `InterviewState` 中定义的字段                   |
| 初始状态   | `START` 以及 `graph.invoke()` 传入的初始对象    |
| 状态转移   | `addEdge()` 和 `addConditionalEdges()`          |
| 转移条件   | 条件边读取 `state.category` 的结果              |
| 状态动作   | `think` 调用意图分类，`retrieve` 调用知识库检索 |
| 终止状态   | `END`                                           |
| 状态合并   | 节点返回状态补丁，由 LangGraph 写回状态通道     |

## 3. 共享状态定义

完整状态定义位于
[`interviewGraph.ts`](../packages/ai-engine/src/graph/interviewGraph.ts)：

```ts
const InterviewState = Annotation.Root({
  question: Annotation<string>,
  thought: Annotation<string>,
  category: Annotation<IntentCategory>,
  context: Annotation<string>,
  topScore: Annotation<number>,
})
```

一次请求的初始状态类似：

```ts
{
  question: '你做过什么项目？',
  thought: '',
  category: 'resume_related',
  context: '',
  topScore: 0,
}
```

节点接收当前状态快照，只返回需要更新的字段：

```ts
// think 节点的返回值
{
  thought: '识别为简历相关问题，需要检索知识库辅助回答。',
  category: 'resume_related',
}

// retrieve 节点的返回值
{
  context: '...检索到的简历内容...',
  topScore: 0.82,
}
```

LangGraph 会把节点返回的局部更新合并到当前状态中，再把新状态传给后续节点。

当前代码没有自定义 reducer，因此每个字段采用默认的“最后一次写入生效”语义。

## 4. 图结构与状态转移

当前图的拓扑为：

```mermaid
flowchart LR
    S([START]) --> T[think]
    T -->|category = resume_related| R[retrieve]
    T -->|category = social 或 off_topic| E([END])
    R --> E
```

各节点的作用如下：

- `START`：初始状态，接收本次面试问题。
- `think`：调用轻量模型进行意图分类，写入 `thought` 和 `category`。
- `retrieve`：读取 `question`，检索知识库，写入 `context` 和 `topScore`。
- `END`：终止状态，返回最终状态快照。

节点内部的模型调用和知识库调用属于状态动作；只有节点返回的值才会成为新的图状态。

## 5. 条件边体现状态机守卫

核心条件边如下：

```ts
.addConditionalEdges(
  'think',
  state => (state.category === 'resume_related' ? 'retrieve' : END),
  {
    retrieve: 'retrieve',
    [END]: END,
  }
)
```

可以把条件边理解为状态转移函数：

```text
δ(think, category = resume_related) = retrieve
δ(think, category = social)         = END
δ(think, category = off_topic)      = END
δ(retrieve, 任意状态)               = END
```

完整的状态转移表如下：

| 当前节点            | 转移条件                    | 下一个节点 | 状态变化                   |
| ------------------- | --------------------------- | ---------- | -------------------------- |
| `START`             | 无条件                      | `think`    | 写入初始问题               |
| `think` 执行完成    | `category = resume_related` | `retrieve` | 写入 `thought`、`category` |
| `think` 执行完成    | `category = social`         | `END`      | 写入 `thought`、`category` |
| `think` 执行完成    | `category = off_topic`      | `END`      | 写入 `thought`、`category` |
| `retrieve` 执行完成 | 无条件                      | `END`      | 写入 `context`、`topScore` |

这套条件转移的实际价值是：只有简历相关问题才执行 Embedding 和 Qdrant 检索；寒暄和无关问题直接结束，避免不必要的模型和数据库调用。

## 6. 一次请求的运行机制

入口函数 `runInterviewAgent()` 调用：

```ts
state = await graph.invoke({
  question: input.question,
  thought: '',
  category: 'resume_related',
  context: '',
  topScore: 0,
})
```

一次状态机运行大致分为以下步骤：

```text
1. 写入初始状态
2. 从 START 进入 think
3. think 完成意图分类并返回状态补丁
4. LangGraph 合并状态补丁，生成新状态
5. 条件边读取 state.category
6. 简历相关问题进入 retrieve，其余问题进入 END
7. retrieve 完成检索、返回 context 和 topScore
8. 没有后续可执行节点时进入 END
9. graph.invoke() 返回最终状态对象
```

底层运行时采用类似 Pregel 的超步执行模型：

```text
准备当前节点任务
    ↓
执行节点
    ↓
收集节点状态写入
    ↓
应用状态更新
    ↓
根据边和条件准备下一批任务
    ↓
没有后续任务时结束
```

当前图没有并行分叉，因此每次只执行一个业务节点，形成顺序执行流程。

## 7. 图状态与对话记忆的区别

当前 LangGraph 状态是**一次性、瞬时状态**：

- 编译图时没有配置 Checkpointer。
- 调用时没有传入 `thread_id`。
- 每次 `graph.invoke()` 都创建独立的初始状态。
- 执行完成后不会保存 `category`、`context` 或 `topScore`。
- 下一次请求不会自动恢复上一次的图状态。

对话历史由图外机制提供：

- `input.history` 传入历史消息。
- `input.summary` 传入压缩摘要。
- API 侧通过数据库维护会话和消息。

因此，LangGraph 状态和业务对话记忆是两层不同的状态：

```text
LangGraph 状态：一次问答流程内部的执行状态
业务对话记忆：跨多次请求持久化的消息和摘要
```

## 8. 当前状态机的边界

当前实现体现了状态机思想，但边界需要准确描述：

1. 图是有向无环流程，没有循环、失败重试和工具调用循环。
2. `answer` 节点不在编译后的图中。
3. 最终回答在图执行结束后通过 `model.stream()` 生成。
4. SSE 事件流由图外 `AsyncGenerator` 和 NestJS Controller 发送。
5. 图状态没有持久化，也没有人工中断和恢复能力。

当前完整过程应理解为：

```text
runInterviewAgent
    ├─ 图内：think → 条件检索 → END
    └─ 图外：判断类别 → 构造 Prompt → LLM 流式回答 → 输出 SSE
```

## 9. 设计价值与局限

当前设计的主要价值：

- 意图分类、知识库检索和终止条件被显式拆分。
- `category` 直接控制检索分支，避免无关问题触发外部检索。
- 状态字段和节点输入输出边界比较清晰。
- 后续增加答案生成、引用校验、重试或人工确认节点时，可以继续扩展图结构。

当前设计的局限：

- 就现有两三个步骤而言，普通异步函数也可以实现。
- 没有 Checkpointer、循环和工具调用循环，LangGraph 的高级状态能力尚未使用。
- 实际答案生成仍在图外，图和注释中的 `think → retrieve → answer` 并不完全一致。

因此更准确的项目描述是：

> 项目使用 LangGraph `StateGraph` 将意图分类和条件知识库检索实现为一次请求内的有状态工作流；分类结果作为状态守卫控制检索分支，但最终回答生成、SSE 输出和跨轮对话记忆仍在图外完成。
