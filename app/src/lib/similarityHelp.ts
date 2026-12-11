/**
 * 유사도 점수와 도움말 — 개발서버 features/panel/lib/similarityHelp.ts(15fb1f5) 이식.
 * SCR-UNE-204002 v1.5 슬라이드 59 ⑦, 기능분해도 FUN-UFR-404004.
 * 점수·척도·안내문은 T3Q-11 이 준 값 그대로다 — 고정 안내문을 두지 않고, 다시 계산하지 않는다.
 */
export interface SimilarityLike {
  similarity?: Record<string, unknown> | null;
  disclaimer?: unknown;
}

export interface SimilarityBadge {
  /** T3Q 가 준 유사도 점수. 없으면 null. */
  score: number | null;
  /** T3Q 가 준 척도(예: 「0~100」). 없으면 null. */
  scale: string | null;
  /** T3Q 가 준 안내문(disclaimer). 없으면 null — 그러면 도움말을 띄우지 않는다. */
  help: string | null;
}

export function similarityBadge(s: SimilarityLike | null | undefined): SimilarityBadge | null {
  if (!s) return null;
  const sim = s.similarity;
  const rawScore = sim?.score;
  const score = typeof rawScore === "number" && Number.isFinite(rawScore) ? rawScore : null;
  const rawScale = sim?.scale;
  const scale = typeof rawScale === "string" && rawScale.trim() !== "" ? rawScale : null;
  const help = typeof s.disclaimer === "string" && s.disclaimer.trim() !== "" ? s.disclaimer : null;
  if (score === null && help === null) return null;
  return { score, scale, help };
}
