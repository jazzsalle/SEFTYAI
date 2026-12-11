/**
 * [중단]으로 보낸 취소의 판정 — 개발서버 AgentJobs.IsCancelAccepted · CancelResultOf · AgentJobPoller.WasCancelled(208a63a · d366880 · 6b4f9ac) 이식.
 * 기능분해도 FUN-UFR-301009. 서버 작업 표(lib/server/jobs.ts)와 화면이 같은 규칙을 쓰도록 DB·React 없이 둔다.
 *
 *  · 취소 표시(cancel_requested_at)는 T3Q 에 취소를 보내기 **전에** 켠다 — 상류가 취소를 처리하며 마지막 응답을 취소 응답보다 먼저 보내도 끝내는 쪽이 표시를 본다.
 *    거절되거나(2xx 아님) 늦은 취소(ALREADY_COMPLETED)면 표시를 지운다.
 *  · 중단 판정은 「job_status: CANCELLED」 이거나 「취소를 받아들였고 마지막 응답이 답이 빈 SUCCESS」일 때만.
 *    취소가 늦어 이미 답이 만들어진 응답은 정상 종료로 남긴다(답을 버리지 않는다). NO_RESULT·DATA_NOT_AVAILABLE 같은 상류 상태는 그대로 둔다
 */

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** T3Q-02 취소 응답의 cancel_result — 뿌리에 있으면 그것, 없으면 result 안. 둘 다 없으면 null */
export function cancelResultOf(body: unknown): string | null {
  if (!isObj(body)) return null;
  if (typeof body.cancel_result === "string") return body.cancel_result;
  const inner = body.result;
  return isObj(inner) && typeof inner.cancel_result === "string" ? inner.cancel_result : null;
}

/** 취소를 받아들였는가 — 2xx 이고 cancel_result 가 ALREADY_COMPLETED 가 아니면(칸이 없어도 2xx 면 받아들임 — 설명서 6.1절) */
export function cancelAccepted(http: number, body: unknown): boolean {
  if (http < 200 || http >= 300) return false;
  return cancelResultOf(body)?.toUpperCase() !== "ALREADY_COMPLETED";
}

/** 취소가 늦었다 — 2xx 인데 그 질의는 이미 끝났다(ALREADY_COMPLETED). 그 질의의 답은 그대로 받는다 */
export function cancelLate(http: number, body: unknown): boolean {
  return http >= 200 && http < 300 && cancelResultOf(body)?.toUpperCase() === "ALREADY_COMPLETED";
}

/** 마지막 응답이 「취소됨」이라고 말한다 — NO_RESULT + result.job_status = CANCELLED(설명서 6.1절) */
export function replyCancelled(raw: unknown): boolean {
  if (!isObj(raw) || !isObj(raw.result)) return false;
  const js = raw.result.job_status;
  return typeof js === "string" && js.toUpperCase() === "CANCELLED";
}

/** 마지막 응답에 보여 줄 답 글(result.answer)이 있는가 */
export function replyHasAnswer(raw: unknown): boolean {
  if (!isObj(raw) || !isObj(raw.result)) return false;
  const a = raw.result.answer;
  return typeof a === "string" && a.trim() !== "";
}

/** 답이 빈 SUCCESS — 취소를 받아들인 작업이면 이 응답은 중단이다 */
export function emptySuccess(raw: unknown): boolean {
  return isObj(raw) && typeof raw.status === "string" && raw.status.toUpperCase() === "SUCCESS" && !replyHasAnswer(raw);
}

/** 이 작업이 취소로 끝났는가(개발서버 WasCancelled) — cancelRequested = 취소 표시가 남아 있다(받아들여진 취소) */
export function cancelledByReply(raw: unknown, cancelRequested: boolean): boolean {
  return replyCancelled(raw) || (cancelRequested && emptySuccess(raw));
}

/**
 * 받아들여진 취소가 이만큼 지나도 상류가 끝을 알려 주지 않으면(아직 하는 중 · 닿지 않음) 우리 쪽에서 중단으로 닫는다 —
 * 자리(계정 4·전체 8)가 오래 묶이지 않게. 개발서버는 상류의 마지막 응답을 끝까지 기다린다(작업 한도 8분)
 */
export const CANCEL_SETTLE_MS = 30_000;
