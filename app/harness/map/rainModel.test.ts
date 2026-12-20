// 개발서버 tests/rainModel.test.ts 를 vitest 로 옮김(내용 그대로 — node:test → vitest). npx vitest run harness/map/rainModel.test
// 강우막대 「비가 이만큼 오면」 — 기능분해도 V1.88 FUN-UFR-706002(막대) · 706003(점),
// 정의서 수정안 UFR-004-002-03 No.415~430, PM 시연(강우막대_시연.html)의 규칙.
// 실행: npm test
import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import {
  RainWindows,
  WinOrder,
  barMax,
  hasOwnPoint,
  isLsInside,
  nLs,
  ownMarkText,
  precisionText,
  zoneBadges,
  zoneLine,
  fitBox,
  geoBox,
  litRecs,
  noDataText,
  periodText,
  summarize,
  viewPoints,
  weakest,
} from '@/lib/rainModel'
import type { RainPoint, RainPub, RainRec, RainZone } from '@/lib/rainTypes'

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

// 위험지도 영역 판정(T3Q-37 zone_overlap) — 사용자 지시 2026-12-20, 괴산군·영천시 실조회 모양.
const LS = '산사태위험지도 1·2급 위험구역(2025)'
const judged = (ls: { inside: boolean; grade: number | null }, river = false, status = 'JUDGED'): RainZone => ({
  status,
  reason: status === 'JUDGED_APPROX' ? '같은 본번 필지들의 평균 점으로 판정 — 참고용' : null,
  layers: [
    { layer: 'RIVER_FLOOD_MAP', label: '하천범람지도(100년 빈도)', inside: river },
    { layer: 'URBAN_FLOOD_MAP', label: '도시침수지도(100년 빈도)', inside: false },
    { layer: 'LANDSLIDE_RISK_MAP', label: LS, inside: ls.inside, grade: ls.grade },
  ],
})
const undetermined: RainZone = { status: 'UNDETERMINED', reason: '기록의 정확한 좌표를 찾지 못해 영역 안인지 판정하지 않음', layers: [] }
const pubZ = (id: string, zone: RainZone | null, at = true): RainPub => ({ id, name: id, zone, lat: at ? 36.7 : null, lon: at ? 127.8 : null })

describe('1시간 탭', () => {
  it('1시간이 맨 앞이고 T3Q 최대 1시간 값으로 켜진다 — 특보 눈금 없음', () => {
    assert.deepEqual(WinOrder, ['1h', '3h', '12h', '24h'])
    const w1 = RainWindows['1h']
    assert.equal(w1.key, 'v1')
    assert.deepEqual(w1.marks, [])
    const [p] = viewPoints([point('H', [rec({ v1: 35.1, v3: null, v12: null })])], false, w1)
    assert.equal(p.nodata, undefined)
    assert.equal(litRecs(p, w1, 36, 'cum').length, 1)
    assert.equal(litRecs(p, w1, 35, 'cum').length, 0)
  })

  it('1시간 값만 있는 기록은 1시간 탭에서 자료가 있고 3시간 탭에서만 자료 없음이다', () => {
    const only1 = () => [point('H', [rec({ v1: 12, v3: null, v12: null })])]
    assert.equal(viewPoints(only1(), false, RainWindows['1h'])[0].nodata, undefined)
    assert.match(viewPoints(only1(), false, w3)[0].nodata ?? '', /3시간 강우 자료 없음/)
  })
})

