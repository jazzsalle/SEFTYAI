/**
 * 계획지식 상세 패널(SCR-UNE-206002)과 대화창 「계획지식」 목록의 재료 — 개발서버 features/panel/lib/plan.ts(05e69d7 · be5a3f2 · 1931fbd · 01e6422 · 283eafc · 0ffea2b) 이식.
 * 개발반영요청 11-25 6번 · 13번 · ECA 행 312~326 · 185, 기능분해도 FUN-UFR-604002~604006.
 *
 * 값은 T3Q 가 준 그대로다 — T3Q-17(계획 상세) · T3Q-06(계획 목록) · T3Q-18(객체 관계) · T3Q-19(근거).
 * 안 준 칸은 줄째 숨기고, 자리를 채우려고 값을 짓지 않는다. 계획요약은 content.plan_summary 만 쓴다 —
 * 목록(T3Q-06)의 summary 로 대신하지 않는다. 화면 없이 시험할 수 있도록 React·서버 호출 없이 값만 다룬다.
 */
import type { EvidenceItem } from "./evidenceSource";

/** 계획 ID 꼴 — 하천기본계획 RBP-… · 위험지구 정비계획 HZP-…(T3Q 설명서 T3Q-06). */
const PLAN_ID_SHAPE = /^(RBP|HZP)-\S+$/;

/** 처음 보이는 관련 객체 수와 「{N}건 더보기」 한 번에 펼치는 수(ECA 행 323). 대화창 목록(13번)도 같다. */
export const PLAN_PAGE = 5;

/** 상세내용이 통째로 없을 때(ECA 행 312). */
export const NO_PLAN_DETAIL = "이 계획의 상세내용이 제공되지 않습니다.";

/** 값이 없는 칸 — 대화창 목록의 「{계획유형} · {대상지역} · {기준연도}년」 자리(13번). */
export const EMPTY_MARK = "-";

/** 객체관계(T3Q-18 POST /v1/kg/query) — 계획·하천 상세의 관련 객체가 함께 쓴다. */
export interface KgNode {
  id?: string | null;
  entity_type?: string | null;
  name?: string | null;
  has_geometry?: boolean | null;
  /** v1.1 — 법정 위험지구·재해위험저수지의 지구 종류 이름. */
  kind_label?: string | null;
  /** v1.1 — 지구의 시군구. 같은 이름 지구를 가른다. */
  region?: { sido_name?: string | null; sigungu_name?: string | null } | null;
  /** v1.1 — 도형 조회에 넣을 열쇠. */
  map?: { key?: string | null; value?: string | null } | null;
}
export interface KgEdge {
  source_id?: string | null;
  target_id?: string | null;
  relation_type?: string | null;
  relation_type_label?: string | null;
  relation_basis?: string | null;
  evidence_ref?: string | null;
  status?: string | null;
}
export interface KgResult {
  nodes?: KgNode[] | null;
  edges?: KgEdge[] | null;
  group_counts?: { entity_type?: string | null; count?: number | null }[] | null;
}

/** T3Q 의 고유 항목 한 줄. */
export interface PlanItem {
  label?: string | null;
  value?: string | number | null;
}

/** T3Q 의 고유 항목 구역 — type_specific_items[]. */
export interface PlanSection {
  section?: string | null;
  items?: PlanItem[] | null;
}

/** 다른 판 하나. T3Q 실측은 늘 빈 배열이라 꼴을 모른다 — 글자(ID)나 객체 둘 다 받는다. */
export type PlanVersionRef = string | { plan_id?: string | null; id?: string | null; version?: string | null; name?: string | null };

