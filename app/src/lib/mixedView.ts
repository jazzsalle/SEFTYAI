/**
 * 브리핑 세트와 일반 질문을 한 대화창에 함께 표시하는 자리 계산 — 개발서버 features/search/lib/mixedView.ts(f25c681) 이식.
 * 기능분해도 FUN-UFR-205003 · 301008 · 205001 · 306002, 정의서 UFR-006-001-04 「대화 ID·새 대화」·UFR-006-001-10.
 *
 * 둘은 같은 대화의 턴이다(브리핑 항목도 대화 ID·순번을 받는다). 그래서 한 대화창에 보낸 순서대로 놓는다 —
 * 브리핑 세트는 그 항목들의 첫 턴 번호 자리에 한 덩어리로 선다.
 */

/** 브리핑 세트가 서는 자리의 턴 번호 — 항목 턴 번호 중 가장 작은 것. 번호가 없으면 맨 끝(무한대) */
export function briefingAnchor(turnNos: readonly (number | undefined)[]): number {
  const nos = turnNos.filter((n): n is number => typeof n === "number");
  return nos.length > 0 ? Math.min(...nos) : Number.POSITIVE_INFINITY;
}

/**
 * 일반 질문 목록(턴 번호 오름차순) 안에서 브리핑 세트가 설 자리.
 * 돌려주는 값은 «이 번호의 질문 앞에 선다» 의 목록 위치이고, 목록 길이와 같으면 맨 끝이다.
 */
export function briefingSlot(turnNos: readonly number[], at: number): number {
  const i = turnNos.findIndex((no) => no > at);
  return i === -1 ? turnNos.length : i;
}

/**
 * 가운데에 브리핑 결과만 따로 그릴지 — 일반 질문이 하나도 없을 때만 브리핑 결과를 따로 그린다.
 * 일반 질문이 있으면 대화창 안에 일반 질문과 브리핑을 함께 그린다 — 어느 쪽도 화면에서 사라지지 않게 한다
 */
export function briefingAlone(turnCount: number, hasBriefing: boolean): boolean {
  return hasBriefing && turnCount === 0;
}
