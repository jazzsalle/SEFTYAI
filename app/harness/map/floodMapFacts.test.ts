// 개발서버 tests/floodMapFacts.test.ts(b624f4d)를 vitest 로 옮김
/**
 * 침수지도 구역 말풍선의 빈도 · 면적(12-15 사용자 결정) — 값은 T3Q 가 준 그대로.
 * 기준: T3Q 명세 v1.1 부록 A-3(FLOOD_MAP key_attributes) · 6.15 summary 예시 · 7.3 evidence_ref(T3Q-36).
 */
import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import {
  factText,
  floodFactEmptyReason,
  floodFactSource,
  floodMapFactsFromItems,
  floodMapFactsFromResponse,
  floodMapFactsOf,
} from '@/lib/floodMapFacts'

describe('factText — 값을 글로', () => {
  it('정수 자리에만 쉼표, 단위를 붙인다', () => {
    assert.equal(factText(4180407, '㎡'), '4,180,407㎡')
    assert.equal(factText(100, '년'), '100년')
    assert.equal(factText(1e21, '㎡'), '1e+21㎡') // 지수 표기는 쉼표를 찍지 않고 그대로
    assert.equal(factText(1e-7, '㎡'), '1e-7㎡')
  })

  it('소수는 받은 그대로 둔다(반올림하지 않는다)', () => {
    assert.equal(factText(70777.7, '㎡'), '70,777.7㎡')
    assert.equal(factText(1234.56789, '㎡'), '1,234.56789㎡')
  })

  it('빈 값은 「—」', () => {
    assert.equal(factText(null, '㎡'), '—')
    assert.equal(factText(undefined, '년'), '—')
    assert.equal(factText('  ', '년'), '—')
  })

  it('글로 온 값은 손대지 않는다', () => {
    assert.equal(factText('100', '년'), '100년')
  })
})

describe('floodMapFactsOf — 답의 한눈 요약에서', () => {
  // 명세 v1.1 6.15 예시 그대로
  const summary = {
    groups: [
      { group: 'RISK_AREA', items: [{ object_id: 'HZ-1', key_attributes: [{ key: 'area_m2', label: '면적', value: 9, unit: '㎡' }] }] },
      {
        group: 'FLOOD_MAP',
        items: [
          {
            object_id: 'URBAN_FLOOD-47230-100-N330',
            key_attributes: [
              { key: 'map_type_label', label: '지도 구분', value: '도시침수지도' },
              { key: 'flood_frequency_yr', label: '빈도', value: 100, unit: '년' },
              { key: 'depth_grade', label: '침수심 등급', value: 'D1' },
              { key: 'area_m2', label: '면적', value: 4180407, unit: '㎡' },
            ],
          },
          { object_id: 'URBAN_FLOOD-47230-100-N331', key_attributes: [{ key: 'depth_grade', value: 'D2' }] },
        ],
      },
    ],
  }

  it('빈도 · 면적 두 줄을 차례대로', () => {
    assert.deepEqual(floodMapFactsOf(summary).get('URBAN_FLOOD-47230-100-N330'), [
      { label: '빈도', text: '100년' },
      { label: '면적', text: '4,180,407㎡' },
    ])
  })

  it('덧줄 칸이 없는 구역은 넣지 않는다(T3Q-36 으로 받게)', () => {
    assert.equal(floodMapFactsOf(summary).has('URBAN_FLOOD-47230-100-N331'), false)
  })

  it('침수지도가 아닌 군은 보지 않는다', () => {
    assert.equal(floodMapFactsOf(summary).has('HZ-1'), false)
  })

  it('요약이 없으면 빈 표', () => {
    assert.equal(floodMapFactsOf(null).size, 0)
  })
})

describe('floodMapFactsFromItems — T3Q-36 결과에서', () => {
  const id = 'RIVER_FLOOD_LOCAL-26230-100-N331'

  it('그 구역의 빈도 · 면적', () => {
    assert.deepEqual(floodMapFactsFromItems(id, [{ flood_map_id: id, flood_frequency_yr: 100, area_m2: 52310.4 }]), [
      { label: '빈도', text: '100년' },
      { label: '면적', text: '52,310.4㎡' },
    ])
  })

  it('다른 구역만 왔으면 줄을 두지 않는다 — 엉뚱한 구역의 면적을 보이지 않는다', () => {
    assert.deepEqual(floodMapFactsFromItems(id, [{ flood_map_id: 'URBAN_FLOOD-1', area_m2: 1 }]), [])
  })

  it('칸이 응답에 없으면 그 줄은 없고, null 이면 「—」', () => {
    assert.deepEqual(floodMapFactsFromItems(id, [{ spatial_object_id: id, area_m2: null }]), [{ label: '면적', text: '—' }])
  })
})

