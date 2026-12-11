/**
 * 유사사례 조회현황 — 개발서버 features/search/lib/similarOutcome.ts(15fb1f5) 이식, 기능분해도 FUN-UFR-401002.
 * 정상 0건(NO_RESULT)과 연계오류·미제공을 가려 알린다.
 *  - ok          : 사건이 하나 이상 왔다.
 *  - empty       : 정상 0건(NO_RESULT, 또는 성공인데 0건).
 *  - unavailable : 원천이 값을 주지 않았다(DATA_NOT_AVAILABLE, 결과 칸이 없음).
 * 연계오류(호출 실패)는 봉투가 오지 않은 경우라 부르는 쪽이 따로 다룬다.
 * 우리 서버는 T3Q-04 를 전 쪽 이어받아 한 봉투로 합쳐 주는데(lib/server/similarAll), 합친 봉투도 첫 쪽의 status·data_gaps 를 그대로 둔다.
 */
export interface SimilarEnvelopeLike {
  status?: string | null;
  result?: { total_count?: number | null; items?: unknown[] | null } | null;
  data_gaps?: { reason?: string | null }[] | null;
}

export type SimilarOutcome = "ok" | "empty" | "unavailable";

export function similarOutcome(env: SimilarEnvelopeLike): SimilarOutcome {
  if ((env.result?.items ?? []).length > 0) return "ok";
  if (env.status === "NO_RESULT") return "empty";
  const unavailable =
    env.status === "DATA_NOT_AVAILABLE" || !env.result || (env.data_gaps ?? []).some((g) => g.reason === "DATA_NOT_AVAILABLE");
  return unavailable ? "unavailable" : "empty";
}

/** 조회 건수 — T3Q 가 준 total_count 그대로, 없으면 받은 건수. */
export function similarCount(result: SimilarEnvelopeLike["result"] | undefined): number {
  return result?.total_count ?? (result?.items ?? []).length;
}
