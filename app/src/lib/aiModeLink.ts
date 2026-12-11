/**
 * AI 모드 창에서 브리핑·항목을 실행했을 때의 대화 규칙 — 개발서버 features/search/lib/aiModeLink.ts(7b124a7 · f8956b7) 이식.
 * 기능분해도 FUN-UFR-206001 · 206002 · 205001 ④⑥. 화면(explore page)이 쓰는 판단만 모았다 — React 없이 시험할 수 있게.
 */
import { isSameProvince } from "./dialogue";
import type { BaseRegion } from "./baseRegion";

/** 새 대화로 시작할 때 하던 대화가 있었으면 띄우는 토스트(화면설계서 v1.6 SCR-UNE-202001 ⑨⑩ 예외 · 기능분해도 V1.86 FUN-UFR-206001) */
export const NewConversationNotice = "새 대화를 시작했습니다. 이전 대화는 대화 이력에서 볼 수 있습니다.";

/** 대화에 붙이는 AI 모드 연계 표시 — 어느 점검의 정보로 답했는지(정보 기준시각) */
export interface AiLink {
  /** 그 점검의 정보 기준시각(ISO). 점검 기록이 없으면 null */
  checkedAt: string | null;
}

/**
 * AI 모드 창에서 실행할 때 <b>새 대화를 여는가</b>.
 * 켠 뒤 처음 실행할 때(last 가 없음)와 기준지역 시·도가 바뀐 뒤 실행할 때만 연다. 이어서 실행하는 세트·항목은 특보가 바뀌어도 그 대화에 등록한다.
 * AI 모드를 껐다 켜면 부르는 쪽이 last 를 비운다. 전국은 시·도가 아니다(lib/dialogue isSameProvince — 개발서버와 같은 규칙)
 * @param last 이번 AI 모드에서 마지막으로 실행했을 때의 기준지역(base = null 이면 전국). 아직 실행한 적 없으면 null
 */
export function opensNewConversation(last: { base: BaseRegion | null | undefined } | null, now: BaseRegion | null | undefined): boolean {
  if (last === null) return true;
  return !isSameProvince(last.base, now);
}

/** 정보 기준시각 글 — 「YYYY.MM.DD HH:MM」. 값이 없거나 읽을 수 없으면 「—」 */
export function aiInfoTime(checkedAt: string | null): string {
  if (!checkedAt) return "—";
  const d = new Date(checkedAt);
  if (Number.isNaN(d.getTime())) return "—";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
