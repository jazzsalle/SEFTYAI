// 개발서버 tests/mapMarker.test.ts(b624f4d)를 vitest 로 옮김
/**
 * 지도 표식 11-27 확정(FUN-UFR-702002 · 702003) — T3Q 가 지도에 주는 대상이 모두 표식에 짝지어지는가.
 *
 * 기준: 화면설계 Figma 「지도 표식 11-27 정리」 ③ 30종 목록 · map_marker 19종 + 대피시설(12-15 확정),
 * T3Q 명세 v1.1 6.2.1(도형 조회 열쇠) · 6.2.2(객체 ID 접두어) · 부록 B-3 · B-4.
 */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { describe, it } from 'vitest'
import {
  LEGEND,
  MARKER_ICONS,
  MARKER_STATES,
  kindOf,
  lookOf,
  markerRefOf,
  pinOnShape,
  typeLabelOf,
  type MarkerRef,
} from '@/components/map/mapStyle'

const assetDir = new URL('../../public/map-marker/', import.meta.url)
const look = (type: string | null, category: string | null, ref?: MarkerRef) => {
  const l = lookOf(type, category, ref)
  return `${l.entry.id}/${l.icon}`
}

describe('T3Q 지도 대상 → 표식(명세 v1.1 6.2.1 열쇠 · 6.2.2 접두어)', () => {
  const cases: [string, string | null, MarkerRef, string][] = [
    ['대피시설 ES-', null, { id: 'ES-123', key: 'evacuation_site_id' }, 'evacuation/map_evacuation'],
    ['119 긴급구조 FR-', null, { id: 'FR-9', key: 'emergency_case_no' }, 'emergency/map_emergency_119'],
    ['수위 관측소', null, { id: '202', key: 'hydro_station_id' }, 'waterLevel/map_water_level'],
    ['캠핑장 CP-', null, { id: 'CP-3000000-1', key: 'campsite_id' }, 'facility/map_camping'],
    ['지하차도 UP-', 'RISK_FACTOR', { id: 'UP-611', key: 'underpass_id' }, 'facility/map_underpass'],
    ['산사태취약지역 LS-', 'RISK_AREA', { id: 'LS-1', key: 'landslide_area_id' }, 'riskArea/map_landslide'],
    ['급경사지 SL- (점 · 12-15 결정)', 'RISK_AREA', { id: 'SL-4723000005', key: 'slope_no' }, 'riskArea/map_steep_slope'],
    ['필지 pnu', 'PARCEL', { id: '4477025021100010000', key: 'pnu' }, 'parcel/map_parcel'],
    ['건축물', null, { id: '11', key: 'bdst_ldgr_unq_no' }, 'parcel/map_parcel'],
    ['법정동', 'REGION', { id: '4477025021', key: 'legal_dong_code' }, 'region/map_admin_office'],
    ['시군구(갈래 없이 열쇠만)', null, { id: '47230', key: 'sigungu_code' }, 'region/map_admin_office'],
    ['위경도', 'POINT', { id: '36.0,126.6', key: 'latlon' }, 'point/map_coordinate'],
    ['사건', 'EVENT', { id: 'T10107-20200728-0001', key: 'event_master_id' }, 'event/document'],
    ['계획 RBP-', 'PLAN', { id: 'RBP-2001950202010', key: 'plan_id' }, 'plan/scrap'],
    ['침수흔적 FT-', 'FLOOD_TRACE', { id: 'FT-I_109', key: 'spatial_object_id' }, 'floodTrace/ellipsis_horizontal'],
    ['침수흔적 묶음 FTB-', 'FLOOD_TRACE_BUNDLE', { id: 'FTB-T1', key: 'event_flood_trace' }, 'floodTrace/ellipsis_horizontal'],
    ['침수지도 구역', 'FLOOD_MAP', { id: 'RIVER_FLOOD_LOCAL-26230-100-N331', key: 'flood_map_id' }, 'floodMap/ellipsis_horizontal'],
    ['하천 RV-', 'RIVER', { id: 'RV-2001950', key: 'river_code' }, 'river/ellipsis_horizontal'],
    ['GeoAI 침수 추정 구역(Figma 없음 · 그 밖의 대상)', null, { id: '7', key: 'geoai_area_id' }, 'other/ellipsis_horizontal'],
  ]
  for (const [name, type, ref, want] of cases) it(name, () => assert.equal(look(type, null, ref), want))

  it('법정 위험지구 HZ- 는 분류 값으로 세부 종류를 고른다(부록 B-4)', () => {
    const hz = { id: 'HZ-1', key: 'hazard_zone_id' }
    assert.equal(look('RISK_AREA', '자연재해저감 종합계획 위험지구', hz), 'riskArea/map_reduction')
    assert.equal(look('RISK_AREA', '자연재해위험개선지구', hz), 'riskArea/map_improvement')
    assert.equal(look('RISK_AREA', '붕괴위험지역(정비 중기계획)', hz), 'riskArea/map_steep_slope')
    assert.equal(look('RISK_AREA', '홍수취약지구', hz), 'riskArea/map_flood')
    assert.equal(look('RISK_AREA', '풍수해생활권 종합정비지구', hz), 'riskArea/map_storm_flood')
    // 재해위험저수지는 T3Q 가 잠재 위험요소·취약시설로 준다(12-18 실측, 감리 FC-013) — 한눈 요약과 같은 갈래.
    assert.equal(look('FACILITY', '재해위험저수지', hz), 'facility/map_reservoir')
    assert.equal(look('RISK_FACTOR', '재해위험저수지', hz), 'facility/map_reservoir')
  })

  it('HZ- 이면서 FACILITY 는 분류가 없어도 재해위험저수지(B-4 RSV)', () => {
    assert.equal(look('FACILITY', null, { id: 'HZ-3216' }), 'facility/map_reservoir')
  })

  it('분류를 모르면 대분류 표식 — 원천 없는 5종(고립 · 지하공간 · 숙박 · 반지하 · 교량)도 이 표식', () => {
    assert.equal(look('RISK_AREA', '고립예상지역', { id: 'HZ-9' }), 'riskArea/map')
    assert.equal(look('RISK_FACTOR', '반지하', null as unknown as MarkerRef), 'facility/map_warning')
    assert.equal(look('RISK_AREA', null), 'riskArea/map')
  })

  it('객체 이름의 낱말로는 고르지 않는다', () => {
    // 분류가 없고 열쇠도 없으면, 이름에 「지하차도」가 있어도 대분류 표식이다.
    assert.equal(kindOf('RISK_FACTOR', null, { id: null, key: null }).icon, 'map_warning')
  })

  it('모르는 대상은 「그 밖의 대상」', () => {
    assert.equal(look(null, null), 'other/ellipsis_horizontal')
    assert.equal(look('SOMETHING_NEW', null, { id: 'ZZ-1', key: 'zz' }), 'other/ellipsis_horizontal')
  })

  it('답의 참조에서 열쇠를 꺼낸다 — entity_id 가 먼저', () => {
    assert.deepEqual(markerRefOf({ entity_id: 'UP-1', spatial_object_id: 'X', map: { key: 'underpass_id', value: '1' } }), { id: 'UP-1', key: 'underpass_id' })
    assert.deepEqual(markerRefOf({ map: { key: 'hydro_station_id', value: '202' } }), { id: '202', key: 'hydro_station_id' })
    assert.deepEqual(markerRefOf({}), { id: null, key: null })
  })
})

