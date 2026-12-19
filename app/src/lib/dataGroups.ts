/**
 * 「데이터군 탭」의 재료 — T3Q result.result_groups[] 를 그대로 옮긴다(개발서버 features/search/lib/dataGroups.ts · conditionMatch.ts · similarCase.ts 이식, 2026-11-24).
 * 화면설계서 SCR-UNE-203001 9번 · FUN-UFR-303008 · FUN-UFR-302003 · FUN-UFR-401001 · T3Q 설명서 v0.4.8~.
 * 구분·이름·개수는 T3Q 가 준 값 그대로이고, object_ids 를 refs[].entity_id · doc_refs[].document_id 로 찾기만 한다.
 * 찾지 못한 ID 는 이름을 지어 내지 않고 목록에서 뺀다. 순서는 T3Q 가 준 object_ids 순서 그대로(유사사례는 T3Q 유사도 순위).
 */

/** 데이터군이 다루는 대상 — T3Q refs[] 한 줄(쓰는 칸만) */
export interface GroupRef {
  ref: string;
  entity_type?: string | null;
  entity_id?: string | null;
  display_name?: string | null;
  region?: { admin_code?: string | null; name?: string | null } | null;
  disaster_types?: string[] | null;
  similarity?: { score?: number | null } | null;
}

export interface GroupItem {
  /** 객체 ID(HZ-1585 · T10107-… · DOC-…) */
  key: string;
  name: string;
  /** 객체면 그 ref — 누르면 상세·지도로 */
  ref?: GroupRef;
  /** 문서면 그 주소(http(s) 또는 T3Q 쪽 본문 경로) */
  docUrl?: string;
  /** 문서면 그 근거 번호(doc_refs[].doc) — 누르면 우측 「근거 문서」 */
  doc?: string;
  /** 이름 아래 작은 글 — 지금은 유사도뿐 */
  meta: string[];
  /** 조건과 맞지 않아 구분 표시할 문구(「다른 지역 · 경기도」) */
  marks: string[];
}

export interface DataGroup {
  /** T3Q 구분 코드(SIMILAR_EVENT · RISK_AREA …) */
  key: string;
  /** 탭 이름 — T3Q 가 준 그대로 */
  label: string;
  /** T3Q 가 센 개수 */
  count: number;
  unit: string;
  items: GroupItem[];
}

/** 사건·문서 군(T3Q SIMILAR_EVENT · DOCUMENT) — 장소가 아니라 단위를 T3Q 값(건) 그대로 적는다 */
const COUNTED_AS_CASES = new Set(["SIMILAR_EVENT", "DOCUMENT"]);
/** 머리글·「N곳 더보기」에 적는 개수 단위 — 한눈 요약(lib/t3qSummary groupUnit)과 같은 규칙(감리 FC-011). 대상은 「곳」, 데이터의 unit 은 받은 그대로 둔다 */
export function groupDisplayUnit(g: Pick<DataGroup, "key" | "unit">): string {
  return COUNTED_AS_CASES.has(g.key) ? g.unit : "곳";
}

/** 탭은 최대 4개(설계 9번 ②) */
export const MAX_GROUP_TABS = 4;
/** 처음 보이는 건수와 「N건 더보기」 한 번에 펼치는 건수(설계 12번 ⑥) */
export const GROUP_PAGE = 5;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const safeUrl = (u: unknown): string | undefined =>
  typeof u === "string" && (/^https?:\/\//i.test(u) || /^\/v1\/agent\/query\/[^/\s]+\/doc-refs\/[^/\s]+$/.test(u)) ? u : undefined;

/** 유사도 점수 — 받은 값 그대로(반올림하지 않는다 — 83.8 은 「유사도 83.8」) */
function similarityMeta(ref: GroupRef): string[] {
  const score = ref.similarity?.score;
  return typeof score === "number" && Number.isFinite(score) ? [`유사도 ${score}`] : [];
}

interface DocLike {
  doc?: unknown;
  document_id?: unknown;
  title?: unknown;
  page?: unknown;
  url?: unknown;
}

/** result_groups → 탭 목록. 칸이 비었거나 꼴이 다르면 빈 배열(부르는 쪽이 종전 「답변 대상」 상자로) */
export function buildDataGroups(resultGroups: unknown, refs: unknown, docRefs: unknown, markOf?: (ref: GroupRef) => string[]): DataGroup[] {
  if (!Array.isArray(resultGroups)) return [];
  const byId = new Map<string, GroupRef>();
  for (const r of Array.isArray(refs) ? (refs as GroupRef[]) : []) {
    const id = typeof r?.entity_id === "string" ? r.entity_id.trim() : "";
    if (id && !byId.has(id)) byId.set(id, r);
  }
  const docById = new Map<string, DocLike>();
  for (const d of Array.isArray(docRefs) ? (docRefs as DocLike[]) : []) {
    const id = typeof d?.document_id === "string" ? d.document_id.trim() : "";
    if (id && !docById.has(id)) docById.set(id, d);
  }
  const out: DataGroup[] = [];
  for (const g of resultGroups) {
    if (!isObject(g)) continue;
    const key = typeof g.group === "string" ? g.group.trim() : "";
    if (!key) continue;
    const ids = Array.isArray(g.object_ids) ? g.object_ids.filter((o): o is string => typeof o === "string" && o !== "") : [];
    const items: GroupItem[] = [];
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) continue;
      seen.add(id);
      const ref = byId.get(id);
      if (ref) {
        const name = typeof ref.display_name === "string" ? ref.display_name.trim() : "";
        if (name) items.push({ key: id, name, ref, meta: similarityMeta(ref), marks: markOf?.(ref) ?? [] });
        continue;
      }
      const doc = docById.get(id);
      const title = typeof doc?.title === "string" ? doc.title.trim() : "";
      if (doc && title) {
        const hasPage = /p\.?\s*\d+\s*$/i.test(title) || doc.page === undefined || doc.page === null || doc.page === "";
        items.push({ key: id, name: hasPage ? title : `${title} p.${String(doc.page)}`, docUrl: safeUrl(doc.url), doc: typeof doc.doc === "string" ? doc.doc : undefined, meta: [], marks: [] });
      }
    }
    if (items.length === 0) continue;
    const label = typeof g.label === "string" && g.label.trim() ? g.label.trim() : key;
    const count = typeof g.count === "number" && Number.isFinite(g.count) && g.count >= 0 ? g.count : ids.length;
    const unit = typeof g.unit === "string" && g.unit.trim() ? g.unit.trim() : "건";
    out.push({ key, label, count, unit, items });
  }
  return out;
}

