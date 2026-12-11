/**
 * 중대본·상황보고서 요약 — 개발서버 features/panel/lib/eventReport.ts(ab3ec91 · 727965a) 이식.
 * FUN-UFR-503001 · Figma SCR-UNE-204002 「보고서·근거」 · 화면설계서 v1.6 슬라이드 60 ⑫ — 화면 없이 시험하는 판정.
 * 재료는 T3Q-13 GET /v1/events/{id}/reports(size=50). 요약은 T3Q 가 보고서에서 그대로 뽑은 머리글·절 앞부분이라 고쳐 쓰지 않는다.
 */

/** 화면설계서 문구 — 연결된 보고서가 없거나 받지 못한 사건. */
export const NO_REPORT_TEXT = "연결된 보고서 요약이 없습니다.";
/** T3Q 가 안내문(warnings.REPORT_EXTRACT)을 싣지 않았을 때의 처리 조건 안내. */
export const REPORT_EXTRACT_TEXT = "요약은 보고서 원문 발췌이고, 수치는 보고 시각의 잠정 집계입니다.";
/** 한 번에 받는 보고서 수(T3Q 상한) — 12/10 실측 한 사건 최대 38건. */
export const REPORT_PAGE_SIZE = 50;

export interface EventReport {
  report_id?: string | null;
  title?: string | null;
  report_no?: string | number | null;
  as_of?: string | null;
  as_of_precision?: string | null;
  headlines?: (string | null)[] | null;
  sections?: { heading?: string | null; lines?: (string | null)[] | null }[] | null;
  disclosure_level?: string | null;
  agency?: string | null;
  link?: { selection_criteria?: string | null } | null;
}

export interface ReportsResult {
  total_count?: number | null;
  reports?: EventReport[] | null;
}

export interface ReportView {
  key: string;
  title: string;
  /** 공개 등급 — 받은 글자 그대로. */
  disclosure: string | null;
  /** 「비공개」만 주의 색. */
  nonPublic: boolean;
  /** 기준 시각 · 보고 차수 · 발행기관 — 값이 있는 것만. */
  meta: { label: string; value: string }[];
  /** 사건에 이어 붙인 기준(T3Q link.selection_criteria) — 보고서가 이 사건의 것이라고 단정하지 않게 보인다. */
  linkBasis: string | null;
  headlines: string[];
  sections: { heading: string | null; lines: string[] }[];
}

function text(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const s = String(value).trim();
  return s === "" ? null : s;
}

/** 원문에 섞인 마크다운 제목 표시(「#### □ 대응상황」)만 걷어낸다. 태그는 글자로만 그린다. */
function line(value: unknown): string | null {
  const s = text(value);
  return s === null ? null : text(s.replace(/^#{1,6}\s+/, ""));
}

/** 날짜까지만 아는 보고서(DATE)에 00:00 을 붙이지 않는다. */
export function asOfText(asOf: string | null | undefined, precision?: string | null): string | null {
  const s = text(asOf);
  if (s === null) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}:\d{2}))?/.exec(s);
  if (!m) return s;
  const day = `${m[1]}.${m[2]}.${m[3]}`;
  return precision === "DATE" || !m[4] ? day : `${day} ${m[4]}`;
}

export function reportViews(result: ReportsResult | null | undefined): ReportView[] {
  return (result?.reports ?? []).map((r, i) => {
    const disclosure = text(r.disclosure_level);
    const asOf = asOfText(r.as_of, r.as_of_precision);
    const no = text(r.report_no);
    const agency = text(r.agency);
    return {
      key: text(r.report_id) ?? `r${i}`,
      title: text(r.title) ?? "—",
      disclosure,
      nonPublic: disclosure?.replace(/\s/g, "") === "비공개",
      meta: [
        ...(asOf ? [{ label: "기준 시각", value: asOf }] : []),
        ...(no ? [{ label: "보고 차수", value: no }] : []),
        ...(agency ? [{ label: "발행기관", value: agency }] : []),
      ],
      linkBasis: text(r.link?.selection_criteria),
      headlines: (r.headlines ?? []).map(line).filter((s): s is string => s !== null),
      sections: (r.sections ?? [])
        .map((s) => ({ heading: text(s.heading), lines: (s.lines ?? []).map(line).filter((x): x is string => x !== null) }))
        .filter((s) => s.lines.length > 0),
    };
  });
}

/** 원문 발췌·잠정 집계 안내 — T3Q 안내문이 있으면 그대로. */
export function reportNotice(warnings: unknown): string {
  if (Array.isArray(warnings)) {
    for (const w of warnings as { code?: unknown; message?: unknown }[]) {
      const message = w?.code === "REPORT_EXTRACT" ? text(w.message) : null;
      if (message) return message;
    }
  }
  return REPORT_EXTRACT_TEXT;
}

/** 한 쪽(50건, T3Q 상한)만 받는다 — 더 있으면 그렇다고 알린다. */
export function missingReports(result: ReportsResult | null | undefined): string | null {
  const total = result?.total_count;
  const got = result?.reports?.length ?? 0;
  return typeof total === "number" && total > got ? `전체 ${total}건 중 ${got}건만 받았습니다.` : null;
}
