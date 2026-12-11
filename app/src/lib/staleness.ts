/**
 * 기상특보 「지연」 표시 — 개발서버 features/search/lib/staleness.ts(ca38eb2) 이식.
 * 화면설계서 v1.6 특보 띠 · 특보 상세 「예외 3분 넘게 갱신이 없을 시 → 끝에 지연 표시」, 기능분해도 V1.90 FUN-UFR-104001.
 * 묵은 정도는 서버가 자기 시계로 세어 보낸 값만 쓴다(WeatherResponse.status.staleSeconds) — 브라우저 시계로 셈하면 시계가 틀어진 PC 에서
 * 멀쩡한 화면이 「40분 지연」으로 보인다.
 */
import type { WeatherResponse } from "./contract/agent";

/** 이만큼 묵으면 「지연」이라고 적는다(초) */
export const STALE_AFTER_SECONDS = 180;

/** 「{N}분 지연」. 지연이 아니거나 모르면 null */
export function staleText(staleSeconds: number | null | undefined): string | null {
  if (staleSeconds === null || staleSeconds === undefined || !(staleSeconds >= STALE_AFTER_SECONDS)) return null;
  return `${Math.floor(staleSeconds / 60)}분 지연`;
}

/** 마지막으로 기상청 조회에 성공한 시각 — 서버가 기억한 값, 없으면 이번 응답이 성공일 때 그 조회 시각(시연 특보 포함). 모르면 undefined */
export function wxUpdatedAt(w: WeatherResponse | null | undefined): string | undefined {
  if (!w) return undefined;
  return w.status.lastOkAt ?? (w.status.ok ? w.status.fetchedAt : undefined) ?? undefined;
}
