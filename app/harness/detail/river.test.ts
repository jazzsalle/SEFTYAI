// 개발서버 nia_ai-frontend/tests/river.test.ts(origin/dev) 를 vitest 로 옮김 — node:test 대신 vitest, 단언은 node:assert 그대로.
// 우리 이름(lib/river)에 맞춰 상수 이름만 바꿨다(PascalCase → UPPER_SNAKE). npx vitest run harness/detail
/**
 * 하천 상세 패널(정의서 UFR-003-001-10 · FUN-UFR-606001~606008)의 재료 — lib/river.
 * 표본은 T3Q-16 실측(2026-12-09) 매포천(RV-1020570, 측점 없음 · 공통 글) · 묵현천(RV-1024180, 측점 173곳)을 줄인 것.
 */
import assert from 'node:assert/strict'
import { describe, it } from "vitest"
import {
  DASH,
  facilities,
  hasPlan,
  isRiverRef,
  mitigation,
  parentRiver,
  planSource,
  rainfallTable,
  riskSections,
  riverBasicRows,
  riverIdOf,
  riverPlan,
  riverRef,
  riverRelated,
  riverSub,
  riverSummaryCells,
  stationTable,
  type RiverKnowledge,
} from '@/lib/river'
import { entityKey as entityId } from '@/lib/mapRef'

const doc1 = '충주댐(하)권역 하천기본계획 수립 및 하천시설관리대장 작성 용역_202410 공통편 (1권)'

const maepo: RiverKnowledge = {
  river_id: 'RV-1020570',
  river_name: '매포천',
  river_basic: {
    river_type: '지방하천',
    passing_admin_areas: [
      { admin_code: '4315000000', name: '충청북도 제천시', emd_names: ['대랑동'] },
      { admin_code: '4380000000', name: '충청북도 단양군', emd_names: ['매포읍'] },
    ],
    passing_admin_areas_basis: 'RIVER_POLYGON_X_EMD_BOUNDARY',
    managing_agency: '충청북도',
    managing_agency_basis: 'FLOOD_VULNERABLE_ZONE_2026',
    water_system: '매포천 수계',
    parent_river: null,
    river_length_km: 15.5,
    catchment_km2: 116.44,
    designation: '충북1992-3호 (1992.01.17 )',
  },
  plan: {
    plan_id: 'RBP-1020570202410',
    name: '충주댐(하)권역 하천기본계획 수립 및 하천시설관리대장 작성 용역',
    agency: null,
    base_year: 2024,
    probable_rainfall: [
      { duration: '1시간', value_mm: 71.8, return_period_yr: 50, site: '수안보', document: doc1, page: 410 },
      { duration: '1시간', value_mm: 67.8, return_period_yr: 30, site: '수안보', document: doc1, page: 410 },
      { duration: '24시간', value_mm: 300.1, return_period_yr: 30, site: '수안보', document: doc1, page: 411 },
      { duration: '1시간', value_mm: 58.6, return_period_yr: 30, site: '문경', document: doc1, page: 410 },
    ],
  },
  stations: [],
  station_total: 0,
  facility_items: [
    { facility_type: '배수관', count: 57, scope: '과업 전체' },
    { facility_type: '교량', count: 18, scope: '과업 전체' },
  ],
  risk_sections: [
    {
      risk_factor_id: 'HZ-7739',
      name: '매포천',
      risk_type: '제방축제 및 보축필요',
      location: '충청북도 단양군 매포읍 하괴리 270',
      length_km: 2.28,
      maintenance_agency: '단양군',
      warning_station: '단양군(덕천교)',
      source: '홍수취약지구 현황(2026)',
    },
  ],
  mitigation_measures: ['∘ 본 과업하천의 유역에는 홍수조절 가능한 시설물이 없는 것으로 조사되어', '  '],
  mitigation_source: { scope: 'REPORT', document: '공통편 (2권)', page: 3, page_to: 5, heading: '4.1 치수 종합계획' },
}

