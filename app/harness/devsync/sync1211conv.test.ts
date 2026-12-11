// 답 카드·대화·대기열·AI 모드 연계 — 개발서버 38f179b → origin/dev 따라잡기(12/11).
// 개발서버 tests/newAnswers · mixedView · aiModeLink · aiTag · aiModeChanges(referenceBreakText) · answerQueue 를 우리 함수에 옮겼다(글자·값 그대로, 우리 꼴만 맞춤).
// 줄 세우기(pickToStart · pickItemsToRun · AnswerScheduler)는 서버 작업 표가 맡아 옮기지 않았다 — 그 동작은 harness/jobs/cancelQueue 가 본다.
// npx vitest run harness/devsync/sync1211conv
import { describe, expect, it } from "vitest";
import { addPending, arrowDirection, detectArrivals, dropSeen, keepPending, newAnswerLabel, positionOf, type ArrivalTurn, type ViewPosition } from "@/lib/newAnswers";
import { briefingAlone, briefingAnchor, briefingSlot } from "@/lib/mixedView";
import { aiInfoTime, NewConversationNotice, opensNewConversation } from "@/lib/aiModeLink";
import { AiTagText, aiTagClearedText, aiTagTooltip, hhmm, keepsAiTag, referenceBreakText } from "@/lib/aiModeChanges";
import {
  BriefingStoppedText, GeneratingText, isUnfinished, jobRunning, jobStartedAt, jobStopped, jobWaiting, retryTargets, StoppedItemText, StoppedTurnText, stopPhase, WaitingText,
  type BriefingPhase,
} from "@/lib/answerQueue";
import { failureText } from "@/lib/answerText";
import type { BaseRegion } from "@/lib/baseRegion";

describe("새 답변 알림(개발서버 newAnswers — FUN-UFR-303007)", () => {
  const view = { top: 100, bottom: 600 };
  const turn = (no: number, running: boolean, hasAnswer: boolean): ArrivalTurn => ({ no, running, hasAnswer });

  it("positionOf — 보이는 영역 위쪽 밖이면 above, 아래쪽 밖이면 below, 조금이라도 겹치면 visible", () => {
    expect(positionOf({ top: -300, bottom: 100 }, view)).toBe("above");
    expect(positionOf({ top: -300, bottom: 50 }, view)).toBe("above");
    expect(positionOf({ top: 600, bottom: 900 }, view)).toBe("below");
    expect(positionOf({ top: 800, bottom: 900 }, view)).toBe("below");
    expect(positionOf({ top: 550, bottom: 900 }, view)).toBe("visible");
    expect(positionOf({ top: 0, bottom: 150 }, view)).toBe("visible");
    expect(positionOf({ top: 0, bottom: 900 }, view)).toBe("visible");
  });

  it("detectArrivals — 기다리던 질문이 답을 들고 끝나면 도착 · 실패·중단(답 글 없음)·처음부터 끝나 있던 턴은 아니다 · 여럿이면 턴 번호순", () => {
    expect(detectArrivals(new Set([2, 3]), [turn(1, false, true), turn(2, false, true), turn(3, true, false)])).toEqual([2]);
    expect(detectArrivals(new Set([1]), [turn(1, false, false)])).toEqual([]);
    expect(detectArrivals(new Set<number>(), [turn(1, false, true)])).toEqual([]);
    expect(detectArrivals(new Set([1, 3]), [turn(3, false, true), turn(1, false, true)])).toEqual([1, 3]);
  });

  it("addPending · dropSeen — 화면 밖에서 끝난 답만, 도착한 차례대로 · 두 번 올리지 않음 · 화면에 들어오면 뺀다 · 먼저 끝난 답이 맨 앞", () => {
    const at = (map: Record<number, ViewPosition>) => (no: number) => map[no] ?? "visible";
    expect(addPending([], [4, 2, 3], at({ 4: "below", 2: "above", 3: "visible" }))).toEqual([4, 2]);
    expect(addPending([4], [4, 5], at({ 4: "below", 5: "below" }))).toEqual([4, 5]);
    expect(dropSeen([4, 5, 6], at({ 4: "visible", 5: "below", 6: "above" }))).toEqual([5, 6]);
    let pending: number[] = addPending<number>([], [7], at({ 7: "below" }));
    pending = addPending(pending, [5], at({ 5: "below" }));
    expect(pending).toEqual([7, 5]);
  });

  it("keepPending — 사라졌거나 다시 돌고 있거나 답이 없는 턴은 뺀다", () => {
    expect(keepPending([1, 2, 3, 9], [turn(1, false, true), turn(2, true, false), turn(3, false, false)])).toEqual([1]);
  });

  it("우리 턴은 id 로 가리킨다 — 대화에 놓인 차례 그대로", () => {
    const t = (no: string, running: boolean, hasAnswer: boolean): ArrivalTurn<string> => ({ no, running, hasAnswer });
    expect(detectArrivals(new Set(["t2", "t1"]), [t("t1", false, true), t("t2", false, true)])).toEqual(["t1", "t2"]);
  });

  it("화살표 — 기본은 아래, 새 답변이 화면 위쪽이면 위 · 문구 「새 답변 {n}개」", () => {
    expect(arrowDirection("below")).toBe("down");
    expect(arrowDirection(null)).toBe("down");
    expect(arrowDirection("above")).toBe("up");
    expect(newAnswerLabel(1)).toBe("새 답변 1개");
    expect(newAnswerLabel(3)).toBe("새 답변 3개");
  });
});