describe('floodFactSource — 덧줄을 어디서 가져오나(useFloodMapFacts)', () => {
  const id = 'RIVER_FLOOD_LOCAL-26230-100-N331'
  const facts = [{ label: '빈도', text: '100년' }]
  const given = new Map([[id, facts]])

  it('floodFactSource_침수지도아님_none', () => {
    assert.deepEqual(floodFactSource('riskArea', 'HZ-1', given), { from: 'none' })
    assert.deepEqual(floodFactSource(null, id, given), { from: 'none' })
  })

  it('floodFactSource_객체ID없음_none', () => {
    assert.deepEqual(floodFactSource('floodMap', null, given), { from: 'none' })
  })

  it('floodFactSource_요약에있음_요약값그대로_호출안함', () => {
    assert.deepEqual(floodFactSource('floodMap', id, given), { from: 'summary', facts })
  })

  it('floodFactSource_요약에없음_T3Q36호출', () => {
    assert.deepEqual(floodFactSource('floodMap', 'URBAN_FLOOD-9', given), { from: 'fetch', id: 'URBAN_FLOOD-9' })
  })
})

describe('floodMapFactsFromResponse — T3Q-36 응답', () => {
  const id = 'URBAN_FLOOD-9'
  const items = [{ flood_map_id: id, flood_frequency_yr: 100, area_m2: 4180407 }]

  it('floodMapFactsFromResponse_SUCCESS_빈도면적두줄', () => {
    assert.deepEqual(floodMapFactsFromResponse(id, { status: 'SUCCESS', result: { items } }), [
      { label: '빈도', text: '100년' },
      { label: '면적', text: '4,180,407㎡' },
    ])
  })

  // 12-15 사용자 결정 — 부분 조회여도 그 구역 값이 왔으면 보이고, 정상 0건과 미제공은 한 줄로 가른다.
  it('floodMapFactsFromResponse_PARTIAL_SUCCESS_그구역있음_값그대로', () => {
    assert.deepEqual(floodMapFactsFromResponse(id, { status: 'PARTIAL_SUCCESS', result: { items } }), [
      { label: '빈도', text: '100년' },
      { label: '면적', text: '4,180,407㎡' },
    ])
  })

  it('floodMapFactsFromResponse_PARTIAL_SUCCESS_그구역없음_줄없음', () => {
    assert.deepEqual(floodMapFactsFromResponse(id, { status: 'PARTIAL_SUCCESS', result: { items: [] } }), [])
  })

  it('floodMapFactsFromResponse_NO_RESULT_조회결과없음한줄', () => {
    assert.deepEqual(floodMapFactsFromResponse(id, { status: 'NO_RESULT', result: { items: [] } }), [
      { label: '빈도 · 면적', text: '조회 결과 없음', none: true },
    ])
  })

  it('floodMapFactsFromResponse_미제공_제공되지않음한줄', () => {
    for (const status of ['DATA_NOT_AVAILABLE', 'NOT_IN_SOURCE', 'NOT_YET_BUILT']) {
      assert.deepEqual(floodMapFactsFromResponse(id, { status, result: null }), [
        { label: '빈도 · 면적', text: '제공되지 않음', none: true },
      ], status)
    }
  })

  it('floodMapFactsFromResponse_까닭모를상태_줄없음', () => {
    for (const status of ['UPSTREAM_ERROR', 'TIMEOUT', 'FORBIDDEN', 'PARTIAL', '', undefined]) {
      assert.deepEqual(floodMapFactsFromResponse(id, { status, result: { items } }), [], String(status))
    }
  })

  it('floodFactEmptyReason_공통규칙과같다', () => {
    for (const status of ['SUCCESS', 'PARTIAL_SUCCESS', 'ERROR', null, undefined]) assert.equal(floodFactEmptyReason(status), null, String(status))
    assert.equal(floodFactEmptyReason('NO_RESULT'), 'no-result')
    for (const status of ['DATA_NOT_AVAILABLE', 'NOT_IN_SOURCE', 'NOT_YET_BUILT']) assert.equal(floodFactEmptyReason(status), 'not-provided', status)
  })

  it('floodMapFactsFromResponse_호출실패_줄없음', () => {
    assert.deepEqual(floodMapFactsFromResponse(id, null), [])
    assert.deepEqual(floodMapFactsFromResponse(id, undefined), [])
  })
})
