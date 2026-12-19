// 개발서버 features/panel/lib/eventReport.ts(ab3ec91 · 727965a · 66e0349) 이식.
// 중대본·상황보고서 요약(FUN-UFR-503001 · Figma SCR-UNE-204002 「보고서·근거」 · 「중대본 보고서 화면 변경」 12-10) — 화면 없이 시험하는 판정.
// 재료는 T3Q-13 GET /v1/events/{id}/reports. 요약은 T3Q 가 보고서에서 그대로 뽑은 머리글·절 앞부분이라 고쳐 쓰지 않는다.

/** 보고서를 받지 못했을 때의 문구. */
export const NO_REPORT_TEXT = "연결된 보고서 요약이 없습니다.";
/** 보고서가 없는 사건 — T3Q 는 NOT_IN_SOURCE(12-11 실측)나 빈 목록으로 답한다. */
export const EMPTY_REPORT_TEXT = "보고서 없음";
/** 보고서 내용 위의 안내(시안 고정 문구). */
export const REPORT_NOTICE = "보고서 원문 일부이며, 숫자는 보고 시각 기준 잠정 집계입니다.";
/** 「이전 보고서」 목록을 한 번에 펼치는 건수. */
export const PREVIOUS_STEP = 5;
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
  /** 기준 시각 — 날짜까지만 알면 날짜만. */
  asOf: string | null;
  /** 보고 차수 — 「제41보」. 없으면 null. */
  no: string | null;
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

function reportNo(value: unknown): string | null {
  const s = text(value);
  return s !== null && /^\d+$/.test(s) ? `제${s}보` : s;
}

/** 가장 최근 것부터 — 기준 시각, 같으면 보고 차수. */
function newestFirst(a: EventReport, b: EventReport): number {
  const at = (text(b.as_of) ?? "").localeCompare(text(a.as_of) ?? "");
  if (at !== 0) return at;
  return (Number.parseInt(String(b.report_no ?? ""), 10) || 0) - (Number.parseInt(String(a.report_no ?? ""), 10) || 0);
}

export function reportViews(result: ReportsResult | null | undefined): ReportView[] {
  return [...(result?.reports ?? [])].sort(newestFirst).map((r, i) => {
    const disclosure = text(r.disclosure_level);
    return {
      key: text(r.report_id) ?? `r${i}`,
      title: text(r.title) ?? "—",
      disclosure,
      nonPublic: disclosure?.replace(/\s/g, "") === "비공개",
      asOf: asOfText(r.as_of, r.as_of_precision),
      no: reportNo(r.report_no),
      headlines: (r.headlines ?? []).map(line).filter((s): s is string => s !== null),
      sections: (r.sections ?? [])
        .map((s) => ({ heading: text(s.heading), lines: (s.lines ?? []).map(line).filter((x): x is string => x !== null) }))
        .filter((s) => s.lines.length > 0),
    };
  });
}

/** 근거(T3Q-19)를 문서별로 묶는다 — 「근거 문서」 한 줄에 그 문서의 쪽들. */
export function evidenceDocs<T extends { title?: string | null; page?: string | number | null }>(
  items: T[],
): { title: string; pages: string | null; items: T[] }[] {
  const docs = new Map<string, T[]>();
  for (const it of items) {
    const title = text(it.title) ?? "—";
    docs.set(title, [...(docs.get(title) ?? []), it]);
  }
  return [...docs].map(([title, list]) => {
    const pages = [...new Set(list.map((it) => text(it.page)).filter((p): p is string => p !== null))];
    return { title, pages: pages.length > 0 ? pages.join(", ") : null, items: list };
  });
}

/** 한 쪽(50건, T3Q 상한)만 받는다 — 더 있으면 그렇다고 알린다. */
export function missingReports(result: ReportsResult | null | undefined): string | null {
  const total = result?.total_count;
  const got = result?.reports?.length ?? 0;
  return typeof total === "number" && total > got ? `전체 ${total}건 중 ${got}건만 받았습니다.` : null;
}