/** 계획 상세(T3Q-17 GET /v1/plans/{plan_id})의 result. 모든 칸이 빠질 수 있다. */
export interface PlanDetail {
  plan_id?: string | null;
  plan_type?: string | null;
  name?: string | null;
  target_area?: string | null;
  agency?: string | null;
  /** 수립기간 — 실측은 늘 null 이라 꼴을 모른다. */
  plan_period?: unknown;
  base_year?: number | string | null;
  version?: string | null;
  other_versions?: PlanVersionRef[] | null;
  content?: {
    plan_summary?: string | null;
    risk_causes?: unknown;
    mitigation_measures?: unknown;
    related_passage?: unknown;
    /** 본문 발췌의 출처(T3Q v1.1) — 구역마다 문서·절·쪽. */
    sources?: Record<string, PlanSource | null | undefined> | null;
  } | null;
  type_specific_items?: PlanSection[] | null;
  linked_risk_area_count?: number | null;
  linked_risk_area_ids?: string[] | null;
  evidence_refs?: string[] | null;
}

export interface PlanSource {
  document?: string | null;
  heading?: string | null;
  page?: number | null;
  page_to?: number | null;
  /** RIVER(그 하천 글) · REPORT(보고서 공통 글). */
  scope?: string | null;
}

const SOURCE_KEYS = [
  ["plan_summary", "계획요약"],
  ["risk_causes", "위험원인"],
  ["mitigation_measures", "저감대책"],
] as const;

/** 출처 줄(FUN-UFR-604004) — 문서 · 절 · 쪽. 문서나 절이 없는 구역은 만들지 않는다. */
export function planSourceRows(plan: PlanDetail): PlanRow[] {
  return SOURCE_KEYS.flatMap(([key, label]) => {
    const s = plan.content?.sources?.[key];
    const pages = typeof s?.page === "number" ? `p.${s.page}${typeof s.page_to === "number" && s.page_to !== s.page ? `~${s.page_to}` : ""}` : null;
    const value = [text(s?.document), text(s?.heading), pages].filter(Boolean).join(" · ");
    if (!value) return [];
    return [{ label, value: s?.scope === "REPORT" ? `${value} · 여러 하천에 공통인 글` : value }];
  });
}

/**
 * 칸 바로 아래 출처 캡션(FUN-UFR-604004 · Missions PR #149 디자인 검수) — 「출처 · {문서명} · p.{쪽}」.
 * label 은 계획요약 · 위험원인 · 저감대책. 문서도 쪽도 없으면 null(캡션 없음).
 */
export function planSourceCaption(plan: PlanDetail, label: string): string | null {
  const key = SOURCE_KEYS.find(([, l]) => l === label)?.[0];
  if (!key) return null;
  const s = plan.content?.sources?.[key];
  const pages = typeof s?.page === "number" ? `p.${s.page}${typeof s.page_to === "number" && s.page_to !== s.page ? `~${s.page_to}` : ""}` : null;
  const parts = [text(s?.document), pages].filter(Boolean);
  return parts.length > 0 ? `출처 · ${parts.join(" · ")}` : null;
}

/** 글이 기호 목록(∘ · ○ · - · • 로 시작하는 줄 둘 이상)이면 줄 목록, 아니면 null — 목록은 3줄 + [N건 더보기]로 접는다. */
export function proseList(value: string): string[] | null {
  const lines = value.split("\n").map((l) => l.trim()).filter(Boolean);
  return lines.length >= 2 && lines.every((l) => /^[∘○◦•·\-]/.test(l)) ? lines : null;
}

/** 관련 구절(FUN-UFR-604004) — T3Q 가 준 절 제목과 글 그대로. 글이 없으면 null. */
export function planPassage(plan: PlanDetail): { heading: string | null; text: string } | null {
  const p = plan.content?.related_passage as { heading?: unknown; text?: unknown } | null | undefined;
  const body = typeof p?.text === "string" ? p.text.trim() : "";
  return body ? { heading: typeof p?.heading === "string" ? p.heading.trim() || null : null, text: body } : null;
}

/** 계획 목록(T3Q-06 POST /v1/plans/search) 한 건. 상세와 같은 원천이다. */
export interface PlanListItem {
  plan_id?: string | null;
  plan_type?: string | null;
  name?: string | null;
  target_area?: string | null;
  base_year?: number | string | null;
  plan_period?: unknown;
  summary?: string | null;
}

/** 근거(T3Q-19) 한 건 — 객체 상세가 함께 쓰는 꼴(lib/evidenceSource). */
export type PlanEvidenceItem = EvidenceItem;

