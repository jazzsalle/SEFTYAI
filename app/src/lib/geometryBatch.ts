/**
 * 도형 조회를 무거운 것과 가벼운 것으로 나눈다(UFR-004-002-01).
 *
 * <p>
 * 사건 침수흔적 묶음·하천·침수지도는 면이 커서 늦게 온다. 한 번에 묶어 물으면 그 하나가 제한시간을 넘길 때
 * 답의 핀까지 모두 사라진다. 나눠 물으면 핀은 먼저 서고, 면이 실패해도 남는다.
 * </p>
 */
const HeavyKeys = new Set(['event_master_id', 'event_id', 'event_flood_trace', 'plan_id', 'river_code', 'flood_map_id', 'geoai_area_id'])
const HeavyValue = /^(RIVER_FLOOD|URBAN_FLOOD|FTB-|RV-|RBP-)/

export function isHeavyGeometry(item: { key: string; value: string }): boolean {
  return HeavyKeys.has(item.key) || (item.key === 'spatial_object_id' && HeavyValue.test(item.value))
}

/** 물을 묶음 — 가벼운 것 먼저. 빈 묶음은 뺀다. */
export function geometryBatches<T extends { key: string; value: string }>(items: T[]): { heavy: boolean; items: T[] }[] {
  return [false, true]
    .map((heavy) => ({ heavy, items: items.filter((i) => isHeavyGeometry(i) === heavy) }))
    .filter((b) => b.items.length > 0)
}

/** 묶음 하나의 받은 봉투(EXT-01). */
export interface GeometryReply {
  status?: string
  result?: { features?: unknown[]; missing?: unknown[]; [k: string]: unknown } | null
  [k: string]: unknown
}

const gotShapes = (r: GeometryReply | null): boolean => !!r?.result && (r.status === 'SUCCESS' || r.status === 'PARTIAL_SUCCESS')

/**
 * 묶음마다 받은 봉투를 하나로 — 하나라도 받았으면 받은 도형을 모두 담는다. 도형 값은 받은 그대로다.
 * 무거운 묶음만 못 받았으면 heavy_failed 를 세워 화면이 그 묶음만 더 긴 제한시간으로 다시 묻게 한다.
 * 하나도 못 받았으면 받은 봉투(실패 상태)를 그대로. 핀 묶음이 봉투조차 없이 끝났으면 null — 저장하지 않고 통째로 다시 받는다.
 */
export function mergeGeometry(replies: { heavy: boolean; body: GeometryReply | null }[]): (GeometryReply & { heavy_failed?: boolean }) | null {
  if (replies.some((r) => !r.heavy && !r.body)) return null
  const bodies = replies.filter((r) => gotShapes(r.body)).map((r) => r.body as GeometryReply)
  if (bodies.length === 0) return replies.find((r) => r.body)?.body ?? null
  if (replies.length === 1) return bodies[0]
  return {
    ...bodies[0],
    status: bodies.length === replies.length && bodies.every((b) => b.status === 'SUCCESS') ? 'SUCCESS' : 'PARTIAL_SUCCESS',
    result: {
      ...bodies[0].result,
      features: bodies.flatMap((b) => b.result?.features ?? []),
      missing: bodies.flatMap((b) => b.result?.missing ?? []),
    },
    ...(replies.some((r) => r.heavy && !gotShapes(r.body)) ? { heavy_failed: true } : {}),
  }
}
