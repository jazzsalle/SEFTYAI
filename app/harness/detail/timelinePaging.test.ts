// 개발서버 nia_ai-frontend/tests/timelinePaging.test.ts(origin/dev) 를 vitest 로 옮김 — node:test 대신 vitest, 단언은 node:assert 그대로.
// 우리 이름(lib/timelinePaging)에 맞춰 상수 이름만 바꿨다(PascalCase → UPPER_SNAKE). npx vitest run harness/detail
// 사건 이력 더보기·이어받기 판정 — 화면설계서 SCR-UNE-204002 v1.5 슬라이드 59 ⑪ · 60 ② · 61, 기능분해도 FUN-UFR-501001.
// 실행: npm test
import assert from 'node:assert/strict'
import { describe, it } from "vitest"
import {
  appendPage,
  envelopeFailure,
  failPage,
  hasMoreToFetch,
  isTransientError,
  moreAction,
  reveal,
  showMoreButton,
  showPartialFail,
  showRetryButton,
  startFeed,
  TIMELINE_MAX_PAGES,
  type TimelineFeed,
} from '@/lib/timelinePaging'

const rows = (n: number, from = 0) => Array.from({ length: n }, (_, i) => from + i)
const apiErr = (status: number) => Object.assign(new Error('x'), { status })

/** 더보기를 끝까지 눌러 받은 것을 다 보인다(쪽 받기 포함). pages: 쪽 번호 → 그 쪽 기록 수. */
function drain(feed: TimelineFeed<number>, pages: Record<number, number>): TimelineFeed<number> {
  let f = feed
  for (let guard = 0; guard < 500; guard++) {
    const a = moreAction(f)
    if (a === 'none') return f
    if (a === 'reveal') f = reveal(f)
    else f = appendPage(f, { items: rows(pages[f.nextPage] ?? 0, f.items.length), total: null })
  }
  throw new Error('끝나지 않는다')
}

describe('startFeed — 처음 5건', () => {
  it('받은 것이 5건보다 많아도 5건만 보인다', () => {
    const f = startFeed({ items: rows(100), total: 230 })
    assert.equal(f.shown, 5)
    assert.equal(f.items.length, 100)
    assert.equal(f.total, 230)
  })

  it('5건보다 적게 받았으면 받은 만큼만 보인다', () => {
    assert.equal(startFeed({ items: rows(3), total: 3 }).shown, 3)
  })

  it('total_count 가 숫자가 아니면 null 로 둔다(지어내지 않는다)', () => {
    assert.equal(startFeed({ items: rows(3), total: null }).total, null)
  })
})

describe('moreAction — 더보기', () => {
  it('받아 둔 기록이 남았으면 5건 더 보인다', () => {
    const f = reveal(startFeed({ items: rows(100), total: 230 }))
    assert.equal(f.shown, 10)
  })

  it('받은 기록을 다 보이면 다음 쪽을 받는다', () => {
    const f = drain(startFeed({ items: rows(10), total: 25 }), {})
    // 받은 10건을 다 보였고 total 25 에 못 미치니 이어받기 차례
    assert.equal(f.shown, 10)
    assert.equal(moreAction(f), 'none') // drain 은 빈 쪽을 받아 멈췄다
  })

  it('받은 기록을 다 보이기 전에는 쪽을 받지 않는다', () => {
    const f = startFeed({ items: rows(10), total: 25 })
    assert.equal(moreAction(f), 'reveal')
    assert.equal(moreAction(reveal(f)), 'fetch')
  })

  it('쪽을 받으면 이어 붙이고 5건 더 보인다', () => {
    const f0 = reveal(startFeed({ items: rows(10), total: 25 }))
    const f = appendPage(f0, { items: rows(10, 10), total: 25 })
    assert.equal(f.items.length, 20)
    assert.equal(f.shown, 15)
    assert.equal(f.nextPage, 3)
    assert.deepEqual(f.items.slice(10, 12), [10, 11])
  })

  it('전체 건수와 같아질 때까지 받고 나면 버튼이 사라지고 표출 건수는 total_count 와 같다', () => {
    const f = drain(startFeed({ items: rows(100), total: 230 }), { 2: 100, 3: 30 })
    assert.equal(f.items.length, 230)
    assert.equal(f.shown, 230)
    assert.equal(f.total, 230)
    assert.equal(moreAction(f), 'none')
    assert.equal(showMoreButton(f), false)
  })

  it('total_count 가 없으면 이어받지 않는다', () => {
    const f = drain(startFeed({ items: rows(7), total: null }), { 2: 100 })
    assert.equal(f.items.length, 7)
  })

  it('빈 쪽을 받으면 더 받지 않는다(끝없이 돌지 않는다)', () => {
    const f = appendPage(reveal(startFeed({ items: rows(5), total: 50 })), { items: [], total: 50 })
    assert.equal(f.exhausted, true)
    assert.equal(hasMoreToFetch(f), false)
  })

  it('쪽 수 한도를 넘으면 더 받지 않는다', () => {
    const f = { ...startFeed({ items: rows(5), total: 99999 }), nextPage: TIMELINE_MAX_PAGES + 1 }
    assert.equal(hasMoreToFetch(f), false)
  })
})

