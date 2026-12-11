"use client";
import { useSyncExternalStore } from "react";
import type { AimView } from "./aiMode";

/**
 * 지금 AI 모드가 보이는 점검(자동 시연이면 가상 점검) — 머리줄의 AI 모드 창(AiModeModal)이 적고 통합 탐색이 읽는다.
 * 개발서버는 SearchSessionProvider 하나가 aiMode.status 를 들고 SearchPage 가 그대로 쓴다(demoAiMode ?? aiMode.status).
 * 우리는 점검을 도는 곳(AppShell 의 AiModeModal → useAiMode)과 질문을 보내는 곳(explore)이 따로라, 두 번 점검하지 않게 이 작은 저장소로 나눈다.
 * 통합 탐색은 이 값으로 AI 모드 실행의 참조 특보(조회 실패면 없이)·정보 기준시각·「기상특보 적용중」 태그 숨김을 가린다
 */
let view: AimView | null = null;
const subs = new Set<() => void>();

export const aimViewBus = {
  get: () => view,
  set(next: AimView | null) {
    if (next === view) return;
    view = next;
    subs.forEach((f) => f());
  },
  subscribe(f: () => void) {
    subs.add(f);
    return () => {
      subs.delete(f);
    };
  },
};

export function useAimView(): AimView | null {
  return useSyncExternalStore(aimViewBus.subscribe, aimViewBus.get, () => null);
}
