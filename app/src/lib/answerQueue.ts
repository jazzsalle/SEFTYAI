/**
 * 질문 대기열과 중단 규칙 — 개발서버 features/search/lib/answerQueue.ts(7405094 · 7b124a7 · f8956b7) 이식.
 * 정의서 UFR-006-001-10 · 기능분해도 FUN-UFR-301008(통합 대기열) · 301009(중단) · 303005(답변 생성 중 상태 줄).
 *
 * 개발서버는 브라우저가 줄(AnswerScheduler — 동시 4)을 세우고, 우리는 서버 작업 표(lib/server/jobs.ts)가 같은 줄을 세운다
 * (계정 4 · 보낸 순서대로). 그래서 「대기 중」·「중단」은 작업 요약의 값으로 가린다:
 *  · 대기 중 = 줄에서 차례를 기다리는 작업(QUEUED 이고 한도에 막힌 때 slot_wait_at 이 있다). 막 접수해 스트림을 여는 짧은 QUEUED 는 대기로 보이지 않는다
 *  · 중단 = 끝난 중단(CANCELLED) · [중단]을 받아들여 상류의 끝을 기다리는 작업(cancel_requested_at — 화면은 곧바로 중단으로 보인다)
 *  · 경과 = 상류에 보낸 때부터(줄에서 기다린 시간은 넣지 않는다)
 * 줄 세우기 함수(pickToStart · pickItemsToRun · AnswerScheduler)는 서버가 맡으므로 옮기지 않았다.
 */
import { isActive, type JobSummary } from "./jobTypes";

/** 대화창에서 질문을 중단했을 때 그 질문 자리에 띄우는 알럿(화면설계서 SCR-UNE-203001 「답변 중단」) */
export const StoppedTurnText = "답변 생성을 중단했습니다.";
/** 브리핑 항목을 중단했을 때 그 항목 자리에 띄우는 알럿(화면설계서 SCR-UNE-202003 「로딩」·「항목 일부 실패」) */
export const StoppedItemText = "이 항목의 생성을 중단했습니다.";
/** 대기열에서 차례를 기다리는 질문·항목의 상태 문구(화면설계서 SCR-UNE-203001 「다중 질문」 · 202003 「로딩」) */
export const WaitingText = "대기 중입니다.";
/** 답변이 만들어지는 동안의 상태 줄 — 뒤에 경과시간이 붙는다(화면설계서 203001 로딩·작성 중·다중 질문, 202003 로딩) */
export const GeneratingText = "답변 생성 중 ·";
/** 브리핑 세트를 모두 중단해 보여 줄 결과가 없을 때의 머리말(개발서버 BriefingPanel summarize) */
export const BriefingStoppedText = "브리핑 항목의 생성을 중단했습니다.";

type J = Pick<JobSummary, "state"> & Partial<Pick<JobSummary, "cancel_requested_at" | "slot_wait_at">>;

/** 사람이 멈춘 작업 — 끝난 중단 · 받아들여 상류의 끝을 기다리는 중단 */
export const jobStopped = (j: J): boolean => j.state === "CANCELLED" || (isActive(j.state) && !!j.cancel_requested_at);

/** 줄에서 차례를 기다리는 작업(아직 시작하지 않았다 — 도는 고리도 경과 시간도 없다) */
export const jobWaiting = (j: J): boolean => j.state === "QUEUED" && !!j.slot_wait_at && !j.cancel_requested_at;

/** 답변 생성 중(대기·중단 아님) */
export const jobRunning = (j: J): boolean => isActive(j.state) && !j.cancel_requested_at && !jobWaiting(j);

/** 대화의 진행 상황 셈(lib/dialogue activityOf)에 넘기는 작업 판정 — 대기열에서 기다림 · 이미 멈춤 */
export function jobLookups(jobs: Readonly<Record<string, J | undefined>>) {
  return {
    waitingOf: (id: string) => {
      const j = jobs[id];
      return !!j && jobWaiting(j);
    },
    stoppedOf: (id: string) => {
      const j = jobs[id];
      return !!j && jobStopped(j);
    },
  };
}

/** 경과를 세기 시작한 때 — 상류에 보낸 때, 아직이면 접수한 때 */
export const jobStartedAt = (j: Pick<JobSummary, "created_at"> & { submitted_at?: string | null }): string => j.submitted_at ?? j.created_at;

/** 브리핑 항목 한 건의 단계(개발서버 BriefingPhase) */
export type BriefingPhase = "waiting" | "running" | "done" | "failed" | "cancelled";

/** 아직 끝나지 않은 단계인가 — 「모두 중단」 이 멈추는 것은 이 둘이다 */
export function isUnfinished(phase: BriefingPhase): boolean {
  return phase === "waiting" || phase === "running";
}

/** 중단하면 그 항목의 다음 단계. 끝난 항목은 건드리지 않는다 */
export function stopPhase(phase: BriefingPhase): BriefingPhase {
  return isUnfinished(phase) ? "cancelled" : phase;
}

/**
 * [다시 시도]로 다시 보낼 항목의 자리 — 자리(only)를 주면 그 항목만, 주지 않으면 <b>실패한 것 모두</b>.
 * 번호 없이 부를 때 중단한 항목은 건드리지 않는다 — 사람이 일부러 멈춘 것을 되살리면 멈춘 뜻이 없어진다.
 * 돌고 있거나 줄에 서 있는 항목은 어느 쪽이든 다시 걸지 않는다(같은 질의가 두 번 걸리지 않게)
 */
export function retryTargets(phases: readonly BriefingPhase[], only?: number): number[] {
  const picked: number[] = [];
  phases.forEach((phase, i) => {
    if (only !== undefined) {
      if (i === only && (phase === "failed" || phase === "cancelled" || phase === "done")) picked.push(i);
      return;
    }
    if (phase === "failed") picked.push(i);
  });
  return picked;
}