/** 항목·값 한 줄. */
export interface PlanRow {
  label: string;
  value: string;
}

/** 빈 값을 하나로 — null·빈칸·공백만은 «없음». */
export function text(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string" && typeof value !== "number") return null;
  const s = String(value).trim();
  return s === "" ? null : s;
}

/** 답의 ref 가 계획(206002 로 열 것)인가. 갈래가 PLAN 이거나 ID 가 계획 꼴이면 그렇다. */
export function isPlanRef(ref: { entity_type?: string | null; entity_id?: string | null }): boolean {
  if (ref.entity_type === "PLAN") return planIdOf(ref) !== null;
  return PLAN_ID_SHAPE.test(ref.entity_id?.trim() ?? "");
}

/** 계획 ref 의 계획 ID. 없으면 null — 그런 ref 는 계획 상세를 부를 수 없다. */
export function planIdOf(ref: { entity_id?: string | null }): string | null {
  return text(ref.entity_id);
}

/** 「2020년」. 숫자 넷이 아니어도 T3Q 가 준 글자에 「년」만 붙인다. */
function yearText(year: unknown): string | null {
  const y = text(year);
  return y ? `${y}년` : null;
}

/** 「2,848곳」. */
function countText(count: unknown): string | null {
  if (typeof count !== "number" || !Number.isFinite(count)) return null;
  return `${count.toLocaleString("ko-KR")}곳`;
}

/** 수립기간 — 글자면 그대로, {start,end} 꼴이면 「start~end」. 그 밖은 없음. */
function periodText(period: unknown): string | null {
  const plain = text(period);
  if (plain) return plain;
  if (typeof period !== "object" || period === null) return null;
  const p = period as Record<string, unknown>;
  const from = text(p.start ?? p.from);
  const to = text(p.end ?? p.to);
  if (!from && !to) return null;
  return `${from ?? ""}~${to ?? ""}`;
}

/** 글자 하나이거나 글자 목록인 칸(위험원인·저감대책) → 줄바꿈으로 이은 글. */
function proseText(value: unknown): string | null {
  if (Array.isArray(value)) {
    const lines = value.map(text).filter((v): v is string => v !== null);
    return lines.length > 0 ? lines.join("\n") : null;
  }
  return text(value);
}

/** 계획요약 상자 — content.plan_summary 만. 없으면 null(상자 숨김). */
export function planSummary(plan: PlanDetail): string | null {
  return text(plan.content?.plan_summary);
}

/** 기본정보 맨 끝 줄 — 화면은 「다른 판」 링크를 이 줄 앞에 끼운다. */
export const LINKED_RISK_AREA_LABEL = "연결 위험지구 수";

/**
 * 핵심 요약 3칸 — 계획유형 · 기준연도 · 연결 위험지구 수(ECA 행 312 ④).
 * 값 없는 칸은 뺀다. 하천기본계획은 계획유형·기준연도, 위험지구 정비계획은 계획유형·연결 위험지구 수가 남는다.
 */
export function planSummaryCells(plan: PlanDetail): PlanRow[] {
  const cells: { label: string; value: string | null }[] = [
    { label: "계획유형", value: text(plan.plan_type) },
    { label: "기준연도", value: yearText(plan.base_year) },
    { label: LINKED_RISK_AREA_LABEL, value: countText(plan.linked_risk_area_count) },
  ];
  return cells.filter((c): c is PlanRow => c.value !== null);
}

/** 다른 판 링크 — 누르면 그 판의 206002 로 바꾼다(ECA 행 320). ID 를 모르는 판은 뺀다. */
export function otherVersions(plan: PlanDetail): { id: string; label: string }[] {
  const out: { id: string; label: string }[] = [];
  for (const v of plan.other_versions ?? []) {
    if (typeof v === "string") {
      const id = text(v);
      if (id) out.push({ id, label: id });
      continue;
    }
    if (typeof v !== "object" || v === null) continue;
    const id = text(v.plan_id) ?? text(v.id);
    if (!id) continue;
    out.push({ id, label: text(v.version) ?? text(v.name) ?? id });
  }
  return out;
}

