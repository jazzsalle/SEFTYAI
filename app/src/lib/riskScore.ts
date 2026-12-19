/**
 * 개발서버 features/panel/lib/riskScore.ts(0ffea2b) 이식.
 *
 * 「위험도 산정」(T3Q-15 risk.risk_score_detail) 글자.
 *
 * T3Q 는 글자가 아니라 객체로 준다(실측 {"score": 66}). 점수가 속성 「위험도 점수」
 * (risk_score)와 같기만 하면 같은 값을 두 줄로 보이지 않는다.
 */
export function riskScoreText(detail: unknown, attributes: { key?: string | null; value?: unknown }[] = []): string | null {
  if (typeof detail === "string") return detail.trim() || null;
  if (typeof detail === "number") return String(detail);
  if (!detail || typeof detail !== "object" || Array.isArray(detail)) return null;
  const entries = Object.entries(detail).filter(([, v]) => (typeof v === "string" && v.trim() !== "") || typeof v === "number");
  const shown = attributes.find((a) => a.key === "risk_score");
  if (entries.length === 1 && entries[0][0] === "score" && shown && String(shown.value) === String(entries[0][1])) return null;
  return entries.map(([k, v]) => `${k === "score" ? "점수" : k} ${v}`).join(" · ") || null;
}
