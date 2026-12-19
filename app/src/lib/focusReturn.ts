/*
 * 초점을 잃지 않게 하는 판단 (KWCAG 2.2 6.1.2 초점 이동과 표시).
 *
 * 창을 닫거나 화면 조각이 바뀌어 초점이 있던 요소가 없어지면 브라우저는 초점을 문서 처음(body)으로
 * 보낸다. 키보드 사용자는 그러면 하던 자리를 처음부터 다시 찾아야 한다.
 */

type Node_ = unknown

/** 초점이 아무 데도 없다(문서 처음으로 갔다). */
export function isFocusLost(current: Node_, body: Node_): boolean {
  return current === null || current === body
}

/**
 * 창을 닫을 때 연 단추로 돌려줄지. 사람이 이미 다른 곳을 짚었으면 그 초점을 뺏지 않는다 —
 * 초점을 잃었거나 닫히는 창 안에 남아 있을 때만 돌려준다.
 */
export function shouldReturnToOpener(
  opener: { isConnected: boolean } | null,
  current: Node_,
  body: Node_,
  insideClosing: boolean,
): boolean {
  if (!opener || opener === body || !opener.isConnected) return false
  return insideClosing || isFocusLost(current, body)
}

/**
 * 화면 조각이 바뀐 뒤 초점을 새 조각으로 옮길지. 바꾸기 전에 초점을 쥐던 요소가 <b>없어졌고</b>
 * 그래서 초점을 잃었을 때만이다 — 요소가 남아 있으면 사람이 스스로 뗀 것이다.
 */
export function shouldRescueFocus(
  last: { isConnected: boolean } | null,
  current: Node_,
  body: Node_,
): boolean {
  return last !== null && !last.isConnected && isFocusLost(current, body)
}
