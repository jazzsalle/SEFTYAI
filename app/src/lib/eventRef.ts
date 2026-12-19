/**
 * 재난 사건 대상 — 사건 ID 와 지도에 보일 수 있는 ref(개발서버 features/panel/lib/eventRef, FUN-UFR-304001 · 304002).
 * 위치가 있는 대상은 지도로 먼저 가고, 지도 말풍선의 「상세 보기」로 사건 상세를 연다.
 */
import { entityKey, type RefLike } from "./mapRef";

const EVENT_ID = /T\d{5}-\d{8}-\d{4}/;

/** 사건 ref 면 사건 ID. 시군구 묶음(「사건ID:시군구」)도 사건 ID 만 뗀다 */
export function eventIdOf(r: RefLike): string | null {
  if (r.entity_type !== "EVENT") return null;
  return EVENT_ID.exec(r.entity_id ?? "")?.[0] ?? EVENT_ID.exec(r.map?.value ?? "")?.[0] ?? null;
}

/** 지도에 찍을 수 있는가 — 지도 열쇠가 있고 «도형 없음» 으로 짚히지 않았다 */
export const onMap = (r: RefLike): boolean => !!r.map?.key && !!r.map?.value && r.map?.has_geometry !== false;

/** 답의 refs 에서 이 사건의 지도 대상. 앞에 준 ref 가 먼저다. 없으면 지도에 보일 수 없다 */
export const eventMapRef = <T extends RefLike>(id: string, refs: readonly T[]): T | null => refs.find((r) => eventIdOf(r) === id && onMap(r)) ?? null;

interface GeoLike {
  status?: string;
  heavy_failed?: boolean;
  result?: { features?: { geometry?: unknown; properties?: { key?: string; value?: string } }[] };
}

/**
 * 이 대상을 지도에 보일 수 있는가 — yes(도형 있음) · wait(도형을 아직 받는 중) · no(지도 열쇠가 없거나 도형이 없음).
 * 같은 key·value 를 가리키는 ref 는 도형 하나를 함께 쓰므로 ref 가 아니라 key·value 로 견준다.
 */
export function mapPlace(r: RefLike, geo: GeoLike | null | undefined): "yes" | "wait" | "no" {
  if (!onMap(r)) return "no";
  if (!geo) return "wait";
  const k = entityKey(r);
  if (geo.result?.features?.some((f) => f.geometry && `${f.properties?.key}:${f.properties?.value}` === k)) return "yes";
  return geo.heavy_failed ? "wait" : "no";
}
