/**
 * T3Q 한눈 요약(result.summary) → 화면이 그리는 요약(AnswerSummary) — 개발서버 features/search/summary/t3qSummary.ts · openRow.ts
 * (69175bf, FUN-UFR-303010) 이식.
 *
 * 값은 T3Q 가 준 그대로다 — 다시 조회하거나 답 표를 읽어 만들지 않고, 개수를 다시 세지 않으며, 없는 값은 「—」.
 * 운영 실측(2026-12-09): 받은 답 259건 모두 result.summary(summary_version 「SUM-0.1」)가 있다.
 * summary 가 없는 옛 답만 refs 로 다시 조회해 만든다(lib/summary loadSummary).
 */
import type { RefLike } from "./mapRef";
import type { AnswerSummary, SummaryGroup, SummaryRow, Tone } from "./summary";

export interface T3qSummaryItem {
  object_id?: string | null;
  name?: string | null;
  admin_code?: string | null;
  admin_name?: string | null;
  category?: string | null;
  grade?: string | null;
  key_attributes?: { key?: string | null; label?: string | null; value?: string | number | boolean | null; unit?: string | null }[] | null;
  similarity?: { rank?: number | null; score?: number | null } | null;
}

export interface T3qSummaryGroup {
  group?: string | null;
  label?: string | null;
  count?: number | null;
  unit?: string | null;
  by_category?: { category?: string | null; count?: number | null }[] | null;
  by_grade?: { grade?: string | null; count?: number | null }[] | null;
  items?: T3qSummaryItem[] | null;
  items_truncated?: boolean | null;
}

export interface T3qSummary {
  summary_version?: string | null;
  conditions?: {
    region?: { name?: string | null } | null;
    disaster_types?: (string | null)[] | null;
    period?: { from?: string | null; to?: string | null } | null;
    reference_time?: string | null;
  } | null;
  groups?: T3qSummaryGroup[] | null;
}

/** 답 result 에서 summary — 객체가 아니면 없는 것으로 본다(옛 답) */
export function t3qSummaryOf(result: unknown): T3qSummary | null {
  const s = (result as { summary?: unknown } | null | undefined)?.summary;
  return s && typeof s === "object" && !Array.isArray(s) ? (s as T3qSummary) : null;
}

const TONES: Record<string, Tone> = {
  SIMILAR_EVENT: "blue",
  RISK_AREA: "red",
  RISK_FACTOR_FACILITY: "yellow",
  FLOOD_TRACE: "sky",
  PLAN: "purple",
  DOCUMENT: "gray",
};

/**
 * 「표로 보기」 열은 이름표가 아니라 key 로 세운다 — key 가 같으면 이름표가 달라도 한 칸(FUN-UFR-303010).
 * 아래 key 는 분류마다 이름표가 달라(예: 붕괴위험지역 「위험도 점수」 · 급경사지 「재해위험도 점수」) 열 이름을 정해 둔다.
 * 카드의 칸 이름은 T3Q 이름표 그대로다.
 */
const COLUMN_NAMES: Record<string, string> = {
  score: "위험도 점수",
  type: "종류",
  released_on: "해제일",
}

/**
 * 화면에 내지 않는 내부 코드 칸 — 침수지도 「지도 구분 코드」(RIVER_FLOOD_NATIONAL 등) · 「시군구 코드」(47230 등).
 * 같은 뜻의 이름 칸(지도 구분 · 행정구역)이 따로 온다. 값은 byKey 에 그대로 남아 지도 색 등에 쓴다(Missions PR #153 디자인 검수 12-15).
 */
const HIDDEN_KEYS = new Set(["map_type", "sigungu_code"]);

/**
 * 표의 「등급」 열과 같은 값이면 칸을 두지 않는 등급 key — 지하차도 「침수 위험 등급」(disaster_grade) ·
 * 침수지도 「침수심 등급」(depth_grade)이 「등급」과 같다(PR #148 · #153 디자인 검수, Figma 203001 표로 보기 4510:6057).
 */