const mukhyeon: RiverKnowledge = {
  river_id: 'RV-1024180',
  river_name: '묵현천',
  river_basic: {
    river_type: '지방하천',
    passing_admin_areas: [{ admin_code: '4136000000', name: '경기도 남양주시', emd_names: ['화도읍'] }],
    water_system: '북한강 수계',
    parent_river: { river_id: 'RV-1002710', river_name: '북한강' },
    river_length_km: 10.6,
    catchment_km2: 37,
  },
  plan: { plan_id: 'RBP-1024180202010', name: '묵현천 등 12개 하천기본계획 및 하천시설관리대장 작성', agency: '경기도', base_year: 2020 },
  stations: [
    {
      station_no: '0',
      cum_dist_m: 0,
      design_flood_cms: 470,
      design_flood_level_elm: 32.67,
      levee_left_elm: 36.62,
      levee_right_elm: 36.69,
      plan_width_m: null,
      thalweg_elm: null,
      return_period_yr: null,
      freeboard_m: 3.95,
      freeboard_ok: null,
    },
    {
      station_no: '0.095',
      cum_dist_m: 95,
      design_flood_cms: 470,
      design_flood_level_elm: 32.67,
      levee_left_elm: 39.02,
      levee_right_elm: 39.02,
      plan_width_m: null,
      thalweg_elm: null,
      return_period_yr: null,
      freeboard_m: 6.35,
      freeboard_ok: null,
    },
  ],
  station_total: 173,
  mitigation_measures: ['- 종합분석을 통해 제시된 홍수량을 바탕으로'],
  mitigation_source: { scope: 'RIVER', document: '묵현천 (1권)', page: 562, page_to: 562 },
}

const noPlan: RiverKnowledge = { river_id: 'RV-9', river_name: '무계획천', river_basic: null, plan: null }

describe('isRiverRef · riverIdOf — 하천 상세로 열 ref', () => {
  it('갈래가 RIVER 거나 ID 가 RV- 꼴이면 하천이다', () => {
    assert.equal(isRiverRef({ entity_type: 'RIVER', entity_id: 'RV-1020570' }), true)
    assert.equal(isRiverRef({ entity_id: 'RV-1020570' }), true)
    assert.equal(isRiverRef({ entity_type: 'RISK_FACTOR', entity_id: 'HZ-7739' }), false)
    assert.equal(isRiverRef({ entity_type: 'RIVER', entity_id: null }), false)
  })
  it('객체 ID 가 비면 지도 열쇠 값에서 하천 ID 를 찾는다', () => {
    assert.equal(riverIdOf({ entity_id: null, map: { key: 'spatial_object_id', value: 'RV-1' } }), 'RV-1')
  })
  it('객체 ID 가 없으면 하천 코드(river_code)에서 하천 ID 를 짓는다', () => {
    assert.equal(riverIdOf({ entity_type: 'RIVER', entity_id: null, map: { key: 'river_code', value: '2621090' } }), 'RV-2621090')
  })
  it('riverRef 는 답의 하천 ref 와 같은 열쇠(river_code)를 쓴다 — 같은 하천이 탭 둘로 열리지 않게', () => {
    // 개발 DB 11-27 답변(「부산 동천 하천기본계획 알려줘」)의 하천 ref 그대로.
    const answer = {
      ref: 'r36',
      entity_type: 'RIVER',
      entity_id: 'RV-2621090',
      spatial_object_id: 'RV-2621090',
      display_name: '동천',
      map: { key: 'river_code', value: '2621090', draw: 'layer', has_geometry: true },
    }
    const r = riverRef('RV-2621090', '동천')
    assert.equal(entityId(r), entityId(answer))
    assert.equal(isRiverRef(r), true)
    assert.equal(riverRef('RV-1', null).display_name, 'RV-1')
    assert.deepEqual(riverRef('RV-1', null, '0001').map, { key: 'river_code', value: '0001' })
  })
})

