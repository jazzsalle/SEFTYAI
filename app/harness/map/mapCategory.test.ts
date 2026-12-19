// 개발서버 tests/mapCategory.test.ts(b624f4d)를 vitest 로 옮김
/**
 * 지도 범례·핀의 세부 종류(FUN-UFR-702003)와 요약 보기의 분류별 줄(FUN-UFR-702006) — T3Q 분류 그대로.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import { categoriesOf, filterKey, lookOf, matchFilter } from '@/components/map/mapStyle'
import { missingCategoryIds } from '@/lib/mapCategories'
import { categoryLine } from '@/lib/t3qSummary'

describe('지도 세부 종류', () => {
  it('요약의 객체 ID → 분류', () => {
    const map = categoriesOf({
      groups: [{ items: [{ object_id: 'HZ-1', category: '급경사지' }, { object_id: 'HZ-2', category: null }] }, { items: null }],
    })
    assert.deepEqual([...map], [['HZ-1', '급경사지']])
    assert.equal(categoriesOf(null).size, 0)
  })

  it('분류 이름 그대로 묶고 기호는 분류로 고른다', () => {
    const look = lookOf('RISK_AREA', '급경사지')
    assert.equal(look.sub?.label, '급경사지')
    assert.equal(look.icon, 'map_steep_slope')
    assert.equal(lookOf('RISK_FACTOR', '지하차도(취약시설)').icon, 'map_underpass')
    assert.equal(lookOf('RISK_AREA', '홍수취약지구').sub?.label, '홍수취약지구')
  })

  it('분류가 없으면 세부 종류 없음(「기타」) — 이름으로 짐작하지 않는다', () => {
    const look = lookOf('RISK_AREA', null)
    assert.equal(look.sub, null)
    assert.equal(matchFilter(filterKey('riskArea', null), look), true)
  })

  it('분류 이름에 「/」가 있어도 걸러진다', () => {
    const look = lookOf('RISK_AREA', '주택/상가')
    assert.equal(matchFilter(filterKey(look.entry.id, look.sub?.id), look), true)
  })
})

describe('분류가 빠진 지도 대상', () => {
  it('위험·취약 대상만, 아는 것과 중복을 빼고 묻는다', () => {
    const known = new Map([['HZ-1', '급경사지']])
    assert.deepEqual(missingCategoryIds(['HZ-1', 'HZ-2', 'HZ-2', 'SL-3', 'FT-4', 'RV-5', null, undefined], known), ['HZ-2', 'SL-3'])
  })

  it('위험·취약 분류는 핀 기호가 서로 다르다', () => {
    const categories = ['자연재해위험개선지구', '풍수해생활권 종합정비지구', '홍수취약지구', '산사태취약지역', '급경사지', '재해위험저수지']
    const icons = categories.map((c) => lookOf('RISK_AREA', c).icon)
    assert.equal(new Set(icons).size, categories.length)
  })
})

describe('요약 보기 분류별 줄', () => {
  it('둘 이상일 때만, 앞 3개 + 외 N', () => {
    assert.equal(categoryLine([['침수흔적', 9]], '건'), null)
    assert.equal(categoryLine([['급경사지', 7], ['홍수취약지구', 2]], '곳'), '분류별 · 급경사지 7곳 / 홍수취약지구 2곳')
    assert.equal(categoryLine([['가', 4], ['나', 3], ['다', 2], ['라', 1]], '곳'), '분류별 · 가 4곳 / 나 3곳 / 다 2곳 / 외 1')
  })
})
