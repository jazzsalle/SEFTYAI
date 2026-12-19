// 개발서버 nia_ai-frontend/tests/caseLinks.test.ts(b624f4d) 를 vitest 로 옮김 — 단언 그대로, 이름만 우리 것
// 유사사례 카드 — 답 표의 링크 표식은 이름만(FUN-UFR-303010). 실행: npm test
import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import { parseCases } from '@/lib/similarCases'

describe('parseCases', () => {
  it('사례 이름에 든 [이름](#ref:r1) 은 이름만 남긴다', () => {
    const set = parseCases(
      [
        '| 순위 | 사례 | 최대 1시간 강수량 |',
        '|---|---|---|',
        '| 1 | [2020년 7월 10일 호우](#ref:r1) | 54.8mm |',
        '| 2 | [2021년 7월 5~8일 호우](#ref:r2) | 43.5mm |',
      ].join('\n'),
    )
    assert.deepEqual(set?.cases.map((c) => c.name), ['2020년 7월 10일 호우', '2021년 7월 5~8일 호우'])
  })
})
