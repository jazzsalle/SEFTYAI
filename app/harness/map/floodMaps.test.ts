// 개발서버 tests/floodMaps.test.ts 를 vitest 로 옮김(내용 그대로 — node:test → vitest). npx vitest run harness/map/floodMaps.test
// 홍수위험지도(④) 도형 받기 — 기능분해도 V1.89 FUN-UFR-706004, 정의서 수정안 UFR-004-002-03.
// 「실패한 구역은 빠지고 N건 중 M건 표시」(PR #125 확인 항목) — 실패 상황을 흉내 내 확인한다.
// 실행: npm test
import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import { FloodBatch, FloodKinds, loadFloodShapes, type FloodApiLike, type FloodMapItemLike } from '@/lib/floodMaps'

/** 영천 15건과 같은 모양 — 지방하천·국가하천·도시침수 × D1~D5. */
const items: FloodMapItemLike[] = ['RIVER_FLOOD_LOCAL', 'RIVER_FLOOD_NATIONAL', 'URBAN_FLOOD'].flatMap((kind) =>
  ['D1', 'D2', 'D3', 'D4', 'D5'].map((g) => ({
    flood_map_id: `${kind}-47230-100-${g}`,
    depth_grade: { code: g, label: `${g} 등급` },
  })),
)

const shape = (id: string) => ({ result: { features: [{ geometry: { type: 'Polygon', coordinates: [[[0, 0]]], id } }] } })

function fakeApi(over: Partial<FloodApiLike> = {}, list: FloodMapItemLike[] = items): FloodApiLike & { asked: string[]; maxInFlight: number } {
  const state = { asked: [] as string[], maxInFlight: 0, inFlight: 0 }
  const api: FloodApiLike = {
    floodMaps: async () => ({ status: 'SUCCESS', result: { items: list } }),
    floodGeometry: async (id) => {
      state.asked.push(id)
      state.inFlight += 1
      state.maxInFlight = Math.max(state.maxInFlight, state.inFlight)
      await new Promise((r) => setTimeout(r, 1))
      state.inFlight -= 1
      return shape(id)
    },
    ...over,
  }
  return Object.assign(api, {
    get asked() {
      return state.asked
    },
    get maxInFlight() {
      return state.maxInFlight
    },
  })
}

describe('loadFloodShapes — 일부 구역 도형 실패', () => {
  it('모두 오면 15건 중 15건, 범례는 D1~D5', async () => {
    const r = await loadFloodShapes(fakeApi(), '47230')
    assert.ok(r)
    assert.equal(r.total, 15)
    assert.equal(r.shapes.length, 15)
    assert.deepEqual(r.grades.map((g) => g.code), ['D1', 'D2', 'D3', 'D4', 'D5'])
  })

  it('도형 요청이 오류인 구역은 빠지고 나머지는 그려진다 — 15건 중 13건', async () => {
    const api = fakeApi({
      floodGeometry: async (id) => {
        if (id.endsWith('LOCAL-47230-100-D1') || id.startsWith('URBAN_FLOOD-47230-100-D3')) throw new Error('UPSTREAM_ERROR')
        return shape(id)
      },
    })
    const r = await loadFloodShapes(api, '47230')
    assert.ok(r)
    assert.equal(r.total, 15)
    assert.equal(r.shapes.length, 13)
    assert.ok(!r.shapes.some((s) => s.id === 'RIVER_FLOOD_LOCAL-47230-100-D1'))
  })

  it('도형이 비어 오거나(features 없음) geometry 가 null 이어도 그 구역만 빠진다', async () => {
    const api = fakeApi({
      floodGeometry: async (id) => {
        if (id.includes('NATIONAL-47230-100-D2')) return { result: { features: [] } }
        if (id.includes('NATIONAL-47230-100-D3')) return { result: { features: [{ geometry: null }] } }
        if (id.includes('NATIONAL-47230-100-D4')) return {}
        return shape(id)
      },
    })
    const r = await loadFloodShapes(api, '47230')
    assert.ok(r)
    assert.equal(r.total, 15)
    assert.equal(r.shapes.length, 12)
  })

  it('한 등급이 모든 종류에서 빠지면 범례에서도 빠진다', async () => {
    const api = fakeApi({
      floodGeometry: async (id) => {
        if (id.endsWith('-D5')) throw new Error('timeout')
        return shape(id)
      },
    })
    const r = await loadFloodShapes(api, '47230')
    assert.ok(r)
    assert.equal(r.shapes.length, 12)
    assert.deepEqual(r.grades.map((g) => g.code), ['D1', 'D2', 'D3', 'D4'])
  })

  it('전부 실패해도 던지지 않고 「N건 중 0건」으로 돌려준다', async () => {
    const r = await loadFloodShapes(fakeApi({ floodGeometry: async () => Promise.reject(new Error('x')) }), '47230')
    assert.ok(r)
    assert.equal(r.total, 15)
    assert.equal(r.shapes.length, 0)
    assert.deepEqual(r.grades, [])
  })

  it('얕은 등급부터 깊은 등급 차례로 그려진다(깊은 쪽이 위)', async () => {
    const r = await loadFloodShapes(fakeApi(), '47230')
    assert.ok(r)
    const order = r.shapes.map((s) => s.grade)
    assert.deepEqual(order, [...order].sort())
  })
})

