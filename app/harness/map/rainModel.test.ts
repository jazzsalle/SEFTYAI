// 개발서버 tests/rainModel.test.ts 를 vitest 로 옮김(내용 그대로 — node:test → vitest). npx vitest run harness/map/rainModel.test
// 강우막대 「비가 이만큼 오면」 — 기능분해도 V1.88 FUN-UFR-706002(막대) · 706003(점),
// 정의서 수정안 UFR-004-002-03 No.415~430, PM 시연(강우막대_시연.html)의 규칙.
// 실행: npm test
import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import {
  RainWindows,
  barMax,
  fitBox,
  geoBox,
  litRecs,
  noDataText,
  periodText,
  summarize,
  viewPoints,
  weakest,
} from '@/lib/rainModel'
import type { RainPoint, RainRec } from '@/lib/rainTypes'

const rec = (over: Partial<RainRec> = {}): RainRec => ({
  event: '2025년 7.16.~7.20. 호우',
  from: '2025-07-16',
  to: '2025-07-20',
  station: '영천',
  stationId: '281',
  v3: 45.1,
  v12: 78.6,
  v24: null,
  total: 200.9,
  pub: [{ id: 'FD-1', name: '도림동 392' }],
  prv: null,
  fire: [],
  ...over,
})

const point = (id: string, recs: RainRec[], name = id): RainPoint => ({
  id,
  name,
  fullName: `경상북도 영천시 ${name}`,
  lon: 128.9,
  lat: 36,
  precision: 'dong_center',
  recs,
})

const w3 = RainWindows['3h']

describe('viewPoints — 사유재산 켜고 끄기 · 강우 자료 없음', () => {
  it('사유재산을 끄면 사유재산만 있는 점은 빠지고, 섞인 기록은 사유재산만 지운다', () => {
    const points = [
      point('A', [rec({ pub: [], prv: { n: 3, kinds: [{ kind: '주택', count: 3 }] } })]),
      point('B', [rec({ prv: { n: 1, kinds: [{ kind: '농경지', count: 1 }] } })]),
    ]
    const off = viewPoints(points, false, w3)
    assert.deepEqual(off.map((p) => p.id), ['B'])
    assert.equal(off[0].recs[0].prv, null)
    assert.equal(off[0].kind, 'dmg')

    const on = viewPoints(points, true, w3)
    assert.deepEqual(on.map((p) => [p.id, p.kind]), [['A', 'prv'], ['B', 'dmg']])
  })

  it('119 신고만 있는 점은 119 로 그린다', () => {
    const [p] = viewPoints([point('C', [rec({ pub: [], fire: [{ id: 'FR-1' }] })])], false, w3)
    assert.equal(p.kind, '119')
  })

  it('강우 값이 하나도 없으면 무채색 까닭을 단다 — 0 으로 바꾸지 않는다', () => {
    const [p] = viewPoints([point('D', [rec({ v3: null, v12: null, total: null, station: '신녕' })])], false, w3)
    assert.equal(p.nodata, '가까운 신녕 관측소의 그 기간(2025년 7.16.~7.20.) 강우 자료 없음')
    assert.equal(weakest(p.recs, 'v3'), null)
  })

  it('24시간 탭은 T3Q 의 최대 24시간 값으로 켜진다(v1.1)', () => {
    const [p] = viewPoints([point('E', [rec({ v24: 98.5 })])], false, RainWindows['24h'])
    assert.equal(RainWindows['24h'].ready, true)
    assert.equal(p.nodata, undefined)
    assert.equal(weakest(p.recs, 'v24'), 98.5)
  })

  it('24시간 값이 없는 점은 그 탭에서만 무채색이다', () => {
    const [p] = viewPoints([point('E', [rec()])], false, RainWindows['24h'])
    assert.equal(p.nodata, noDataText(p.recs[0], RainWindows['24h']))
  })
})

