import { api } from "./api";

/** EXT-01 이 준 도형 하나 — 지도에 얹을 때 그대로 쓴다 */
export interface ObjectShape {
  geometry: { type: string; coordinates: unknown };
  precision: string | null;
  /** EXT-01 대표점·범위 그대로 */
  center?: [number, number] | null;
  bbox?: [number, number, number, number] | null;
}

/** 같은 열쇠는 한 번만 묻는다. 실패는 담지 않는다(다음에 다시) */
const seen = new Map<string, Promise<ObjectShape | null>>();

/** 공간객체 도형(EXT-01) 한 건 — T3Q 가 준 지도 열쇠 그대로. 도형이 없으면 null, 못 받으면 거절(reject) */
export function fetchShape(ref: string, key: string, value: string): Promise<ObjectShape | null> {
  const id = `${key}|${value}`;
  const hit = seen.get(id);
  if (hit) return hit;
  type Geo = { envelope?: { result?: { features?: { geometry?: ObjectShape["geometry"] | null; properties?: { precision?: string | null; center?: ObjectShape["center"]; bbox?: ObjectShape["bbox"] } }[] } | null } };
  const pending = api<Geo>("/api/t3q/geometry", { method: "POST", json: { items: [{ ref, key, value }] } }).then((r) => {
    const f = (r?.envelope?.result?.features ?? []).find((ft) => ft?.geometry);
    return f?.geometry ? { geometry: f.geometry, precision: f.properties?.precision ?? null, center: f.properties?.center ?? null, bbox: f.properties?.bbox ?? null } : null;
  });
  seen.set(id, pending);
  pending.catch(() => seen.delete(id));
  return pending;
}
