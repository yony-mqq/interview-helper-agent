import { describe, expect, it } from 'vitest'

import { isSelfIntroductionQuestion } from '../interviewGraph'

describe('isSelfIntroductionQuestion', () => {
  it('识别常见自我介绍表达', () => {
    expect(isSelfIntroductionQuestion('做一下自我介绍')).toBe(true)
    expect(isSelfIntroductionQuestion('请简单介绍一下你自己')).toBe(true)
    expect(isSelfIntroductionQuestion('说说你的个人背景')).toBe(true)
    expect(isSelfIntroductionQuestion('你是谁')).toBe(true)
  })

  it('不把普通项目介绍误判为自我介绍', () => {
    expect(isSelfIntroductionQuestion('介绍一下接送列表架构')).toBe(false)
    expect(isSelfIntroductionQuestion('介绍一个你主导的项目')).toBe(false)
  })
})