describe('loadFloodShapes — 구역 목록', () => {
  it('구역이 없으면(NO_RESULT) 도형을 부르지 않고 0건', async () => {
    const api = fakeApi({ floodMaps: async () => ({ status: 'NO_RESULT', result: { items: [] } }) })
    const r = await loadFloodShapes(api, '47230')
    assert.ok(r)
    assert.equal(r.total, 0)
    assert.equal(api.asked.length, 0)
  })

  it('구역 목록(T3Q-36) 자체가 오류면 던진다 — 화면이 「불러오지 못했습니다」로 보인다', async () => {
    const api = fakeApi({ floodMaps: async () => Promise.reject(new Error('502')) })
    await assert.rejects(() => loadFloodShapes(api, '47230'))
  })

  it('SUCCESS 가 아니면(FORBIDDEN 등) 0건으로 본다', async () => {
    const api = fakeApi({ floodMaps: async () => ({ status: 'FORBIDDEN', result: { items } }) })
    const r = await loadFloodShapes(api, '47230')
    assert.ok(r)
    assert.equal(r.total, 0)
  })
})

describe('loadFloodShapes — 동시 요청 · 중간에 끔', () => {
  it('한 번에 4개씩만 받는다', async () => {
    const api = fakeApi()
    await loadFloodShapes(api, '47230')
    assert.equal(FloodBatch, 4)
    assert.ok(api.maxInFlight <= FloodBatch, `동시 ${api.maxInFlight}`)
    assert.equal(api.asked.length, 15)
  })

  it('다른 시·군·구를 누르거나 껐으면(stale) 더 받지 않고 null', async () => {
    const api = fakeApi()
    let batches = 0
    const r = await loadFloodShapes(api, '47230', {
      stale: () => {
        batches += 1
        return batches >= 3 // 목록 받은 뒤 1 · 첫 묶음 뒤 2 · 둘째 묶음 뒤 3 → 여기서 멈춤
      },
    })
    assert.equal(r, null)
    assert.equal(api.asked.length, FloodBatch * 2)
  })
})

// 막대 머리 [하천범람지도]·[도시침수지도] 켜기·끄기(사용자 지시 2026-12-19) — T3Q-36 map_type 으로 나눈다.
describe('loadFloodShapes — 지도 구분', () => {
  const typed: FloodMapItemLike[] = ['RIVER_FLOOD_LOCAL', 'RIVER_FLOOD_NATIONAL', 'URBAN_FLOOD'].flatMap((kind) =>
    ['D1', 'D2'].map((g) => ({ flood_map_id: `${kind}-26440-${g}`, map_type: kind, depth_grade: { code: g, label: g } })),
  )

  it('하천범람지도는 국가하천·지방하천만 센다·받는다', async () => {
    const api = fakeApi({}, typed)
    const r = await loadFloodShapes(api, '26440', { types: FloodKinds.river.types })
    assert.ok(r)
    assert.equal(r.total, 4)
    assert.ok(api.asked.every((id) => id.startsWith('RIVER_')))
  })

  it('도시침수지도는 도시침수만', async () => {
    const api = fakeApi({}, typed)
    const r = await loadFloodShapes(api, '26440', { types: FloodKinds.urban.types })
    assert.ok(r)
    assert.equal(r.total, 2)
    assert.deepEqual(api.asked.sort(), ['URBAN_FLOOD-26440-D1', 'URBAN_FLOOD-26440-D2'])
  })

  it('구분을 주지 않으면 모두(이전과 같음)', async () => {
    const r = await loadFloodShapes(fakeApi({}, typed), '26440')
    assert.equal(r?.total, 6)
  })
})
