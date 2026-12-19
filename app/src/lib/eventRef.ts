/**
 * 재난 사건 대상 — 사건 ID 와 지도에 보일 수 있는 ref(FUN-UFR-304001 · 304002). 개발서버 features/panel/lib/eventRef.ts(96c3237) 이식.
 */
import type { RefLike } from "./mapRef";

const EVENT_ID = /T\d{5}-\d{8}-\d{4}/;

/** 사건 ref 면 사건 ID. 시군구 묶음(사건ID:시군구)도 사건 ID 만 뗀다. */
export function eventIdOf(r: Pick<RefLike, "entity_type" | "entity_id" | "map">): string | null {
  if (r.entity_type !== "EVENT") return null;
  return EVENT_ID.exec(r.entity_id ?? "")?.[0] ?? EVENT_ID.exec(r.map?.value ?? "")?.[0] ?? null;
}

/** 지도에 찍을 수 있는가 — 지도 열쇠가 있고 «도형 없음» 으로 짚히지 않았다. */
export const onMap = (r: Pick<RefLike, "map">): boolean => !!r.map?.key && !!r.map.value && (r.map as { has_geometry?: boolean | null }).has_geometry !== false;

/** 답들의 refs 에서 이 사건의 지도 대상. 앞에 준 ref 가 먼저다. 없으면 지도에 보일 수 없다. */
export const eventMapRef = <R extends RefLike>(id: string, refs: R[]): R | null => refs.find((r) => eventIdOf(r) === id && onMap(r)) ?? null;
