/**
 * 지도가 지금 보여 주는 «답» 의 열쇠(개발서버 features/search/lib/mapAnswerKey.ts 를 우리 짜임으로) — 강우막대를 열어 둔 채
 * 새 답이 오거나 다른 답을 고르면 막대를 닫는다(정의서 v1.81 UFR-004-002-03).
 *
 * 우리 화면은 지도가 그릴 답을 explore/page 의 mapScope(고른 답 jobId · 브리핑 묶음 `b:{묶음 id}` · 마지막으로 답이 온 jobId)로
 * 이미 고른다. 개발서버와 같게 하려면 두 가지만 더한다.
 * - 고른 답이 아직 오지 않았으면 열쇠가 없다('') — 보여 줄 답이 없는 것은 막대를 닫지 않는다.
 * - 브리핑은 답이 하나 올 때마다 열쇠가 바뀐다(답이 하나도 없으면 '').
 */
export function mapAnswerKey(scope: { key: string; jobs: readonly string[] }, answered: (jobId: string) => boolean): string {
  if (!scope.key) return "";
  if (scope.key.startsWith("b:")) {
    const n = scope.jobs.filter(answered).length;
    return n === 0 ? "" : `br:${scope.key.slice(2)}:${n}`;
  }
  return answered(scope.key) ? `t:${scope.key}` : "";
}

/**
 * 지도가 어느 대화의 어느 답을 그리는가 — 「지도에서 보기」로 얹은 객체(lib/mapExtra)의 범위(개발서버 8d7ff06 · 93505b2).
 * 답이 없는 대화는 지도 범위 열쇠가 똑같이 비어 있어, 대화 구분(새 대화 횟수 · 대화 ID)을 함께 넣지 않으면 앞 대화에서 얹은 객체가 되살아난다.
 */
export function mapScopeKey(conversation: string | number, answerId: string | null | undefined): string {
  return `${conversation}|${answerId ?? ""}`;
}
