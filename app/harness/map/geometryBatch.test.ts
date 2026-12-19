// 개발서버 tests/geometryBatch.test.ts(b624f4d)를 vitest 로 옮김
// 도형 조회 나눠 받기 — 무거운 면이 실패해도 핀은 남게(UFR-004-002-01, FUN-UFR-702001).
// 실행: npx vitest run harness/map/geometryBatch.test
import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import { geometryBatches, mergeGeometry } from '@/lib/geometryBatch'

const item = (key: string, value: string) => ({ key, value })

describe('geometryBatches', () => {
  it('핀 대상과 큰 면 대상을 가른다', () => {
    const got = geometryBatches([
      item('event_master_id', 'T10107-20200728-0001'),
      item('hazard_zone_id', '1'),
      item('spatial_object_id', 'URBAN_FLOOD-47230-100-N330'),
      item('spatial_object_id', 'HZ-1'),
    ])
    assert.deepEqual(got.map((b) => [b.heavy, b.items.map((i) => i.value)]), [
      [false, ['1', 'HZ-1']],
      [true, ['T10107-20200728-0001', 'URBAN_FLOOD-47230-100-N330']],
    ])
  })

  it('한 갈래뿐이면 묶음 하나', () => {
    assert.equal(geometryBatches([item('slope_no', '1')]).length, 1)
  })
})

// 우리 것 — 서버가 나눠 받은 봉투를 하나로(lib/server/jobs prefetchGeo)
describe('mergeGeometry', () => {
  const ok = (id: string) => ({ status: 'SUCCESS', result: { features: [{ id }], missing: [] } })

  it('둘 다 받으면 도형을 모두 담고 SUCCESS', () => {
    const got = mergeGeometry([{ heavy: false, body: ok('a') }, { heavy: true, body: ok('b') }])!
    assert.equal(got.status, 'SUCCESS')
    assert.deepEqual(got.result!.features, [{ id: 'a' }, { id: 'b' }])
    assert.equal(got.heavy_failed, undefined)
  })

  it('큰 면만 못 받으면 핀은 남기고 heavy_failed', () => {
    for (const body of [null, { status: 'TIMEOUT', result: null }]) {
      const got = mergeGeometry([{ heavy: false, body: ok('a') }, { heavy: true, body }])!
      assert.equal(got.status, 'PARTIAL_SUCCESS')
      assert.deepEqual(got.result!.features, [{ id: 'a' }])
      assert.equal(got.heavy_failed, true)
    }
  })

  it('묶음이 하나면 받은 봉투 그대로, 모두 실패면 받은 봉투·없으면 null', () => {
    const one = ok('a')
    assert.equal(mergeGeometry([{ heavy: true, body: one }]), one)
    const bad = { status: 'UPSTREAM_ERROR', result: null }
    assert.equal(mergeGeometry([{ heavy: false, body: bad }, { heavy: true, body: null }]), bad)
    assert.equal(mergeGeometry([{ heavy: true, body: null }]), null)
  })

  it('핀 묶음이 봉투 없이 끝나면 저장하지 않는다 — 통째로 다시 받게', () => {
    assert.equal(mergeGeometry([{ heavy: false, body: null }, { heavy: true, body: ok('b') }]), null)
  })
})
