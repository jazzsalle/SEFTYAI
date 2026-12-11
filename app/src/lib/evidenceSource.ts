/**
 * 객체 상세의 [근거 원문 보기] 판정 — 개발서버 features/panel/lib/evidenceSource.ts(05e69d7) 의 canOpenSource 이식.
 * 개발반영요청 11-25 5번 · ECA 행 284 · 310 · 324 · 기능분해도 FUN-UFR-603006 · 403003 · 604006.
 *
 * 근거문서 패널은 T3Q 쪽 본문 경로(/v1/agent/query/{request_id}/doc-refs/{doc}, API 설명서 §6.10) 하나로만 쪽 본문과
 * 원본 쪽 이미지를 받는다. 그래서 근거 한 건이 그 경로(url)를 실어 올 때만 연다.
 * 지금(11-23 · 11-25 · 11-26 실측) T3Q-19 는 그런 칸을 주지 않는다 — 받은 근거는 모두 TITLE_ONLY 또는 AGGREGATE_ONLY 이고
 * url · pdf_page 가 없다. 그 경로를 우리가 지어 붙이지 않는다. 따라서 지금은 단추가 늘 숨는다(빈 패널을 열지 않는다).
 */

/** 근거(T3Q-19 POST /v1/evidence/search) 한 건 — 객체 상세가 쓰는 칸만. */
export interface EvidenceItem {
  evidence_ref?: string | null;
  document_id?: string | null;
  title?: string | null;
  page?: string | number | null;
  section_path?: string | null;
  section_title?: string | null;
  paragraphs?: unknown[] | null;
  /** TITLE_ONLY · AGGREGATE_ONLY 면 열 원문이 없다(11-23 실측). */
  source_availability?: string | null;
  /** 근거문서 패널이 그 쪽을 받을 경로. T3Q 가 줄 때만 [근거 원문 보기]를 단다(지금은 오지 않는다). */
  url?: string | null;
}

/** 열 원문이 없는 근거 — 11-23 실측 · 개발반영요청 5번 주의. */
const NO_SOURCE = new Set(["TITLE_ONLY", "AGGREGATE_ONLY", "DATA_NOT_AVAILABLE"]);

/** T3Q 쪽 본문 경로 꼴(lib/dataGroups safeUrl 과 같은 모양). */
const DOC_REF_PATH = /^\/v1\/agent\/query\/[^/\s]+\/doc-refs\/[^/\s]+$/;

function text(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const s = String(value).trim();
  return s === "" ? null : s;
}

/**
 * [근거 원문 보기]를 달 수 있는 근거인가 — 원문 접근정보가 있을 때만.
 * 열 원문이 없다고 밝힌 근거(TITLE_ONLY 등)이거나 근거문서 패널이 받을 쪽 경로가 없으면 단추를 숨긴다.
 */
export function canOpenSource(item: EvidenceItem): boolean {
  const availability = text(item.source_availability);
  if (availability && NO_SOURCE.has(availability)) return false;
  const url = text(item.url);
  return url !== null && DOC_REF_PATH.test(url);
}
