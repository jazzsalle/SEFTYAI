// 지도 말풍선의 「상세 보기」가 「상세가 있는 대상인가」를 갈래마다 맞는 조회로 묻게 하는 곳(FUN-UFR-702004).
// 개발서버 features/panel/lib/detailAvailable.ts(7a86c06 · 96c3237) 이식 — 사건은 사건 상세(T3Q-10), 하천은 하천 상세(T3Q-16)로 늘 열고,
// 침수흔적은 T3Q-30, 그 밖은 T3Q-15 로 묻는다.
import type { RefLike } from "./mapRef";

export interface DetailChecks {
  /** 재난 사건 — 사건 상세(T3Q-10)가 있다. */
  isEvent?: (r: RefLike) => boolean;
  isRiver: (r: RefLike) => boolean;
  isFloodTrace: (r: RefLike) => boolean;
  floodTrace: (r: RefLike) => Promise<boolean>;
  riskObject: (r: RefLike) => Promise<boolean>;
}

export function detailAvailable(r: RefLike, checks: DetailChecks): Promise<boolean> {
  if (checks.isEvent?.(r) || checks.isRiver(r)) return Promise.resolve(true);
  return checks.isFloodTrace(r) ? checks.floodTrace(r) : checks.riskObject(r);
}