describe('켜짐 — 가장 약한 비 · 누적 보기 · 강우량별 보기', () => {
  const p = viewPoints(
    [point('F', [rec({ v3: 99, event: '2024년 7.8.~19. 호우' }), rec({ v3: 45.1, fire: [{ id: 'FR-1' }, { id: 'FR-2' }] })])],
    false,
    w3,
  )[0]

  it('한 곳에 기록이 여럿이면 가장 약한 비에서 켜진다', () => {
    assert.equal(weakest(p.recs, 'v3'), 45.1)
    assert.equal(litRecs(p, w3, 45, 'cum').length, 0)
    assert.equal(litRecs(p, w3, 45.5, 'cum').length, 1)
    assert.equal(litRecs(p, w3, 100, 'cum').length, 2)
  })

  it('강우량별 보기는 막대 바로 아래 구간(cap 의 10%)만 켠다', () => {
    // 3시간 cap 120 → 12mm 구간. 100mm 이면 88~100mm 만.
    assert.deepEqual(litRecs(p, w3, 100, 'band').map((r) => r.v3), [99])
    assert.deepEqual(litRecs(p, w3, 50, 'band').map((r) => r.v3), [45.1])
  })

  it('끝 칸 「그 이상」이면 값이 있는 곳은 모두 켜진다', () => {
    const max = barMax(w3)
    assert.ok(max > w3.cap)
    assert.equal(litRecs(p, w3, max, 'cum').length, 2)
  })

  it('요약은 켜진 기록의 공공시설·119 를 센다', () => {
    const s = summarize([p], w3, 50, 'cum')
    assert.equal(s.on.length, 1)
    assert.equal(s.pub, 1)
    assert.equal(s.reports, 2)
    assert.equal(s.tags.get('F'), 2)
    assert.ok(s.front.has('F'))
  })

  it('강우 자료 없는 곳은 켜지지 않고 따로 센다', () => {
    const nd = viewPoints([point('G', [rec({ v3: null, v12: null })])], false, w3)
    const s = summarize(nd, w3, barMax(w3), 'cum')
    assert.equal(s.on.length, 0)
    assert.equal(s.noData.length, 1)
  })
})

describe('periodText', () => {
  it('같은 해는 「2025.7.16.~7.20.」', () => {
    assert.equal(periodText(rec()), '2025.7.16.~7.20.')
  })
})

// FUN-UFR-706001 「받은 뒤 지도를 기준지역 행정경계로 맞춘다」(기능분해도 V1.91) — 경계를 못 받았을 때만 점 범위로 대신.
describe('fitBox — 지도를 기준지역 행정경계로 맞춤', () => {
  // 영천시 둘레를 흉내 낸 MultiPolygon(경도, 위도) — 점들보다 넓다.
  const boundary = {
    type: 'FeatureCollection' as const,
    features: [
      {
        type: 'Feature' as const,
        properties: {},
        geometry: {
          type: 'MultiPolygon',
          coordinates: [
            [[[128.75, 35.85], [129.1, 35.85], [129.1, 36.15], [128.75, 36.15], [128.75, 35.85]]],
            [[[128.8, 35.8], [128.9, 35.8], [128.9, 35.9], [128.8, 35.8]]],
          ],
        },
      },
    ],
  }
  const pts = [
    { lat: 35.97, lon: 128.94 },
    { lat: 36.01, lon: 128.99 },
  ]

  it('행정경계가 있으면 점이 아니라 경계 범위로 맞춘다', () => {
    const f = fitBox(boundary, pts)
    assert.equal(f?.by, 'region')
    assert.deepEqual(f?.box, [
      [35.8, 128.75],
      [36.15, 129.1],
    ])
  })

  it('경계를 받지 못했으면(null) 점들의 범위로 대신한다', () => {
    const f = fitBox(null, pts)
    assert.equal(f?.by, 'points')
    assert.deepEqual(f?.box, [
      [35.97, 128.94],
      [36.01, 128.99],
    ])
  })

  it('경계에 좌표가 없으면 점 범위, 점도 없으면 맞추지 않는다', () => {
    const empty = { type: 'FeatureCollection' as const, features: [{ type: 'Feature' as const, properties: {}, geometry: null }] }
    assert.equal(geoBox(empty), null)
    assert.equal(fitBox(empty, pts)?.by, 'points')
    assert.equal(fitBox(empty, []), null)
  })
})