describe('실패 — 슬라이드 60 ② · 61', () => {
  const base = reveal(startFeed({ items: rows(5), total: 25 }))

  it('일시 오류면 받은 기록·쪽 번호를 그대로 두고 알럿과 다시 시도가 나온다', () => {
    const f = failPage(base, apiErr(503))
    assert.equal(f.items.length, 5)
    assert.equal(f.nextPage, 2)
    assert.equal(showPartialFail(f, false), true)
    assert.equal(showRetryButton(f, false), true)
    assert.equal(showMoreButton(f), false)
  })

  it('다시 받는 동안에는 다시 시도 버튼과 알럿을 숨긴다', () => {
    const f = failPage(base, apiErr(0))
    assert.equal(showRetryButton(f, true), false)
    assert.equal(showPartialFail(f, true), false)
  })

  it('일시 오류가 아니면 알럿만 나오고 다시 시도 버튼은 숨긴다', () => {
    const f = failPage(base, apiErr(403))
    assert.equal(showPartialFail(f, false), true)
    assert.equal(showRetryButton(f, false), false)
    assert.equal(showMoreButton(f), false)
  })

  it('다시 받기가 성공하면 알럿이 사라지고 못 받은 쪽부터 이어진다', () => {
    const failed = failPage(base, apiErr(500))
    const f = appendPage(failed, { items: rows(20, 5), total: 25 })
    assert.equal(f.failure, null)
    assert.equal(f.items.length, 25)
    assert.equal(showPartialFail(f, false), false)
  })

  it('다시 받기가 또 실패하면 알럿이 유지되고 쪽 번호는 그대로다', () => {
    const f = failPage(failPage(base, apiErr(500)), apiErr(0))
    assert.equal(f.nextPage, 2)
    assert.equal(showPartialFail(f, false), true)
  })

  it('실패해도 받아 둔 기록이 남았으면 더보기는 계속 된다', () => {
    const f = failPage(startFeed({ items: rows(100), total: 230 }), apiErr(500))
    assert.equal(showMoreButton(f), true)
  })
})

describe('isTransientError', () => {
  it('통신(0)·시간초과(408)·서버(5xx)는 일시 오류다', () => {
    for (const s of [0, 408, 500, 502, 503, 504]) assert.equal(isTransientError(apiErr(s)), true, String(s))
  })

  it('요청·권한·없음 등 그 밖의 오류와 모르는 값은 아니다', () => {
    for (const s of [400, 401, 403, 404, 422]) assert.equal(isTransientError(apiErr(s)), false, String(s))
    assert.equal(isTransientError(new Error('x')), false)
    assert.equal(isTransientError(null), false)
  })
})

// ── 우리 꼴에 맞춘 판정(개발서버에 없는 시험) ──

describe('isTransientError — 우리 프록시 · 브라우저 꼴', () => {
  it('연결 끊김(fetch 가 status 없이 던지는 TypeError)은 일시 오류다 — 개발서버 status 0 자리', () => {
    assert.equal(isTransientError(new TypeError('Failed to fetch')), true)
  })
  it('그만둔 요청(AbortError)은 일시 오류가 아니다', () => {
    assert.equal(isTransientError(new DOMException('그만', 'AbortError')), false)
  })
  it('우리 프록시가 봉투 없는 실패를 바꾼 502 는 일시 오류다', () => {
    assert.equal(isTransientError(apiErr(502)), true)
  })
})

describe('envelopeFailure — 프록시가 200 으로 넘긴 실패 봉투를 개발서버처럼 HTTP 상태로', () => {
  it('TIMEOUT 504 · UPSTREAM_ERROR 502 · FORBIDDEN 403 · NO_RESULT 404', () => {
    assert.deepEqual(envelopeFailure({ status: 'TIMEOUT' }), { status: 504 })
    assert.deepEqual(envelopeFailure({ status: 'UPSTREAM_ERROR' }), { status: 502 })
    assert.deepEqual(envelopeFailure({ status: 'FORBIDDEN' }), { status: 403 })
    assert.deepEqual(envelopeFailure({ status: 'NO_RESULT' }), { status: 404 })
    assert.equal(isTransientError(envelopeFailure({ status: 'TIMEOUT' })), true)
    assert.equal(isTransientError(envelopeFailure({ status: 'FORBIDDEN' })), false)
  })
  it('정상 · 일부 제공 · 미제공은 실패가 아니다(빈 쪽이면 더 받을 것이 없다고 본다)', () => {
    for (const status of ['SUCCESS', 'PARTIAL_SUCCESS', 'DATA_NOT_AVAILABLE']) assert.equal(envelopeFailure({ status }), null)
    assert.equal(envelopeFailure(null), null)
  })
})
