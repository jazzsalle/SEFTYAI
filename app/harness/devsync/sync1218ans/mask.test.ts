// 개발서버 nia_ai-frontend/tests/mask.test.ts(b624f4d) 를 vitest 로 옮김 — 단언 그대로, 이름만 우리 것
import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import { splitMasks } from '@/lib/piiMask'

describe('splitMasks — 성명 가림 「○○○」(FUN-UFR-903005)', () => {
  it('셋 이상은 가림 자리로 나눈다', () => {
    assert.deepEqual(splitMasks('담당자 ○○○ 확인'), ['담당자 ', ' 확인'])
  })

  it('목록 기호 ○ 와 「○○」는 그대로 둔다', () => {
    assert.deepEqual(splitMasks('○ 배수 불량\n○○ 구간'), ['○ 배수 불량\n○○ 구간'])
  })
})
