import { ChatOpenAI } from '@langchain/openai'

/**
 * 创建通义千问对话模型。
 * 通过 DashScope OpenAI 兼容端点接入,模型名/密钥全部走配置注入。
 */
export function createChatModel(options: { model?: string; temperature?: number } = {}) {
  return new ChatOpenAI({
    model: options.model ?? process.env.LLM_MODEL_PRIMARY ?? 'qwen-plus',
    apiKey: process.env.DASHSCOPE_API_KEY ?? '',
    configuration: {
      baseURL: process.env.DASHSCOPE_BASE_URL ?? 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    },
    temperature: options.temperature ?? 0.7,
    maxRetries: 2,
  })
}