describe('606001 기본정보', () => {
  it('머리 줄 — 하천 구분 · 수계 · 지나는 행정구역(첫 항목 외 N곳)', () => {
    assert.equal(riverSub(maepo), '지방하천 · 매포천 수계 · 충청북도 제천시 외 1곳')
    assert.equal(riverSub(mukhyeon), '지방하천 · 북한강 수계 · 경기도 남양주시')
    assert.equal(riverSub(noPlan), '')
  })
  it('요약 칸 — 하천 구분 · 길이 · 유역면적(Figma 「15.5 km」), 값 없는 칸은 숨김', () => {
    assert.deepEqual(riverSummaryCells(maepo).map((c) => c.value), ['지방하천', '15.5 km', '116.44 ㎢'])
    assert.deepEqual(riverSummaryCells(noPlan), [])
  })
  it('기본정보 — 상위 하천은 제공 시에만 수계 다음, 빈 값은 —, 행정구역은 한 줄에 하나', () => {
    assert.deepEqual(riverBasicRows(maepo).map((r) => r.label), ['하천 구분', '수계', '하천 길이', '유역면적', '지정', '관리기관', '지나는 행정구역'])
    const rows = riverBasicRows(mukhyeon)
    assert.deepEqual(rows[2], { label: '상위 하천', value: '북한강', river: { id: 'RV-1002710', name: '북한강' } })
    assert.equal(rows.find((r) => r.label === '지정')?.value, DASH)
    const maepoRows = riverBasicRows(maepo)
    assert.equal(maepoRows.find((r) => r.label === '지정')?.value, '충북1992-3호 (1992.01.17)')
    assert.equal(maepoRows.find((r) => r.label === '지나는 행정구역')?.value, '충청북도 제천시 (대랑동)\n충청북도 단양군 (매포읍)')
  })
  it('상위 하천은 링크 재료, 없으면 null', () => {
    assert.deepEqual(parentRiver(mukhyeon), { id: 'RV-1002710', name: '북한강' })
    assert.equal(parentRiver(maepo), null)
  })
})

describe('606002 하천기본계획', () => {
  it('계획명 · 기준연도 · 수립기관(제공 시)', () => {
    assert.deepEqual(riverPlan(mukhyeon), {
      id: 'RBP-1024180202010',
      name: '묵현천 등 12개 하천기본계획 및 하천시설관리대장 작성',
      rows: [
        { label: '기준연도', value: '2020년' },
        { label: '수립기관', value: '경기도' },
      ],
    })
    assert.deepEqual(riverPlan(maepo)?.rows, [{ label: '기준연도', value: '2024년' }])
    assert.equal(planSource(mukhyeon), '묵현천 등 12개 하천기본계획 및 하천시설관리대장 작성(2020년)')
  })
  it('계획이 없으면 null — 계획에서 오는 구역이 안내를 적는다', () => {
    assert.equal(hasPlan(noPlan), false)
    assert.equal(riverPlan(noPlan), null)
    assert.equal(planSource(noPlan), null)
  })
})

describe('606003 확률강우량', () => {
  it('관측지점마다 표 — 줄 = 지속시간, 열 = 빈도(작은 것부터), 빈 칸은 null', () => {
    const t = rainfallTable(maepo)
    assert.ok(t)
    assert.deepEqual(t.periods, [30, 50])
    assert.deepEqual(t.sites, [
      {
        site: '수안보',
        rows: [
          { duration: '1시간', values: [67.8, 71.8] },
          { duration: '24시간', values: [300.1, null] },
        ],
      },
      { site: '문경', rows: [{ duration: '1시간', values: [58.6, null] }] },
    ])
    assert.deepEqual(t.sources, [`${doc1} p.410`, `${doc1} p.411`])
  })
  it('없으면 null', () => {
    assert.equal(rainfallTable(mukhyeon), null)
  })
})