describe("브리핑·일반 질문 한 대화창(개발서버 mixedView — FUN-UFR-205003·301008)", () => {
  it("briefingAnchor — 항목 턴 번호 중 가장 작은 것, 없으면 맨 끝", () => {
    expect(briefingAnchor([3, 1, 2, 4])).toBe(1);
    expect(briefingAnchor([undefined, 5, undefined])).toBe(5);
    expect(briefingAnchor([])).toBe(Number.POSITIVE_INFINITY);
    expect(briefingAnchor([undefined])).toBe(Number.POSITIVE_INFINITY);
  });

  it("briefingSlot — 일반 질문 앞·뒤·사이, 번호 없는 브리핑은 맨 끝", () => {
    expect(briefingSlot([5], 1)).toBe(0);
    expect(briefingSlot([1], 2)).toBe(1);
    expect(briefingSlot([1, 2, 7, 8], 3)).toBe(2);
    expect(briefingSlot([], 1)).toBe(0);
    expect(briefingSlot([1, 2], Number.POSITIVE_INFINITY)).toBe(2);
  });

  it("briefingAlone — 일반 질문이 없고 브리핑만 있을 때만 따로 그린다", () => {
    expect(briefingAlone(0, true)).toBe(true);
    expect(briefingAlone(1, true)).toBe(false);
    expect(briefingAlone(4, true)).toBe(false);
    expect(briefingAlone(0, false)).toBe(false);
  });
});

describe("AI 모드 실행 때의 대화 규칙(개발서버 aiModeLink — FUN-UFR-206001·206002)", () => {
  const at = (sido: string, sigungu?: string): { base: BaseRegion } => ({
    base: { sido: { code: sido, name: "시도" }, ...(sigungu ? { sigungu: { code: sigungu, name: "시군구" } } : {}) } as BaseRegion,
  });

  it("켠 뒤 처음 실행하면 새 대화 · 이어서 실행하면 그 대화 · 같은 시·도 안 시·군·구 변경은 이어 붙임 · 다른 시·도면 새 대화", () => {
    expect(opensNewConversation(null, at("26").base)).toBe(true);
    expect(opensNewConversation(at("26"), at("26").base)).toBe(false);
    expect(opensNewConversation(at("26", "26110"), at("26", "26140").base)).toBe(false);
    expect(opensNewConversation(at("26"), at("41").base)).toBe(true);
  });

  it("정보 기준시각 — YYYY.MM.DD HH:MM, 없거나 읽을 수 없으면 「—」 · 토스트 문구(화면설계서 v1.6)", () => {
    expect(aiInfoTime("2026-11-20T09:05:00")).toBe("2026.11.20 09:05");
    expect(aiInfoTime(null)).toBe("—");
    expect(aiInfoTime("아님")).toBe("—");
    expect(NewConversationNotice).toBe("새 대화를 시작했습니다. 이전 대화는 대화 이력에서 볼 수 있습니다.");
  });
});

