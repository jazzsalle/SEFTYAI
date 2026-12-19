"use client";
import { createContext, useContext } from "react";
import type { Citation } from "@/lib/contract/agent";
import type { RefLike } from "@/lib/mapRef";
import type { DocRow } from "@/lib/docRefs";

export type TabKind = "map" | "summary" | "sop" | "doc" | "detail" | "evidence";
export interface PanelTab {
  key: string;
  kind: TabKind;
  title: string;
  /** 닫을 수 없는 고정 탭 (지자체 계정의 「대응절차」) */
  pinned?: boolean;
  citation?: Citation;
  /** T3Q Data API 상세 (T3Q-10·15·16·17 등) — ID 는 T3Q 가 준 값 그대로 */
  detail?: { api: string; id: string; label: string; ctx?: Record<string, unknown> | null; entityType?: string | null };
  /** 답의 근거 문서 쪽(T3Q 쪽 본문 API) — 탭은 하나, 다른 근거를 누르면 내용만 바뀐다 */
  evidence?: { jobId: string; row: DocRow; rows: DocRow[]; view?: string };
}

export interface ExploreApi {
  openCitation: (c: Citation) => void;
  /**
   * ctx = 비교 조건(유사사례 목록의 query_context) — 사건 상세에서 유사도 근거(T3Q-11) 조회에 씀. 기준 사건으로 순위를 매긴 답이면 { reference_event_id }(lib/caseContext). 안 주면 그 사건을 마지막으로 눌렀을 때의 조건.
   */
  openDetail: (api: string, id: string, label: string, ctx?: Record<string, unknown> | null) => void;
  /** 답의 대상(refs)을 지도에 — ref 를 주면 그 대상 선택 */
  showOnMap: (jobId: string, ref?: string) => void;
  /**
   * 답 속 이름·대상 목록·한눈 요약의 이름을 누름 — 개발서버 usePanel.openEntity 그대로:
   * 위치가 있으면 지도만 옮겨 말풍선을 띄우고(상세 탭은 말풍선 「상세 보기」로), 위치가 없으면 상세 탭을 바로 보인다.
   * 계획지식·하천은 늘 상세 탭. detail = 목록의 [상세 보기] — 지도를 거치지 않고 상세 탭을 바로 보인다
   */
  openEntity: (jobId: string, ref: RefLike, detail?: boolean) => void;
  /**
   * 재난 사건을 누름 — 그 답의 refs 에 위치가 있으면 지도 먼저, 없거나 detail 이면 사건 상세(T3Q-10). 개발서버 usePanel.openEvent.
   * ctx(유사도 비교 조건)는 지도를 거쳐 말풍선에서 열어도 같게 쓰이도록 기억한다
   */
  openEvent: (jobId: string, event: { id: string; label: string; ctx?: Record<string, unknown> | null; detail?: boolean }) => void;
  /** 지도에서 대상을 누름 — 고른 표시만(지도 맞춤 없음). key = `${jobId}:${ref}` */
  selectOnMap: (key: string) => void;
  /**
   * 하천 상세의 [지도에서 보기](FUN-UFR-606001, 개발서버 SidePanel showRiverOnMap) — 지도 탭으로 가서 그 하천을 짚는다.
   * 지금 지도가 그리는 답에 그 하천이 있으면 그것을, 없으면(계획의 대상 하천 · 지류 · 상위 하천) EXT-01 도형을 지도에 얹어 짚는다.
   * 얹은 하천은 지도가 다른 답으로 바뀌면 걷는다. 없으면 단추를 달지 않는다
   */
  showRiverOnMap?: (river: { id: string; name: string; code: string; geometry: { type: string; coordinates: unknown }; precision: string | null }) => void;
  /**
   * 사건 상세의 사건 위치·연관 객체, 계획 상세의 관련 객체 [지도에서 보기](FUN-UFR-403001 · 504001 · 604005) — 지도 탭으로 가서 그 객체를 짚는다.
   * 답에 없는 객체면 T3Q 가 준 도형 열쇠로 EXT-01 을 받아 지도에 얹는다. 다른 답이나 다른 대화로 바뀌면 걷는다(lib/mapExtra). 없으면 단추를 달지 않는다
   */
  showRefOnMap?: (ref: RefLike) => void;
  /** 답의 근거 표지·「근거 문서」 줄·문서 속 그림을 누름 — 우측 「근거 문서」 탭에 그 쪽(view = 「figure:f1」 이면 그 그림부터) */
  openEvidence: (jobId: string, row: DocRow, rows: DocRow[], view?: string) => void;
  /** 지금 「근거 문서」 탭에 열려 있는 근거 */
  activeEvidence: { jobId: string; doc: string } | null;
  /** 「한눈 요약」 탭에서 이 답을 크게(답 카드 [패널에서 크게 보기]) */
  showSummary: (jobId: string) => void;
  selectedKey: string | null;
  /** 실패·유실·시간 초과한 답 다시 질의 — 같은 요청(문맥 포함)으로 */
  retry: (jobId: string) => void;
  /** 「이어서 물어보기」 추천 후속질문을 누름 — 그 글 그대로 이 대화에 이어 묻는다(개발서버 AnswerPanel onFollowUp · FUN-UFR-301003). 없으면 추천 후속질문을 보이지 않는다 */
  askSuggested?: (text: string) => void;
}

export const ExploreContext = createContext<ExploreApi | null>(null);
export const useExplore = () => {
  const v = useContext(ExploreContext);
  if (!v) throw new Error("ExploreContext 누락");
  return v;
};
