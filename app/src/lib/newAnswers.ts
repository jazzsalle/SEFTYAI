/**
 * 새 답변 알림의 판단 — 개발서버 features/search/lib/newAnswers.ts(871ea5e) 이식.
 * 정의서 UFR-006-001-07 · 기능분해도 FUN-UFR-303007 · 화면설계서 SCR-UNE-203001 「새 답변 알림」.
 *
 * 사용자가 대화창의 다른 곳을 보는 동안 <b>화면 밖에서</b> 끝난 답을 「새 답변 n개」로 알린다.
 * 화면 위치를 재는 일은 훅(components/answer/useNewAnswers)이 하고, 여기는 잰 값을 가지고 하는 판단만 둔다 — DOM 없이 시험할 수 있다.
 * 개발서버는 턴 번호(no)로, 우리는 턴 id(data-turn-id)로 가리킨다 — 열쇠는 둘 다 받는다.
 */

/** 답 카드가 보이는 영역에 대해 어디에 있는지 */
export type ViewPosition = "above" | "visible" | "below";

/** 화면 위쪽 끝(top)과 아래쪽 끝(bottom)의 세로 좌표 */
export interface Box {
  top: number;
  bottom: number;
}

/** 상자가 보이는 영역(view)의 위쪽 밖 · 안(조금이라도 겹침) · 아래쪽 밖 가운데 어디인지 */
export function positionOf(box: Box, view: Box): ViewPosition {
  if (box.bottom <= view.top) return "above";
  if (box.top >= view.bottom) return "below";
  return "visible";
}

type Key = string | number;

/** 알림 판단에 필요한 턴의 모습 */
export interface ArrivalTurn<K extends Key = number> {
  no: K;
  /** 아직 답을 기다리는 중(줄에서 기다리는 것 포함) */
  running: boolean;
  /** 보여 줄 답 글이 있다 — 실패·중단은 답이 아니므로 알리지 않는다 */
  hasAnswer: boolean;
}

/**
 * 방금 도착한 답 — 이전에 기다리던 중이었는데 지금은 답을 들고 끝난 턴.
 * 한 번에 여럿이면 먼저 보낸 질문 순으로 돌려준다(번호면 번호순, id 면 대화에 놓인 차례).
 */
export function detectArrivals<K extends Key>(prevRunning: ReadonlySet<K>, turns: readonly ArrivalTurn<K>[]): K[] {
  return turns
    .filter((t) => prevRunning.has(t.no) && !t.running && t.hasAnswer)
    .map((t) => t.no)
    .sort((a, b) => (typeof a === "number" && typeof b === "number" ? a - b : 0));
}

/** 아직 알릴 자격이 있는 것만 남긴다 — 턴이 사라졌거나(새 대화) 다시 돌고 있거나 답이 없으면 뺀다 */
export function keepPending<K extends Key>(pending: readonly K[], turns: readonly ArrivalTurn<K>[]): K[] {
  return pending.filter((no) => {
    const turn = turns.find((t) => t.no === no);
    return turn !== undefined && !turn.running && turn.hasAnswer;
  });
}

/**
 * 새로 도착한 답을 알림 목록 끝에 덧붙인다 — 도착한 차례대로.
 * 이미 화면에 보이는 답은 알리지 않는다. 이미 목록에 있는 것은 두 번 올리지 않는다.
 */
export function addPending<K extends Key>(pending: readonly K[], arrivals: readonly K[], positionOfTurn: (no: K) => ViewPosition): K[] {
  const next = [...pending];
  for (const no of arrivals) {
    if (next.includes(no)) continue;
    if (positionOfTurn(no) === "visible") continue;
    next.push(no);
  }
  return next;
}

/** 사용자가 직접 스크롤해 화면에 들어온 답은 본 것으로 처리해 목록에서 뺀다(화면설계서 ③) */
export function dropSeen<K extends Key>(pending: readonly K[], positionOfTurn: (no: K) => ViewPosition): K[] {
  return pending.filter((no) => positionOfTurn(no) !== "visible");
}

/** 화살표 방향 — 기본은 아래, 다음 새 답변이 화면 위쪽에 있으면 위(화면설계서 「예외」) */
export function arrowDirection(next: ViewPosition | null): "up" | "down" {
  return next === "above" ? "up" : "down";
}

/** 버튼 문구 — 「새 답변 {n}개」 */
export function newAnswerLabel(count: number): string {
  return `새 답변 ${count}개`;
}