const GRADE_KEYS = new Set(["grade", "disaster_grade", "depth_grade"]);

/** 「분류」 열과 같은 값이면 칸을 두지 않는 key — 침수지도 「지도 구분」(map_type_label)이 분류와 같다(Figma 203001 4510:6057). */
const CATEGORY_KEYS = new Set(["map_type_label"]);

export const SIMILAR_GROUP_KEY = "SIMILAR_EVENT";
const SLOPE_CATEGORY = "급경사지";

/**
 * 화면에 적는 개수의 단위. 대상(위험·취약지역·급경사지·침수흔적 등)은 「곳」으로 통일한다(감리 FC-011, 사용자 지시 2026-12-18).
 * 유사재난 사례는 장소가 아니라 사건이라 T3Q 가 준 단위(건)를 그대로 쓴다. 데이터의 unit 은 T3Q 값 그대로 두고, 적을 때만 고른다.
 */
export function groupUnit(g: { key: string; unit?: string }): string {
  return g.key === SIMILAR_GROUP_KEY ? (g.unit ?? "건") : "곳";
}
const FLOOD_MAP_GROUP_KEY = "FLOOD_MAP";

/** 지도 「요약 보기」 카드의 분류별 줄(FUN-UFR-702006) — 분류가 둘 이상일 때만, 앞 3개 + 「외 N」. 값은 T3Q by_category 그대로. */
export function categoryLine(list: [string, number][] | undefined, unit: string): string | null {
  if (!list || list.length < 2) return null;
  const head = list.slice(0, 3).map(([name, n]) => `${name} ${n}${unit}`).join(" / ");
  return list.length > 3 ? `분류별 · ${head} / 외 ${list.length - 3}` : `분류별 · ${head}`;
}

function text(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const s = String(value).trim();
  return s === "" ? null : s;
}

/** 단위가 있는 수만 천 단위로 끊는다 — 연도(2,020)를 끊지 않는다. 원은 억·만으로 */
export function attributeText(value: unknown, unit?: string | null): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "예" : "아니오";
  const u = text(unit);
  if (typeof value !== "number") return u ? `${String(value)} ${u}` : String(value);
  if (!u) return String(value);
  if (u === "원") {
    if (value >= 1e8) return `${(value / 1e8).toLocaleString("ko-KR", { maximumFractionDigits: 1 })}억 원`;
    if (value >= 1e4) return `${Math.round(value / 1e4).toLocaleString("ko-KR")}만 원`;
  }
  return `${value.toLocaleString("ko-KR", { maximumFractionDigits: 3 })}${u}`;
}

const day = (v: unknown) => text(v)?.slice(0, 10).replaceAll("-", ".") ?? null;

/** 조건 줄 — 기준지역 · 재난유형 · 기간 · 기준시각. 있는 것만 */
export function conditionParts(c: T3qSummary["conditions"]): string[] {
  const types = (c?.disaster_types ?? []).map(text).filter(Boolean).join("·");
  const from = day(c?.period?.from);
  const to = day(c?.period?.to);
  const at = text(c?.reference_time);
  return [
    text(c?.region?.name),
    types || null,
    from || to ? `${from ?? ""}~${to ?? ""}` : null,
    at ? `${at.replace("T", " ").slice(0, 16).replaceAll("-", ".")} 기준` : null,
  ].filter((v): v is string => v !== null);
}

function counts<T>(list: T[] | null | undefined, name: (v: T) => unknown, count: (v: T) => unknown): [string, number][] {
  const out: [string, number][] = [];
  for (const v of list ?? []) {
    const n = text(name(v));
    const c = count(v);
    if (n && typeof c === "number") out.push([n, c]);
  }
  return out;
}

/**
 * summary 가 아예 없는 답(옛 답)은 부르는 쪽이 종전 방식으로 그린다. summary 가 있는데 담긴 대상이 없으면 null —
 * 한눈 요약을 만들지 않는다
 */