describe("참조 구분선 · 「기상특보 적용중」 태그(개발서버 aiModeChanges · aiTag — FUN-UFR-206001·305002)", () => {
  const w = (key: string, kind: string, level: string, effectiveDe = "2026-12-02T09:00:00", areaName = "부산") => ({ warningKey: key, kind, level, areaName, effectiveDe, changeType: null });
  const at = new Date(2026, 11, 2, 14, 5);

  it("referenceBreakText — 바뀐 것 없음 · 설정 · 발효 · 단계 변경 · 일부 해제 · 모두 해제 · 여러 종류", () => {
    expect(referenceBreakText([w("a", "호우", "주의보")], [w("a", "호우", "주의보")], at)).toBeNull();
    expect(referenceBreakText([], [], at)).toBeNull();
    expect(referenceBreakText([], [w("a", "호우", "주의보")], at)).toBe("참조대상이 설정되었습니다 · 호우주의보 · 14:05");
    expect(referenceBreakText([w("a", "호우", "주의보")], [w("a", "호우", "주의보"), w("b", "강풍", "주의보")], at)).toBe("참조대상이 변경되었습니다 · 강풍주의보 발효 · 14:05");
    expect(referenceBreakText([w("a", "호우", "주의보")], [w("b", "호우", "경보")], at)).toBe("참조대상이 변경되었습니다 · 호우주의보 → 호우경보 · 14:05");
    expect(referenceBreakText([w("a", "호우", "주의보"), w("b", "강풍", "주의보")], [w("a", "호우", "주의보")], at)).toBe("참조대상이 변경되었습니다 · 강풍주의보 해제 · 14:05");
    expect(referenceBreakText([w("a", "호우", "주의보")], [], at)).toBe("참조대상이 해제되었습니다 · 호우주의보 · 14:05");
    expect(referenceBreakText([w("a", "호우", "주의보"), w("c", "풍랑", "주의보")], [w("b", "호우", "경보"), w("d", "강풍", "주의보")], at)).toBe(
      "참조대상이 변경되었습니다 · 강풍주의보 발효 외 2건 · 14:05",
    );
  });

  it("태그 글 · 툴팁(경보 먼저 → 최근 발효) · × 구분선", () => {
    expect(AiTagText).toBe("기상특보 적용중");
    expect(aiTagTooltip([w("a", "강풍", "주의보", "2026-12-02T10:30:00"), w("b", "호우", "경보", "2026-12-02T08:00:00")])).toBe(
      "적용 중인 특보 2건\n호우경보 · 08:00 발효\n강풍주의보 · 10:30 발효",
    );
    expect(aiTagClearedText([w("a", "호우", "주의보", "2026-12-02T08:00:00")], new Date(2026, 11, 2, 9, 7))).toBe("참조대상이 해제되었습니다 · 호우주의보 · 09:07");
    expect(hhmm(null)).toBe("--:--");
  });

  it("keepsAiTag — 모두 해제면 숨김 · 남아 있으면 둠 · 조회 실패는 해제가 아님 · 점검 결과가 없으면 둠", () => {
    expect(keepsAiTag({ collectStatus: "SUCCESS", warnings: [] })).toBe(false);
    expect(keepsAiTag({ collectStatus: "SUCCESS", warnings: [w("a", "호우", "주의보", "")] })).toBe(true);
    expect(keepsAiTag({ collectStatus: "FAILED", warnings: [] })).toBe(true);
    expect(keepsAiTag(null)).toBe(true);
  });
});

describe("질문 대기열·중단 규칙(개발서버 answerQueue — FUN-UFR-301008·301009)", () => {
  it("문구는 화면설계서 그대로", () => {
    expect(StoppedTurnText).toBe("답변 생성을 중단했습니다.");
    expect(StoppedItemText).toBe("이 항목의 생성을 중단했습니다.");
    expect(WaitingText).toBe("대기 중입니다.");
    expect(GeneratingText).toBe("답변 생성 중 ·");
    expect(BriefingStoppedText).toBe("브리핑 항목의 생성을 중단했습니다.");
    expect(failureText("CANCELLED")).toBe(StoppedTurnText);
  });

  it("브리핑 항목 중단 — 끝나지 않은 단계는 대기·진행 둘, 「모두 중단」은 그 둘만 멈춘다", () => {
    expect(isUnfinished("waiting")).toBe(true);
    expect(isUnfinished("running")).toBe(true);
    for (const p of ["done", "failed", "cancelled"] as BriefingPhase[]) expect(isUnfinished(p)).toBe(false);
    const before: BriefingPhase[] = ["done", "running", "waiting", "failed", "running"];
    expect(before.map(stopPhase)).toEqual(["done", "cancelled", "cancelled", "failed", "cancelled"]);
  });

  it("retryTargets — 번호를 주면 그 항목만(중단·실패) · 돌거나 줄에 선 것은 안 건다 · 번호가 없으면 실패한 것만", () => {
    const phases: BriefingPhase[] = ["failed", "cancelled", "running", "waiting", "failed"];
    expect(retryTargets(phases, 1)).toEqual([1]);
    expect(retryTargets(phases, 4)).toEqual([4]);
    expect(retryTargets(phases, 2)).toEqual([]);
    expect(retryTargets(phases, 3)).toEqual([]);
    expect(retryTargets(phases)).toEqual([0, 4]);
  });

  it("작업 요약으로 가린다 — 대기(QUEUED + slot_wait_at) · 중단(CANCELLED 또는 표시) · 답변 생성 중 · 경과는 보낸 때부터", () => {
    const q = { state: "QUEUED" as const, slot_wait_at: "2026-12-11T00:00:00Z", cancel_requested_at: null };
    expect(jobWaiting(q)).toBe(true);
    expect(jobRunning(q)).toBe(false);
    // 막 접수해 스트림을 여는 짧은 QUEUED 는 대기로 보이지 않는다(깜빡임 없음)
    expect(jobWaiting({ state: "QUEUED", slot_wait_at: null })).toBe(false);
    expect(jobRunning({ state: "QUEUED", slot_wait_at: null })).toBe(true);
    expect(jobStopped({ state: "RUNNING", cancel_requested_at: "2026-12-11T00:00:00Z" })).toBe(true);
    expect(jobRunning({ state: "RUNNING", cancel_requested_at: "2026-12-11T00:00:00Z" })).toBe(false);
    expect(jobStopped({ state: "CANCELLED" })).toBe(true);
    expect(jobStopped({ state: "DONE", cancel_requested_at: "2026-12-11T00:00:00Z" })).toBe(false);
    expect(jobStartedAt({ created_at: "a", submitted_at: "b" })).toBe("b");
    expect(jobStartedAt({ created_at: "a", submitted_at: null })).toBe("a");
  });
});