describe('위험지도 판정 — T3Q 값 그대로', () => {
  it('산사태 1·2급 위험구역 안은 T3Q inside 만 본다 — 3등급은 안이 아니다', () => {
    assert.equal(isLsInside(pubZ('a', judged({ inside: true, grade: 2 }))), true)
    assert.equal(isLsInside(pubZ('b', judged({ inside: false, grade: 3 }))), false)
    assert.equal(isLsInside(pubZ('c', undetermined)), false)
    assert.equal(isLsInside(pubZ('d', null)), false)
    assert.equal(nLs(rec({ pub: [pubZ('a', judged({ inside: true, grade: 1 })), pubZ('b', judged({ inside: false, grade: 4 }))] })), 1)
  })

  it('켜진 기록의 산사태 1·2급 수를 119 신고와 같은 점 단위로 센다', () => {
    const pts = viewPoints(
      [
        point('A', [rec({ v3: 30, pub: [pubZ('a', judged({ inside: true, grade: 2 })), pubZ('u', undetermined)], fire: [{ id: 'F1' }] })]),
        point('B', [rec({ v3: 80, pub: [pubZ('b', judged({ inside: true, grade: 1 }))] })]),
      ],
      false,
      w3,
    )
    const s40 = summarize(pts, w3, 40, 'cum')
    assert.equal(s40.ls, 1)
    assert.equal(s40.lsTags.get('A'), 1)
    assert.equal(s40.tags.get('A'), 1)
    assert.equal(s40.lsTags.has('B'), false) // 아직 켜지지 않음
    assert.equal(s40.undetermined, 1)
    const s90 = summarize(pts, w3, 90, 'cum')
    assert.equal(s90.ls, 2)
    assert.equal(s90.lsTags.get('B'), 1)
  })

  it('배지 — 등급과 구역 안, 등급 값 없음(—), 다른 층, 참고용, 판정 불가', () => {
    assert.deepEqual(zoneBadges(pubZ('a', judged({ inside: true, grade: 2 }))).map((b) => [b.text, b.tone]), [
      ['산사태위험지도 2등급 · 1·2급 위험구역 안', 'ls'],
    ])
    assert.deepEqual(zoneBadges(pubZ('b', judged({ inside: false, grade: 4 }, true, 'JUDGED_APPROX'))).map((b) => b.text), [
      '산사태위험지도 4등급',
      '하천범람지도(100년 빈도) 안',
      '참고용 판정',
    ])
    assert.deepEqual(zoneBadges(pubZ('c', judged({ inside: false, grade: null }))).map((b) => b.text), [
      '산사태위험지도 등급 —',
      '위험지도 구역 안 없음',
    ])
    const un = zoneBadges(pubZ('d', undetermined))
    assert.deepEqual(un.map((b) => b.text), ['위험지도 판정 불가'])
    assert.match(un[0].why ?? '', /판정하지 않음/)
    assert.deepEqual(zoneBadges(pubZ('e', null)), [])
  })

  it('카드 한 줄 — 층마다 구역 안 건수와 판정 불가 건수, 판정 칸 없으면 비움', () => {
    const r = rec({
      pub: [
        pubZ('a', judged({ inside: true, grade: 1 }, true)),
        pubZ('b', judged({ inside: true, grade: 2 })),
        pubZ('u1', undetermined),
        pubZ('u2', undetermined),
      ],
    })
    assert.deepEqual(zoneLine(r).map((b) => b.text), [`${LS} 안 2건`, '하천범람지도(100년 빈도) 안 1건', '판정 불가 2건'])
    assert.deepEqual(zoneLine(rec({ pub: [pubZ('c', judged({ inside: false, grade: 3 }))] })).map((b) => b.text), [
      '판정 1건 — 위험지도 구역 안 없음',
    ])
    assert.deepEqual(zoneLine(rec()), [])
  })

  it('시설 자리 — 판정됐고 좌표가 있어야 그린다, 글자는 등급과 구역 안 층', () => {
    assert.equal(hasOwnPoint(pubZ('a', judged({ inside: true, grade: 2 }))), true)
    assert.equal(hasOwnPoint(pubZ('b', undetermined)), false)
    assert.equal(hasOwnPoint(pubZ('c', judged({ inside: true, grade: 2 }), false)), false)
    assert.equal(ownMarkText(pubZ('a', judged({ inside: true, grade: 2 }, true))), '산사태 2등급 · 하천범람지도(100년 빈도)')
    assert.equal(ownMarkText(pubZ('c', judged({ inside: false, grade: null }))), '위험지도 구역 안 없음')
  })

  it('위치 정밀도 — 아는 값은 사람 말로, 모르는 값은 그대로', () => {
    assert.equal(precisionText('jibun'), '지번 좌표')
    assert.equal(precisionText('dong_center'), '리·동 중심점')
    assert.equal(precisionText('pnu'), 'pnu')
    assert.equal(precisionText(null), '—')
  })
})
