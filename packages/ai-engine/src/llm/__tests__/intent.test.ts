import { describe, expect, it } from 'vitest'

import { intentThought, parseIntentCategory } from '../intent'

describe('parseIntentCategory', () => {
  it('解析合法分类', () => {
    expect(parseIntentCategory('{"category":"social","reason":"问候"}')).toBe('social')
    expect(parseIntentCategory('```json\n{"category":"off_topic"}\n```')).toBe('off_topic')
    expect(parseIntentCategory('{"category":"resume_related"}')).toBe('resume_related')
  })

  it('解析失败或非法分类时保守回退为 resume_related', () => {
    expect(parseIntentCategory('not a json')).toBe('resume_related')
    expect(parseIntentCategory('{"category":"other"}')).toBe('resume_related')
    expect(parseIntentCategory('')).toBe('resume_related')
  })
})

describe('intentThought', () => {
  it('每个分类都有可展示的思考文本', () => {
    expect(intentThought('social')).toContain('寒暄')
    expect(intentThought('off_topic')).toContain('无关')
    expect(intentThought('resume_related')).toContain('知识库')
  })
})