export function fromT3qSummary(summary: T3qSummary, refs: RefLike[] | null | undefined): AnswerSummary | null {
  const byId = new Map<string, RefLike>();
  for (const r of refs ?? []) {
    const id = r.entity_id?.trim();
    if (id && !byId.has(id)) byId.set(id, r);
  }

  const groups: SummaryGroup[] = [];
  for (const g of summary.groups ?? []) {
    const key = text(g.group);
    if (!key) continue;
    const items = g.items ?? [];
    const labels: string[] = [];
    const rows: SummaryRow[] = [];
    let hidden = 0;
    items.forEach((it, i) => {
      const id = text(it.object_id);
      const name = text(it.name);
      // 열쇠도 이름도 없는 빈 항목(침수흔적에서 실측)은 줄을 세우지 않고 수만 알린다
      if (!id && !name) {
        hidden += 1;
        return;
      }
      const keys = new Set((it.key_attributes ?? []).map((a) => text(a.key)));
      // 금액은 원 칸과 천원 칸(*_krw_thousand)이 함께 온다 — 같은 값이라 원 칸만 쓴다.
      const given = (it.key_attributes ?? []).filter((a) => {
        const k = text(a.key);
        return !(k?.endsWith("_krw_thousand") && keys.has(k.slice(0, -"_krw_thousand".length)));
      });
      // 등급 칸은 표의 「등급」 열이 이미 보여 준다.
      const grade = text(it.grade) ?? text(given.find((a) => a.key === "grade")?.value);
      const itemCategory = text(it.category);
      const attrKeys: Record<string, string> = {};
      const attrUnits: Record<string, string> = {};
      const cells = given.flatMap((a) => {
        const label = text(a.label);
        const k = text(a.key);
        if (!label || (k && HIDDEN_KEYS.has(k))) return [];
        if (k && GRADE_KEYS.has(k) && text(a.value) === grade) return [];
        if (k && CATEGORY_KEYS.has(k) && text(a.value) === itemCategory) return [];
        const column = (k && COLUMN_NAMES[k]) || label;
        if (k) attrKeys[k] = column;
        const unit = text(a.unit);
        if (unit) attrUnits[column] = unit;
        return [{ label, column, value: attributeText(a.value, a.unit) }];
      });
      const attrs = cells.map(({ label, value }) => ({ label, value }));
      for (const c of cells) if (!labels.includes(c.column)) labels.push(c.column);
      const category = text(it.category);
      const area = text(it.admin_name);
      const rank = it.similarity?.rank;
      const score = it.similarity?.score;
      rows.push({
        id: id ?? `${key}-${i}`,
        name: name ?? id!,
        ref: id ? byId.get(id) : undefined,
        adminCode: text(it.admin_code),
        grade,
        attrs,
        attrKeys,
        attrUnits,
        byKey: Object.fromEntries((it.key_attributes ?? []).flatMap((a) => (text(a.key) ? [[text(a.key)!, a.value ?? null]] : []))),
        raw: Object.fromEntries((it.key_attributes ?? []).flatMap((a) => (text(a.label) ? [[text(a.label)!, a.value ?? null]] : []))),
        category,
        area,
        rank: typeof rank === "number" ? rank : null,
        score: typeof score === "number" ? score : null,
        f: {
          category,
          area,
          ...(typeof rank === "number" ? { rank } : {}),
          ...(typeof score === "number" ? { score } : {}),
          ...Object.fromEntries(cells.map((c) => [`attr:${c.column}`, c.value])),
        },
      });
    });
    const count = typeof g.count === "number" ? g.count : items.length;
    if (count === 0 && rows.length === 0) continue;
    const label = text(g.label) ?? key;
    const cols = [{ key: "category", label: "분류" }];
    if (rows.some((r) => r.area)) cols.push({ key: "area", label: "행정구역" });
    if (rows.some((r) => r.score != null)) cols.push({ key: "rank", label: "유사도 순위" }, { key: "score", label: "유사도" });
    cols.push(...labels.map((l) => ({ key: `attr:${l}`, label: l })));
    groups.push({
      key,
      name: label,
      short: label,
      tone: TONES[key] ?? "teal",
      block: "cards",
      count,
      unit: text(g.unit) ?? "건",
      byCategory: counts(g.by_category, (v) => v.category, (v) => v.count),
      byGrade: counts(g.by_grade, (v) => v.grade, (v) => v.count),
      truncated: g.items_truncated === true,
      hidden,
      cols,
      rows,
      order: groups.length,
    });
  }
  if (groups.length === 0) return null;
  attachUnlisted(groups, refs);
  // 침수지도는 지도 구역 수라 대상 총수에 더하지 않는다(침수지도만 온 답은 그 수를 그대로)
  const counted = groups.filter((g) => g.key !== FLOOD_MAP_GROUP_KEY);
  return {
    total: (counted.length > 0 ? counted : groups).reduce((s, g) => s + g.count, 0),
    unit: "건",
    conditions: conditionParts(summary.conditions),
    groups,
    others: [],
  };
}

