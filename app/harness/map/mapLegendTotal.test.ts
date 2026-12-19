// 개발서버 tests/mapLegendTotal.test.ts(b624f4d)를 vitest 로 옮김
/**
 * 지도 범례 「지도 표시 n곳」 — 한눈 요약의 대상 수와 같은 것을 센다(감리 FC-013).
 */
import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import { targetTotal } from '@/components/map/mapStyle'

describe('지도 표시 합계', () => {
  it('행정구역 중심은 답의 대상이 아니라 합계에서 뺀다(증적: 12+12+1 → 24)', () => {
    assert.equal(targetTotal([{ id: 'risk_area', n: 12 }, { id: 'risk_factor', n: 12 }, { id: 'region', n: 1 }]), 24)
  })
  it('위경도 지점도 뺀다', () => {
    assert.equal(targetTotal([{ id: 'risk_area', n: 5 }, { id: 'point', n: 1 }]), 5)
  })
  it('위치 표식만 있으면 0 이다', () => {
    assert.equal(targetTotal([{ id: 'region', n: 1 }, { id: 'point', n: 2 }]), 0)
  })
})