/**
 * 기본정보 줄(ECA 행 317).
 * 계획유형 · 계획명·문서명 · 대상지역은 늘 세우고(값이 없으면 「—」), 수립기관 · 수립기간 · 기준연도 · 판 ·
 * 연결 위험지구 수는 값이 없으면 줄째 숨긴다. 다른 판은 링크라 otherVersions 가 따로 준다.
 */
export function planBasicRows(plan: PlanDetail): PlanRow[] {
  const always = (label: string, value: string | null): PlanRow => ({ label, value: value ?? "—" });
  const optional: { label: string; value: string | null }[] = [
    { label: "수립기관", value: text(plan.agency) },
    { label: "수립기간", value: periodText(plan.plan_period) },
    { label: "기준연도", value: text(plan.base_year) ? `${yearText(plan.base_year)} (계획 수립 기준)` : null },
    { label: "판", value: text(plan.version) },
  ];
  const tail: { label: string; value: string | null }[] = [{ label: LINKED_RISK_AREA_LABEL, value: countText(plan.linked_risk_area_count) }];
  return [
    always("계획유형", text(plan.plan_type)),
    always("계획명·문서명", text(plan.name)),
    always("대상지역", text(plan.target_area)),
    ...optional.filter((r): r is PlanRow => r.value !== null),
    ...tail.filter((r): r is PlanRow => r.value !== null),
  ];
}

/** 상세내용 — 위험원인 · 저감대책 + 고유 항목 구역. */
export interface PlanDetailContent {
  rows: PlanRow[];
  sections: { title: string; rows: PlanRow[] }[];
}

/**
 * 상세내용(ECA 행 312 · 317).
 * 고유 항목은 T3Q 구역마다 소제목 아래 줄로 둔다. 값 없는 줄은 숨기고, 줄이 하나도 남지 않은 구역은 구역째 숨긴다.
 * 남는 것이 전혀 없으면 null — 화면이 「이 계획의 상세내용이 제공되지 않습니다.」를 적는다.
 */
export function planDetailContent(plan: PlanDetail): PlanDetailContent | null {
  const rows = [
    { label: "위험원인", value: proseText(plan.content?.risk_causes) },
    { label: "저감대책", value: proseText(plan.content?.mitigation_measures) },
  ].filter((r): r is PlanRow => r.value !== null);

  const sections: PlanDetailContent["sections"] = [];
  for (const s of plan.type_specific_items ?? []) {
    const title = text(s?.section);
    if (!title) continue;
    const items = (s.items ?? [])
      .map((it) => ({ label: text(it?.label), value: text(it?.value) }))
      .filter((r): r is PlanRow => r.label !== null && r.value !== null);
    if (items.length > 0) sections.push({ title, rows: items });
  }

  return rows.length === 0 && sections.length === 0 ? null : { rows, sections };
}

/** 관련 객체 한 줄. */
export interface PlanRelated {
  id: string;
  entityType: string | null;
  /** 배지 글 — 모르는 갈래면 null(상류 코드를 화면에 비치지 않는다). */
  typeLabel: string | null;
  name: string;
  /** T3Q 가 도형이 있다고 밝혔는가. 아니면 [지도에서 보기]를 숨긴다(ECA 행 322). */
  hasGeometry: boolean;
  /** 이름 뒤에 적는 시군구·관계 이름(T3Q v1.1) — 받은 것만. */
  detail?: string;
  /** 답의 refs 에 없는 객체도 지도에서 볼 수 있게 하는 T3Q 도형 열쇠(v1.1). */
  map?: { key: string; value: string };
}

/** 관련 객체 배지 글. 모르는 갈래는 내보이지 않는다. */
const RELATED_TYPE_LABELS: Record<string, string> = {
  RIVER: "하천",
  RISK_AREA: "위험·취약지역",
  REGION: "위험·취약지역",
  RISK_FACTOR: "잠재 위험요소·취약시설",
  RISK_FACTOR_FACILITY: "잠재 위험요소·취약시설",
  // 재해위험저수지·지하차도 — T3Q-18 은 둘을 FACILITY 로 준다.
  FACILITY: "잠재 위험요소·취약시설",
  FLOOD_TRACE: "침수흔적",
  EVENT: "재난사건",
  PLAN: "계획지식",
  DOCUMENT: "문서",
};

