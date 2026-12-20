// 재난사건 지도 펼치기(UFR-004-002-01, 2026-12-20) — 시·군·구 묶음 · 태그 · 요약 단계 · T3Q-30 조건 · 말풍선 줄.
import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import {
  bundleRegion,
  bundleTag,
  bundlesOf,
  countText,
  sidoCodeOf,
  sidoShort,
  tracePopRows,
  traceStep,
} from '@/lib/eventBundles'

const raw = (code: string, count: number | null, extra: Record<string, unknown> = {}) => ({
  bundle_id: `FTB-T10107-20200728-0001:${code}`,
  map: { key: 'event_flood_trace', value: `T10107-20200728-0001:${code}` },
  sigungu_code: code,
  sido_name: '경상남도',
  sigungu_name: `군${code}`,
  trace_count: count,
  has_geometry: true,
  ...extra,
})

describe('bundlesOf', () => {
  it('bundlesOf_T3Q묶음_건수많은차례로', () => {
    const b = bundlesOf([raw('48740', 459), raw('44710', 1813), raw('11110', 2)])
    assert.deepEqual(
      b.map((x) => [x.code, x.count]),
      [
        ['44710', 1813],
        ['48740', 459],
        ['11110', 2],
      ],
    )
    assert.equal(b[0].value, 'T10107-20200728-0001:44710')
  })
  it('bundlesOf_도형없음_value는null', () => {
    const b = bundlesOf([raw('48740', 3, { has_geometry: false }), raw('48720', 1, { map: null })])
    assert.deepEqual(
      b.map((x) => x.value),
      [null, null],
    )
  })
  it('bundlesOf_코드없거나빈값_뺀다', () => {
    assert.deepEqual(bundlesOf([null, raw('', 3), { trace_count: 3 }]), [])
    assert.deepEqual(bundlesOf(undefined), [])
  })
  it('bundlesOf_건수없음_null로두고맨뒤', () => {
    const b = bundlesOf([raw('1', null), raw('2', 5)])
    assert.deepEqual(
      b.map((x) => [x.code, x.count]),
      [
        ['2', 5],
        ['1', null],
      ],
    )
  })
})

describe('bundleTag', () => {
  it('bundleTag_여러곳_시군구N곳', () => {
    assert.equal(bundleTag(bundlesOf([raw('1', 1), raw('2', 2), raw('3', 3)])), '침수흔적 시·군·구 3곳')
  })
  it('bundleTag_한곳_그이름', () => {
    assert.equal(bundleTag(bundlesOf([raw('48740', 1, { sigungu_name: '창녕군' })])), '침수흔적 창녕군')
  })
  it('bundleTag_없음_태그없음', () => {
    assert.equal(bundleTag([]), null)
    assert.equal(bundleTag(null), null)
  })
  it('bundleTag_상세못받음_대시', () => {
    assert.equal(bundleTag(null, true), '침수흔적 시·군·구 —')
  })
})

describe('traceStep', () => {
  it('traceStep_경계값_4단계', () => {
    assert.deepEqual(
      [1, 9, 10, 49, 50, 199, 200, 7035].map(traceStep),
      [0, 0, 1, 1, 2, 2, 3, 3],
    )
  })
  it('traceStep_0건또는값없음_칠하지않음', () => {
    assert.deepEqual([0, null, undefined, Number.NaN].map(traceStep), [-1, -1, -1, -1])
  })
})

describe('조건·글', () => {
  it('bundleRegion_시군구코드_T3Q30조건', () => {
    const [b] = bundlesOf([raw('48740', 459, { sigungu_name: '창녕군' })])
    assert.deepEqual(bundleRegion(b), { admin_code: '4874000000', name: '경상남도 창녕군', level: 'SIGUNGU' })
  })
  it('sidoCodeOf_시군구코드_시도10자리', () => {
    assert.equal(sidoCodeOf('48740'), '4800000000')
    assert.equal(sidoCodeOf('2600000000'), '2600000000')
    assert.equal(sidoCodeOf(null), null)
  })
  it('sidoShort_통합특별시포함_줄임', () => {
    assert.equal(sidoShort('경상남도'), '경남')
    assert.equal(sidoShort('전남광주통합특별시'), '전남광주')
    assert.equal(sidoShort('모르는도'), '모르는도')
    assert.equal(sidoShort(null), '')
  })
  it('countText_값없음_대시', () => {
    assert.equal(countText(7035), '7,035')
    assert.equal(countText(null), '—')
  })
  it('tracePopRows_T3Q30값_그대로', () => {
    assert.deepEqual(tracePopRows({ started_on: '2020-08-09', ended_on: '2020-08-09', flood_depth_m: 1.8, area_m2: 2663.05 }), [
      ['침수 기간', '2020-08-09'],
      ['침수심', '1.8 m'],
      ['침수 면적', '2,663.05 m²'],
    ])
    assert.deepEqual(tracePopRows({ started_on: '2020-07-28', ended_on: '2020-08-11' })[0], ['침수 기간', '2020-07-28 ~ 2020-08-11'])
    assert.deepEqual(
      tracePopRows({}).map((r) => r[1]),
      ['—', '—', '—'],
    )
  })
})