/**
 * 문서만 든 데이터군(T3Q DOCUMENT 군 — 「근거 문서」)을 뺀다 — 답 아래 근거 표가 같은 문서를 이미 보여 준다(개발서버 0be612a, 디자이너 결정 11-23).
 * 객체가 하나라도 든 군은 그대로, 남은 군의 차례도 그대로.
 */
export function withoutDocumentGroups(groups: DataGroup[]): DataGroup[] {
  return groups.filter((g) => g.items.some((it) => it.ref !== undefined));
}

/**
 * 탭으로 그릴 군 — 「근거 문서」 군을 먼저 빼고(hideDocuments) 4개로 자른다.
 * 먼저 자르면 뺀 자리만큼 뒤의 하천·계획 군이 말없이 사라진다
 */
export function tabGroups(groups: DataGroup[], hideDocuments: boolean): DataGroup[] {
  return (hideDocuments ? withoutDocumentGroups(groups) : groups).slice(0, MAX_GROUP_TABS);
}

// ── 지역·재난유형 불일치 구분 표시(FUN-UFR-302003) — 둘 다 알 때만 견준다 ──
export interface EffectiveCondition {
  /** 법정동 코드 10자리. 전국이면 null */
  regionCode: string | null;
  /** 재난유형. 전체면 빈 배열 */
  types: string[];
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((t): t is string => typeof t === "string" && t.trim() !== "").map((t) => t.trim()) : []);
const codeOf = (v: unknown): string | null => (typeof v === "string" && /^\d{10}$/.test(v) ? v : null);

/** 비교할 조건 — T3Q 가 질문에서 읽은 조건(interpreted_conditions)이 앞서고, 없으면 보낸 조건 */
export function effectiveCondition(interpreted: unknown, sent: Record<string, unknown> | null | undefined): EffectiveCondition {
  const i = isObject(interpreted) ? interpreted : {};
  const iRegion = isObject(i.region) ? codeOf(i.region.admin_code) : null;
  const sRegion = sent && isObject(sent.region) ? codeOf(sent.region.admin_code) : null;
  const iTypes = strings(i.disaster_types);
  return { regionCode: iRegion ?? sRegion, types: iTypes.length > 0 ? iTypes : strings(sent?.disaster_types) };
}

/** 코드가 가리키는 단위의 앞자리 길이 — 시도 2 · 시군구 5 · 읍면동 10 */
function prefixLength(code: string): number {
  if (code.slice(2) === "00000000") return 2;
  if (code.slice(5) === "00000") return 5;
  return 10;
}

/** 객체 지역이 조건 지역 밖이면 객체의 법정동 코드. 모르거나(null) 객체가 조건보다 넓은 단위면 판단하지 않는다(null) */
function regionOutside(ref: GroupRef, cond: EffectiveCondition): string | null {
  if (!cond.regionCode) return null;
  const refCode = codeOf(ref.region?.admin_code);
  if (!refCode) return null;
  const condLen = prefixLength(cond.regionCode);
  if (prefixLength(refCode) < condLen) return null;
  if (refCode.startsWith(cond.regionCode.slice(0, condLen))) return null;
  return refCode;
}

function regionMark(ref: GroupRef, cond: EffectiveCondition): string | null {
  if (!regionOutside(ref, cond)) return null;
  return (typeof ref.region?.name === "string" && ref.region.name.trim()) || null;
}

