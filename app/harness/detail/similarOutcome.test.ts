// 개발서버 nia_ai-frontend/tests/similarOutcome.test.ts(origin/dev) 를 vitest 로 옮김 — node:test 대신 vitest, 단언은 node:assert 그대로.
// 우리 이름(lib/similarOutcome)에 맞춰 상수 이름만 바꿨다(PascalCase → UPPER_SNAKE). npx vitest run harness/detail
// 유사사례 조회현황(FUN-UFR-401002) — 정상 0건과 미제공을 가르고, 건수는 T3Q 값 그대로.
// 실행: npm test
import assert from 'node:assert/strict'
import { describe, it } from "vitest"
import { similarCount, similarOutcome } from '@/lib/similarOutcome'

describe('similarOutcome', () => {
  it('사건이 하나라도 오면 ok', () => {
    assert.equal(similarOutcome({ status: 'SUCCESS', result: { total_count: 1, items: [{ event_master_id: 'E1' }] } }), 'ok')
  })

  it('NO_RESULT 는 정상 0건(empty)', () => {
    assert.equal(similarOutcome({ status: 'NO_RESULT', result: { total_count: 0, items: [] } }), 'empty')
    assert.equal(similarOutcome({ status: 'NO_RESULT' }), 'empty')
  })

  it('성공인데 0건이면 정상 0건(empty)', () => {
    assert.equal(similarOutcome({ status: 'SUCCESS', result: { total_count: 0, items: [] } }), 'empty')
  })

  it('DATA_NOT_AVAILABLE 은 미제공 — 0건으로 바꾸지 않는다', () => {
    assert.equal(similarOutcome({ status: 'DATA_NOT_AVAILABLE' }), 'unavailable')
  })

  it('결과 칸이 아예 없으면 미제공', () => {
    assert.equal(similarOutcome({ status: 'SUCCESS' }), 'unavailable')
  })

  it('빈 칸 사유가 DATA_NOT_AVAILABLE 이면 미제공', () => {
    assert.equal(
      similarOutcome({ status: 'PARTIAL_SUCCESS', result: { items: [] }, data_gaps: [{ reason: 'DATA_NOT_AVAILABLE' }] }),
      'unavailable',
    )
  })

  it('사건이 있으면 빈 칸 사유가 있어도 ok', () => {
    assert.equal(
      similarOutcome({ status: 'PARTIAL_SUCCESS', result: { items: [{ event_master_id: 'E1' }] }, data_gaps: [{ reason: 'DATA_NOT_AVAILABLE' }] }),
      'ok',
    )
  })
})

describe('similarCount', () => {
  it('T3Q total_count 를 그대로 쓴다', () => {
    assert.equal(similarCount({ total_count: 42, items: [{ event_master_id: 'E1' }] }), 42)
  })
  it('total_count 가 없으면 받은 건수', () => {
    assert.equal(similarCount({ items: [{}, {}] }), 2)
  })
  it('결과가 없으면 0', () => {
    assert.equal(similarCount(undefined), 0)
  })
})