/**
 * 급경사지는 T3Q 가 요약 항목을 군마다 20건까지만 담아 일부가 요약에 없다. 응답의 대상 목록(refs)에는 이름이 모두 있으므로
 * 요약에 없는 급경사지는 점수 없이 이름만 보여 준다(감리 FC-010). 값을 만들거나 다시 조회하지 않고, 받은 이름 그대로다.
 */
function attachUnlisted(groups: SummaryGroup[], refs: RefLike[] | null | undefined) {
  const group = groups.find((g) => g.rows.some((r) => r.category === SLOPE_CATEGORY));
  if (!group) return;
  const listed = new Set(groups.flatMap((g) => g.rows.map((r) => r.id)));
  const names: string[] = [];
  const seen = new Set<string>();
  for (const r of refs ?? []) {
    const id = r.entity_id?.trim();
    const name = text(r.display_name);
    if (!id || !name || !id.startsWith("SL-") || listed.has(id) || seen.has(id)) continue;
    seen.add(id);
    names.push(name);
  }
  if (names.length > 0) group.unlisted = names;
}

/** 이 답에 한눈 요약으로 그릴 것이 있는가 — summary 가 있으면 그것만 본다 */
export function hasSummaryTargets(answer: { summary?: T3qSummary | null; refs?: unknown[] | null } | null | undefined): boolean {
  if (!answer) return false;
  if (answer.summary) return (answer.summary.groups ?? []).some((g) => (g.count ?? g.items?.length ?? 0) > 0);
  return Boolean(answer.refs?.length);
}

/** 답 표를 읽어 만드는 유사사례 카드가 아직 필요한가 — summary 에 유사사례가 없거나 잘려 왔을 때 */
export function needsCaseCards(summary: T3qSummary | null | undefined): boolean {
  const g = summary?.groups?.find((x) => x.group === SIMILAR_GROUP_KEY);
  return !g || g.items_truncated === true;
}

// ── 대상 이름 누르기(개발서버 openRow.ts) ─────────────────────────────────────

/** 한눈 요약의 재난 사건을 눌렀을 때 — 사건 상세 탭(T3Q-10) */
export type OpenEventRow = (event: { id: string; label: string }) => void;

/** 재난 사건 ID 꼴(T10107-20250716-0001) */
const EVENT_ID = /^T\d{5}-\d{8}-\d{4}$/;

/** 한눈 요약 카드의 대상 이름을 누르면 — 재난 사건은 사건 상세, 그 밖은 답이 준 ref 로 상세·지도 */
export function rowOpener(onEntity: (ref: RefLike) => void, onEvent?: OpenEventRow) {
  return {
    canOpen: (row: SummaryRow) => Boolean(row.ref) || (Boolean(onEvent) && EVENT_ID.test(row.id)),
    onOpen: (row: SummaryRow) => {
      if (onEvent && EVENT_ID.test(row.id)) onEvent({ id: row.id, label: row.name });
      else if (row.ref) onEntity(row.ref);
    },
  };
}