/** 유사사례(EVENT)의 재난유형이 조건과 하나도 겹치지 않으면 그 객체의 재난유형. 모르거나 조건이 전체면 null */
function typeOutside(ref: GroupRef, cond: EffectiveCondition): string[] | null {
  if (ref.entity_type !== "EVENT" || cond.types.length === 0) return null;
  const own = strings(ref.disaster_types);
  if (own.length === 0) return null;
  return own.some((t) => cond.types.includes(t)) ? null : own;
}

function typeMark(ref: GroupRef, cond: EffectiveCondition): string | null {
  return typeOutside(ref, cond)?.join("·") ?? null;
}

/** 구분 표시 문구 — 없으면 빈 배열(문구는 개발서버 그대로 — 디자이너 확정 전 임시) */
export function mismatchMarks(ref: GroupRef, cond: EffectiveCondition | null | undefined): string[] {
  if (!cond) return [];
  const marks: string[] = [];
  const region = regionMark(ref, cond);
  if (region) marks.push(`다른 지역 · ${region}`);
  const type = typeMark(ref, cond);
  if (type) marks.push(`다른 유형 · ${type}`);
  return marks;
}

/**
 * 서버 연계로그에 적을 어긋남(개발서버 ResponseConsistency.Check — a11d572, FUN-UFR-302003). 화면 구분 표시(mismatchMarks)와 같은 규칙을 쓴다.
 * 객체 ID·객체 종류·조건 값(지역이면 법정동 코드, 재난유형이면 쉼표로 이은 유형)·객체 값만 — 답 글·객체 이름 같은 원문은 담지 않는다.
 * sent = 보낸 query_context, raw = T3Q 응답 봉투(또는 result). 같은 객체·같은 종류는 한 번만
 */
export interface ResponseIssue {
  code: "REGION_MISMATCH" | "DISASTER_TYPE_MISMATCH";
  objectId: string;
  objectType: string | null;
  expected: string | null;
  actual: string | null;
}

export function responseIssues(sent: Record<string, unknown> | null | undefined, raw: unknown): ResponseIssue[] {
  if (!isObject(raw)) return [];
  const result = isObject(raw.result) ? raw.result : raw;
  if (!Array.isArray(result.refs)) return [];
  const used = isObject(result.context_used) ? result.context_used : {};
  const cond = effectiveCondition(used.interpreted_conditions, sent ?? null);
  const out: ResponseIssue[] = [];
  const seen = new Set<string>();
  for (const r of result.refs) {
    if (!isObject(r)) continue;
    const id = typeof r.entity_id === "string" && r.entity_id.trim() ? r.entity_id : null;
    if (!id) continue;
    const ref = r as unknown as GroupRef;
    const type = typeof r.entity_type === "string" && r.entity_type.trim() ? r.entity_type : null;
    const region = regionOutside(ref, cond);
    if (region && !seen.has(`R|${id}`)) {
      seen.add(`R|${id}`);
      out.push({ code: "REGION_MISMATCH", objectId: id, objectType: type, expected: cond.regionCode, actual: region });
    }
    const own = typeOutside(ref, cond);
    if (own && !seen.has(`T|${id}`)) {
      seen.add(`T|${id}`);
      out.push({ code: "DISASTER_TYPE_MISMATCH", objectId: id, objectType: type, expected: cond.types.join(","), actual: own.join(",") });
    }
  }
  return out;
}

// ── 유사사례 한눈 요약 판단(FUN-UFR-401001) ──
export interface SimilarJudgement {
  /** T3Q 가 유사사례 순위를 매긴 답인가 */
  similar: boolean;
  /** T3Q 가 질문에서 읽은 재난유형 */
  disasterTypes: string[];
  /** T3Q 가 순위를 매길 때 기준으로 삼은 사건. 질의 조건으로 매겼으면 없다 */
  baseEventId?: string;
}

/** context_used 로 판단 — 아예 없는 옛 답은 null(부르는 쪽이 질문 낱말 판단으로) */
export function judgeSimilar(contextUsed: unknown): SimilarJudgement | null {
  if (!isObject(contextUsed)) return null;
  const ic = contextUsed.interpreted_conditions;
  const disasterTypes = isObject(ic) ? strings(ic.disaster_types) : [];
  const r = contextUsed.similarity_ranking;
  const base = isObject(r) ? r.base_event_master_id : null;
  return { similar: typeof r === "object" && r !== null, disasterTypes, ...(typeof base === "string" && base !== "" ? { baseEventId: base } : {}) };
}

/**
 * 사건 상세 「유사도 근거」(T3Q-11)가 견줄 대상(FUN-UFR-404001, 개발서버 ef4ab4c) — T3Q-11 요청 본문 그대로.
 * 기준 사건으로 순위를 매긴 답이면 그 사건, 아니면 그 답의 질의 조건. 둘 다 없으면 견줄 수 없다(null)
 */
export type SimilarityBasis = { reference_event_id: string } | { query_context: Record<string, unknown> };
export function similarityBasis(contextUsed: unknown, queryContext: Record<string, unknown> | null | undefined): SimilarityBasis | null {
  const base = judgeSimilar(contextUsed)?.baseEventId;
  if (base) return { reference_event_id: base };
  return queryContext ? { query_context: queryContext } : null;
}
