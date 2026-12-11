"use client";
import { useSyncExternalStore } from "react";

/**
 * 지금 대화에서 도는 질문 — 개발서버 SearchPage agent.running · briefingRunning.
 * 질문 칸은 더 이상 막지 않는다(개발서버 7405094 · 7b124a7 통합 대기열 — 질문 수에 제한이 없고, 동시에 돌 수 있는 수(계정 4)를 넘으면
 * 서버 작업 대기열에서 보낸 순서대로 「대기 중입니다.」로 기다린다 — FUN-UFR-301008). 전의 질문 칸 잠금(askLocked — R57)은 없앴다.
 * 계산은 통합 탐색(explore)이 하고, 머리줄 [자동 시연](AppShell — 브리핑 세트가 도는 동안만 막는다)·새 배포 새로고침 미룸(UpdateNotice)이 이 작은 저장소로 읽는다.
 */
const RUNNING = ["QUEUED", "SUBMITTED", "RUNNING"];

interface TurnLike {
  jobId?: string;
  pending?: boolean;
  error?: string;
  group?: unknown;
}

/**
 * 이 대화에서 아직 도는 턴 수 — 개별(브리핑 세트 묶음이 아닌 것)과 브리핑 세트 묶음을 따로 센다. 작업 상태를 아직 모르는 턴은 돌지 않는 것으로 본다.
 * stopped = [중단]을 받아들여 상류의 끝을 기다리는 작업(이미 멈춘 것 — 세지 않는다)
 */
export function countRunning(
  turns: readonly TurnLike[],
  stateOf: (jobId: string) => string | undefined,
  stopped: (jobId: string) => boolean = () => false,
): { single: number; briefing: number } {
  let single = 0;
  let briefing = 0;
  for (const t of turns) {
    if (t.error) continue;
    const st = t.jobId ? stateOf(t.jobId) : undefined;
    const live = t.pending || (st !== undefined && RUNNING.includes(st) && !(t.jobId && stopped(t.jobId)));
    if (!live) continue;
    if (t.group) briefing++;
    else single++;
  }
  return { single, briefing };
}

export interface AskActivity {
  /** 개별 질문이 하나라도 도는 중(개발서버 agent.running) */
  running: boolean;
  /** 브리핑 세트가 도는 중(개발서버 briefingRunning) — 머리줄 [자동 시연]을 막는다 */
  briefingRunning: boolean;
}

export function askActivityOf(n: { single: number; briefing: number }): AskActivity {
  return { running: n.single > 0, briefingRunning: n.briefing > 0 };
}

const IDLE: AskActivity = { running: false, briefingRunning: false };
let state: AskActivity = IDLE;
const subs = new Set<() => void>();

export const askActivityBus = {
  get: () => state,
  set(next: AskActivity) {
    if (next.running === state.running && next.briefingRunning === state.briefingRunning) return;
    state = next;
    subs.forEach((f) => f());
  },
  reset: () => askActivityBus.set(IDLE),
  subscribe(f: () => void) {
    subs.add(f);
    return () => {
      subs.delete(f);
    };
  },
};

export function useAskActivity(): AskActivity {
  return useSyncExternalStore(askActivityBus.subscribe, askActivityBus.get, () => IDLE);
}
