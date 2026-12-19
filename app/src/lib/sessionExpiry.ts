/** 만료를 예고하기 시작하는 남은 시간(SCR-UNE-101005). */
export const ExpiryWarningMs = 60_000

/**
 * 만료 안내를 띄울 때라면 남은 ms, 아직 아니면 <c>null</c>.
 *
 * <p>
 * 0 이 되어도 <c>null</c> 이 아니다 — 끝내는 것은 서버이고, 그 답이 올 때까지 창은 00:00 으로 남는다.
 * </p>
 */
export function expiryWarningLeft(expiresAt: number | null, now: number): number | null {
  if (expiresAt === null) return null

  const left = Math.max(0, expiresAt - now)
  return left <= ExpiryWarningMs ? left : null
}

/** MM:SS */
export function formatMmSs(ms: number) {
  const total = Math.floor(ms / 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`
}
