# interview-agent Specs

本目录记录 AI Agent monorepo 的目标架构、核心契约和需求验收标准，内容根据成熟参考项目梳理。

> 本目录不是当前代码完成度清单。目标设计使用“目标”或“建议”标识；具体已实现能力始终以源码、测试和 package.json 为准。

## 文档索引

- `00-product-context.md`：产品目标、角色、范围与核心业务流程。
- `01-system-architecture.md`：应用、共享包、外部服务及依赖边界。
- `02-ai-engine-and-workflow.md`：工作流模型、执行语义、AI 和知识库。
- `03-plugin-system.md`：插件协议、加载、权限和生命周期。
- `04-api-and-data.md`：API、认证、响应和核心数据模型。
- `05-feature-spec-template.md`：新需求 Spec 模板。

## Spec 状态

- `Proposed`：建议方案，尚未确认。
- `Accepted`：已确认，允许据此实现。
- `Implemented`：代码和验证已完成。
- `Deprecated`：不再使用，仅保留历史决策。

当前 00～04 是目标架构基线，不应自动标记为 Implemented。每个新需求在独立 Spec 中维护状态、负责人、验收结果和关联变更。

## 开发流程

```text
阅读领域 Spec
  → 明确需求范围与验收标准
  → 复杂需求创建 Feature Spec
  → 实现和测试
  → 更新 Spec 与验证结果
  → 提交和必要的 Changeset
```

跨模块契约、数据库、工作流节点、插件权限和公共 API 变化必须先更新 Spec。局部修复不必为了流程增加无效文档。