describe('선·면 가운데 핀 — 상세 보기가 있는 대상에만(12-15 사용자 결정)', () => {
  it('사건 · 위험·취약 · 계획 · 하천 · 침수흔적 낱개는 꽂는다', () => {
    assert.equal(pinOnShape('EVENT', { id: 'T1', key: 'event_master_id' }), true)
    assert.equal(pinOnShape('RISK_AREA', { id: 'SL-1', key: 'slope_no' }), true)
    assert.equal(pinOnShape('PLAN', { id: 'RBP-1', key: 'plan_id' }), true)
    assert.equal(pinOnShape('RIVER', { id: 'RV-1', key: 'river_code' }), true)
    assert.equal(pinOnShape('FLOOD_TRACE', { id: 'FT-I_1', key: 'spatial_object_id' }), true)
  })

  it('침수흔적 묶음 · 침수지도 구역 · GeoAI 구역 · 모르는 대상은 면만', () => {
    assert.equal(pinOnShape('FLOOD_TRACE_BUNDLE', { id: 'FTB-T1', key: 'event_flood_trace' }), false)
    assert.equal(pinOnShape(null, { id: 'FTB-T1:44710', key: 'spatial_object_id' }), false)
    assert.equal(pinOnShape('FLOOD_MAP', { id: 'URBAN_FLOOD-1', key: 'flood_map_id' }), false)
    assert.equal(pinOnShape(null, { id: '7', key: 'geoai_area_id' }), false)
    assert.equal(pinOnShape(null, null), false)
  })
})

describe('표식 그림 파일(Figma 에서 내보낸 SVG)', () => {
  it('모든 기호에 기본 · 호버 · 선택 그림과 흰 기호 그림이 있다', () => {
    const missing = MARKER_ICONS.flatMap((icon) => [
      ...MARKER_STATES.map((st) => `marker/${icon}_${st}.svg`),
      `icon/${icon}.svg`,
    ]).filter((f) => !existsSync(new URL(f, assetDir)))
    assert.deepEqual(missing, [])
  })

  it('범례 항목의 대분류 기호도 그림이 있는 기호다', () => {
    for (const e of LEGEND) assert.ok(MARKER_ICONS.includes(e.icon), e.id)
  })

  it('계획지식은 파랑(information/60), 대피시설은 초록(success/50) — 12-15 확정', () => {
    assert.equal(LEGEND.find((e) => e.id === 'plan')?.pin, '#096AB3')
    assert.equal(LEGEND.find((e) => e.id === 'evacuation')?.pin, '#228738')
    assert.equal(LEGEND.find((e) => e.id === 'riskArea')?.pin, '#F05F42')
  })
})

describe('말풍선 갈래 이름', () => {
  it('아는 갈래는 한글, 모르는 갈래는 표식 대분류 이름', () => {
    assert.equal(typeLabelOf('RISK_FACTOR', lookOf('RISK_FACTOR', null)), '잠재 위험요소')
    assert.equal(typeLabelOf(undefined, lookOf(undefined, null, { id: 'ES-1' })), '대피시설')
  })
})