describe('606004 치수 대책', () => {
  it('여러 하천 공통 보고서면 알리고, 쪽 범위를 출처로', () => {
    const m = mitigation(maepo)
    assert.equal(m.lines.length, 1)
    assert.equal(m.reportScope, true)
    assert.equal(m.source, '공통편 (2권) p.3~5 · 4.1 치수 종합계획')
  })
  it('하천 단위 글은 안내 없이, 한 쪽이면 p.N', () => {
    const m = mitigation(mukhyeon)
    assert.equal(m.reportScope, false)
    assert.equal(m.source, '묵현천 (1권) p.562')
  })
})

describe('606005 위험구간', () => {
  it('머리(이름 · 「구분 · 길이」) · 위치 · 관리기관 · 예경보 지점 · 출처', () => {
    assert.deepEqual(riskSections(maepo), [
      {
        id: 'HZ-7739',
        name: '매포천',
        sub: '제방축제 및 보축필요 · 2.28 km',
        rows: [
          { label: '위치', value: '충청북도 단양군 매포읍 하괴리 270' },
          { label: '관리기관', value: '단양군' },
          { label: '예경보 지점', value: '단양군(덕천교)' },
        ],
        source: '홍수취약지구 현황(2026)',
      },
    ])
    assert.deepEqual(riskSections(noPlan), [])
  })
})

describe('606006 측점별 제원', () => {
  it('값이 온 칸만 열로 — 여유고도 T3Q 값 그대로', () => {
    const t = stationTable(mukhyeon)
    assert.ok(t)
    assert.deepEqual(t.cols, ['측점', '누가거리(m)', '계획홍수량(㎥/s)', '계획홍수위(EL.m)', '제방고 좌(EL.m)', '제방고 우(EL.m)', '여유고(m)'])
    assert.deepEqual(t.rows[1], ['0.095', '95', '470', '32.67', '39.02', '39.02', '6.35'])
    assert.equal(t.total, 173)
  })
  it('측점이 없으면 null — 「제공되지 않습니다」 안내', () => {
    assert.equal(stationTable(maepo), null)
  })
})

describe('606007 하천시설', () => {
  it('시설 종류별 수 · 용역 전체 기준', () => {
    const f = facilities(maepo)
    assert.deepEqual(f.rows, [
      { label: '배수관', value: '57' },
      { label: '교량', value: '18' },
    ])
    assert.equal(f.projectScope, true)
    assert.deepEqual(facilities(noPlan), { rows: [], projectScope: false })
  })
})

describe('606008 관련 객체', () => {
  it('이 하천을 대상으로 한 계획과 지류만 — 다른 관계 · 반대 방향은 뺀다', () => {
    const kg = {
      nodes: [
        { id: 'RV-1020570', name: '매포천' },
        { id: 'RBP-1020570202410', name: '충주댐(하)권역 하천기본계획', entity_type: 'PLAN' },
        { id: 'RV-1020580', name: '대가리천', entity_type: 'RIVER' },
        { id: 'HZ-1', name: '어떤 지구' },
      ],
      edges: [
        { source_id: 'RBP-1020570202410', target_id: 'RV-1020570', relation_type: 'PLAN_TARGET_RIVER' },
        { source_id: 'RV-1020580', target_id: 'RV-1020570', relation_type: 'TRIBUTARY_OF' },
        { source_id: 'RV-1020570', target_id: 'RV-1002710', relation_type: 'TRIBUTARY_OF' },
        { source_id: 'HZ-1', target_id: 'RV-1020570', relation_type: 'LOCATED_IN' },
        { source_id: 'RV-1020580', target_id: 'RV-1020570', relation_type: 'TRIBUTARY_OF' },
      ],
    }
    assert.deepEqual(riverRelated(kg, 'RV-1020570'), [
      { id: 'RBP-1020570202410', kind: 'plan', name: '충주댐(하)권역 하천기본계획', relation: '대상 하천' },
      { id: 'RV-1020580', kind: 'river', name: '대가리천', relation: '지류' },
    ])
    assert.deepEqual(riverRelated(null, 'RV-1'), [])
  })
})