/**
 * 관련 객체(ECA 행 321~323) — T3Q-18 이 이 계획과 직접 이은 객체만, 관계가 온 차례대로.
 * 하천→상위 하천처럼 계획을 거치지 않은 관계는 이 계획의 관련 객체가 아니다. 이름이 없는 객체는 뺀다.
 */
export function planRelated(kg: KgResult | null | undefined, planId: string): PlanRelated[] {
  const nodes = new Map<string, KgNode>();
  for (const n of kg?.nodes ?? []) {
    const id = text(n?.id);
    if (id && !nodes.has(id)) nodes.set(id, n);
  }

  const out: PlanRelated[] = [];
  const seen = new Set<string>([planId]);
  for (const e of kg?.edges ?? []) {
    const source = text(e?.source_id);
    const target = text(e?.target_id);
    const other = source === planId ? target : target === planId ? source : null;
    if (!other || seen.has(other)) continue;
    const node = nodes.get(other);
    const name = text(node?.name);
    if (!node || !name) continue;
    seen.add(other);
    const entityType = text(node.entity_type);
    const detail = [text(node.region?.sigungu_name), text(e?.relation_type_label)].filter(Boolean).join(" · ");
    const key = text(node.map?.key);
    const value = text(node.map?.value);
    out.push({
      id: other,
      entityType,
      // 지구 종류 이름은 T3Q 것을 그대로, 없으면 유형 이름표.
      typeLabel: text(node.kind_label) ?? (entityType ? (RELATED_TYPE_LABELS[entityType] ?? null) : null),
      name,
      hasGeometry: node.has_geometry === true,
      ...(detail ? { detail } : {}),
      ...(key && value ? { map: { key, value } } : {}),
    });
  }
  return out;
}

/** 처음 shown 건과 남은 수 — 「{N}건 더보기」 한 번에 PLAN_PAGE 건씩 더 편다. */
export function pageOf<T>(list: T[], shown: number): { visible: T[]; rest: number } {
  const visible = list.slice(0, Math.max(0, shown));
  return { visible, rest: list.length - visible.length };
}

/** 관련 인용 — 문단이 글자이거나 {text} 꼴일 때만. */
function quoteText(paragraphs: unknown[] | null | undefined): string | null {
  const lines = (paragraphs ?? [])
    .map((p) => (typeof p === "object" && p !== null ? text((p as Record<string, unknown>).text) : text(p)))
    .filter((v): v is string => v !== null);
  return lines.length > 0 ? lines.join("\n") : null;
}

/** 근거 한 건의 줄 — 문서명 · 페이지 · 절·항목 · 관련 인용. 없는 줄은 숨긴다(ECA 행 324). */
export function planEvidenceRows(item: PlanEvidenceItem): PlanRow[] {
  return [
    { label: "문서명", value: text(item.title) },
    { label: "페이지", value: text(item.page) },
    { label: "절·항목", value: text(item.section_path) ?? text(item.section_title) },
    { label: "관련 인용", value: quoteText(item.paragraphs) },
  ].filter((r): r is PlanRow => r.value !== null);
}

/**
 * 대화창 「계획지식」 목록 한 줄의 작은 글 — 「{계획유형} · {대상지역} · {기준연도}년」(13번).
 * 기준연도가 없으면(위험지구 정비계획 등) 그 자리에 「-」. 대상지역은 T3Q 값 그대로(「동천(2220440)」).
 */
export function planListMeta(plan: PlanListItem): string {
  return [text(plan.plan_type) ?? EMPTY_MARK, text(plan.target_area) ?? EMPTY_MARK, yearText(plan.base_year) ?? EMPTY_MARK].join(" · ");
}

/**
 * 대화창 「계획지식」 목록 한 줄 — 이름은 T3Q-06 name(상세 패널 머리와 같음 · 답 refs 의 용역명과 다를 수 있다).
 * T3Q-06 이 그 계획을 아직 안 줬거나(받는 중 · 실패) 목록에 없으면 답(refs)의 이름만 두고 작은 글은 비운다.
 */
export function planListRow(fallbackName: string, plan: PlanListItem | undefined): { name: string; meta: string[] } {
  if (!plan) return { name: fallbackName, meta: [] };
  const period = typeof plan.plan_period === "string" ? plan.plan_period.trim() : "";
  // 계획 ID · 수립기간 · 요약(FUN-UFR-604002) — 값이 온 것만 잇는다.
  const meta = [planListMeta(plan), text(plan.plan_id), period ? `수립기간 ${period}` : null, text(plan.summary)].filter((v): v is string => Boolean(v));
  return { name: text(plan.name) ?? fallbackName, meta };
}

/** T3Q-06 계획 목록 결과 → 계획 ID 별 한 건(먼저 온 것). */
export function planListById(items: PlanListItem[] | null | undefined): Map<string, PlanListItem> {
  const byId = new Map<string, PlanListItem>();
  for (const item of items ?? []) {
    const id = item?.plan_id?.trim();
    if (id && !byId.has(id)) byId.set(id, item);
  }
  return byId;
}

/** result_groups 의 계획지식 군 코드(T3Q-01 · 개발반영요청 13번). */
export const PLAN_GROUP_KEY = "PLAN";

/**
 * 계획·하천 상세가 받는 값의 상태 — 개발서버 panel/hooks/usePlan 의 PlanLoad.
 * 「상류에 없다」(none — NO_RESULT · DATA_NOT_AVAILABLE · FAILED · 결과 없음)와 「못 불렀다」(failed)를 가른다.
 * 담당자에게 다음에 할 일이 다르다.
 */
export type DetailLoad<T> = { kind: "loading" } | { kind: "ok"; value: T } | { kind: "none" } | { kind: "failed" };

/** 값이 없다고 밝힌 상태. 그 밖(SUCCESS · PARTIAL_SUCCESS)은 받은 것을 그린다. */
const EMPTY_STATUS = new Set(["NO_RESULT", "DATA_NOT_AVAILABLE", "FAILED"]);

/**
 * 공용 조회(useT3qData) 상태 → DetailLoad. 우리 프록시는 T3Q 의 404 NO_RESULT 봉투도 그대로 넘기므로 봉투 status 로 「없음」을 가리고,
 * 봉투를 받지 못한 것(프록시 502 · 연결 끊김)은 「못 불렀다」다.
 */
export function detailLoadOf<T>(q: { state: "loading" | "ok" | "error"; data: { status?: string | null; result?: unknown } | null }): DetailLoad<T> {
  if (q.state === "loading") return { kind: "loading" };
  if (q.state === "error" || !q.data) return { kind: "failed" };
  const result = q.data.result;
  if (result === undefined || result === null || EMPTY_STATUS.has(q.data.status ?? "")) return { kind: "none" };
  return { kind: "ok", value: result as T };
}

/** 계획 · 하천 상세의 T3Q-18 객체관계 요청 — 이 객체에서 나가는 관계(개발서버 panelApi.relations).
 * 이웃은 군별로 나눠 온다(v1.1, 기본 50) — 화면이 5건씩 펼치므로 상한(500)까지 한 번에 받는다(283eafc). */
export const relationsBody = (objectId: string) => ({ source_ids: [objectId], size: 500 });
/** 계획 상세의 T3Q-19 근거 요청 — 객체 ID 로(개발서버 panelApi.evidence). */
export const objectEvidenceBody = (objectId: string) => ({ object_id: objectId });
/** 대화창 「계획지식」 목록의 T3Q-06 요청 — 계획 ID 들, 한 쪽 최대 100(개발서버 panelApi.plans). */
export const planListBody = (planIds: string[]) => ({ plan_ids: planIds, page: { page: 1, size: Math.min(Math.max(planIds.length, 1), 100) } });
