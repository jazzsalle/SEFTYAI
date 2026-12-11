/**
 * 하천 상세 패널의 재료 — 개발서버 features/panel/lib/river.ts(13d10a0 · e5374b9) 이식.
 * 정의서 UFR-003-001-10 · 기능분해도 FUN-UFR-606001~606008.
 *
 * 구역은 정의서 상세 설명의 구성 그대로다 — 기본정보 · 하천기본계획 · 확률강우량 · 치수 대책 · 위험구간 ·
 * 측점별 제원 · 하천시설 · 관련 객체. 값은 T3Q 가 준 그대로다(T3Q-16 하천 계획지식 · T3Q-18 객체관계).
 * 하천 값을 계산·추정하지 않는다 — 여유고·적부도 T3Q 값이다. 비어 온 값은 「—」로 적는다.
 * 화면 없이 시험할 수 있도록 React·서버 호출 없이 값만 다룬다.
 */
import { text, type KgNode, type KgResult } from "./plan";

/** 값이 비어 온 칸(정의서 UFR-003-001-10 G열). */
export const DASH = "—";

/** 하천 ID 꼴 — RV-…(T3Q 명세 v1.0 T3Q-16). */
const RIVER_ID_SHAPE = /^RV-\S+$/;

export const RIVER_MSG = {
  notFound: "하천 정보를 찾을 수 없습니다.",
  failed: "하천 정보를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.",
  loading: "하천 정보를 불러오는 중입니다…",
  noPlan: "이 하천에 연결된 하천기본계획이 없습니다.",
  noStations: "이 하천의 측점별 제원이 제공되지 않습니다.",
  reportScope: "여러 하천을 함께 다룬 보고서의 공통 글입니다.",
  projectScope: "용역 전체 기준 시설 수입니다.",
} as const;

/** T3Q-16 result — 화면이 쓰는 칸만. */
export interface RiverKnowledge {
  river_id?: string | null;
  river_code?: string | null;
  river_name?: string | null;
  river_basic?: {
    river_type?: string | null;
    passing_admin_areas?: { admin_code?: string | null; name?: string | null; emd_names?: string[] | null }[] | null;
    passing_admin_areas_basis?: string | null;
    managing_agency?: string | null;
    managing_agency_basis?: string | null;
    water_system?: string | null;
    parent_river?: { river_id?: string | null; river_name?: string | null } | null;
    river_length_km?: number | null;
    catchment_km2?: number | null;
    designation?: string | null;
  } | null;
  plan?: {
    plan_id?: string | null;
    name?: string | null;
    agency?: string | null;
    notice?: string | null;
    base_year?: number | string | null;
    probable_rainfall?:
      | {
          duration?: string | null;
          value_mm?: number | null;
          return_period_yr?: number | null;
          site?: string | null;
          document?: string | null;
          page?: number | null;
        }[]
      | null;
  } | null;
  stations?: Record<string, unknown>[] | null;
  station_total?: number | null;
  facility_items?: { facility_type?: string | null; count?: number | null; scope?: string | null }[] | null;
  risk_sections?:
    | {
        risk_factor_id?: string | null;
        name?: string | null;
        risk_type?: string | null;
        length_km?: number | null;
        location?: string | null;
        maintenance_agency?: string | null;
        warning_station?: string | null;
        source?: string | null;
      }[]
    | null;
  mitigation_measures?: string[] | null;
  mitigation_source?: {
    scope?: string | null;
    heading?: string | null;
    document?: string | null;
    page?: number | null;
    page_to?: number | null;
  } | null;
}

export interface Row {
  label: string;
  value: string;
  /** 값이 하천 상세 링크인 줄(상위 하천). */
  river?: { id: string; name: string };
}

/** 하천 판정에 쓰는 ref 칸 — 답 refs · 데이터군 ref · 지도 대상 모두 이 꼴이다. */
export interface RiverRefLike {
  entity_type?: string | null;
  entity_id?: string | null;
  spatial_object_id?: string | null;
  map?: { key?: string | null; value?: string | null } | null;
}

/** 답의 ref 가 하천(하천 상세로 열 것)인가. 갈래가 RIVER 이거나 ID 가 하천 꼴이면 그렇다. */
export function isRiverRef(ref: RiverRefLike): boolean {
  return riverIdOf(ref) !== null;
}

/**
 * 하천 ref 의 하천 ID(T3Q-16 이 받는 RV-…). 하천이 아니면 null.
 * 객체 ID 가 비어 오면 공간객체 ID · 지도 열쇠 값에서 하천 꼴인 것을 쓴다.
 */
export function riverIdOf(ref: RiverRefLike): string | null {
  const ids = [ref.entity_id, ref.spatial_object_id, ref.map?.value].map(text);
  const shaped = ids.find((id) => id !== null && RIVER_ID_SHAPE.test(id)) ?? null;
  if (shaped) return shaped;
  if (ref.entity_type !== "RIVER") return null;
  // 갈래가 하천이라고 밝혔으면 객체 ID 를, 없으면 하천 코드(river_code)에서 하천 ID 를 짓는다.
  const code = ref.map?.key === "river_code" ? text(ref.map.value) : null;
  return ids[0] ?? (code ? `RV-${code}` : null);
}

/**
 * 하천 코드 — EXT-01 지도 열쇠 river_code 의 값. T3Q-16 이 준 river_code 가 있으면 그것, 없으면 하천 ID 에서 「RV-」를 뗀 것
 * (lib/t3q/schemas toGeoItem 과 같은 규칙). 답의 하천 ref 가 map: { key: 'river_code', value: '2621090' } 로 온다(개발 DB 11-27 실측).
 */
export function riverCodeOf(id: string, code?: string | null): string {
  return text(code) ?? id.replace(/^RV-/, "");
}

/**
 * 하천 상세로 열 ref — 지도 열쇠를 답의 하천 ref 와 같게(river_code) 둔다.
 * 열쇠가 다르면 같은 하천이 탭 둘로 열리고, 지도에도 두 번 얹힌다.
 */
export function riverRef(id: string, name: string | null, code?: string | null) {
  return {
    ref: `river:${id}`,
    entity_type: "RIVER",
    entity_id: id,
    spatial_object_id: id,
    display_name: name ?? id,
    map: { key: "river_code", value: riverCodeOf(id, code) },
  };
}

const num = (v: unknown, unit = ""): string =>
  typeof v === "number" && Number.isFinite(v) ? `${v.toLocaleString("ko-KR")}${unit ? ` ${unit}` : ""}` : DASH;
const str = (v: unknown): string => text(v) ?? DASH;

/** 「충북1992-3호 (1992.01.17 )」 → 「…(1992.01.17)」 — 괄호 안쪽 끝 빈칸만 걷는다(Figma 206004 기본정보). */
const tidy = (v: unknown): string => (text(v) ?? DASH).replace(/\s+\)/g, ")");

/** 지나는 행정구역 — 한 줄에 하나, 「충청북도 제천시 (대랑동)」(Figma 206004). */
function areaLines(r: RiverKnowledge): string[] {
  return (r.river_basic?.passing_admin_areas ?? [])
    .map((a) => {
      const name = text(a?.name);
      const emd = (a?.emd_names ?? []).map(text).filter(Boolean);
      return name ? (emd.length ? `${name} (${emd.join("·")})` : name) : null;
    })
    .filter((x): x is string => x !== null);
}

/**
 * 머리 아래 한 줄 — 하천 구분 · 수계 · 지나는 행정구역(첫 항목 외 N곳).
 * 이름이 같은 하천을 이 줄로 가른다(정의서 UFR-003-001-10 D열 ④).
 */
export function riverSub(r: RiverKnowledge): string {
  const areas = (r.river_basic?.passing_admin_areas ?? []).map((a) => text(a?.name)).filter((x): x is string => !!x);
  const area = areas.length === 0 ? null : areas.length === 1 ? areas[0] : `${areas[0]} 외 ${areas.length - 1}곳`;
  return [text(r.river_basic?.river_type), text(r.river_basic?.water_system), area].filter(Boolean).join(" · ");
}

/** 요약 칸 — 하천 구분 · 하천 길이 · 유역면적. 값 없는 칸은 숨긴다(Figma 206004 「핵심 요약 · 3칸 · 값 없는 칸은 숨김」). */
export function riverSummaryCells(r: RiverKnowledge): Row[] {
  return [
    { label: "하천 구분", value: str(r.river_basic?.river_type) },
    { label: "하천 길이", value: num(r.river_basic?.river_length_km, "km") },
    { label: "유역면적", value: num(r.river_basic?.catchment_km2, "㎢") },
  ].filter((c) => c.value !== DASH);
}

/**
 * 606001 기본정보 — 하천 구분 · 수계 · 상위 하천(제공 시, 하천 상세 링크) · 하천 길이 · 유역면적 · 지정 · 관리기관 ·
 * 지나는 행정구역(한 줄에 하나). 비어 온 값은 「—」, 상위 하천만 없으면 줄째 숨긴다(Figma 206004 「상위 하천 (제공 시)」).
 */
export function riverBasicRows(r: RiverKnowledge): Row[] {
  const b = r.river_basic;
  const areas = areaLines(r);
  const parent = parentRiver(r);
  const rows: Row[] = [
    { label: "하천 구분", value: str(b?.river_type) },
    { label: "수계", value: str(b?.water_system) },
  ];
  if (parent) rows.push({ label: "상위 하천", value: parent.name, river: parent });
  rows.push(
    { label: "하천 길이", value: num(b?.river_length_km, "km") },
    { label: "유역면적", value: num(b?.catchment_km2, "㎢") },
    { label: "지정", value: tidy(b?.designation) },
    { label: "관리기관", value: str(b?.managing_agency) },
    { label: "지나는 행정구역", value: areas.length ? areas.join("\n") : DASH },
  );
  return rows;
}

/** 상위 하천 — 있으면 하천 상세로 잇는다(606001 여는 곳 「상위 하천」). */
export function parentRiver(r: RiverKnowledge): { id: string; name: string } | null {
  const id = text(r.river_basic?.parent_river?.river_id);
  if (!id) return null;
  return { id, name: text(r.river_basic?.parent_river?.river_name) ?? id };
}

/** 하천기본계획이 이어져 있나 — 없으면 계획에서 오는 구역(하천기본계획·확률강우량·치수 대책·측점별 제원)에 안내한다. */
export function hasPlan(r: RiverKnowledge): boolean {
  return text(r.plan?.plan_id) !== null || text(r.plan?.name) !== null;
}

/**
 * 606002 하천기본계획 — 계획명(계획지식 상세로) · 기준연도 · 수립기관(제공 시) · 고시(제공 시).
 * rows 는 계획명 아래 줄들이다.
 */
export function riverPlan(r: RiverKnowledge): { id: string | null; name: string; rows: Row[] } | null {
  if (!hasPlan(r)) return null;
  const y = text(r.plan?.base_year);
  const rows: Row[] = [{ label: "기준연도", value: y ? `${y}년` : DASH }];
  const agency = text(r.plan?.agency);
  if (agency) rows.push({ label: "수립기관", value: agency });
  const notice = text(r.plan?.notice);
  if (notice) rows.push({ label: "고시", value: notice });
  return { id: text(r.plan?.plan_id), name: text(r.plan?.name) ?? text(r.plan?.plan_id) ?? DASH, rows };
}

/** 계획에서 온 구역의 출처 — 「계획명(기준연도)」. */
export function planSource(r: RiverKnowledge): string | null {
  const p = riverPlan(r);
  if (!p) return null;
  const y = text(r.plan?.base_year);
  return y ? `${p.name}(${y}년)` : p.name;
}

/** 관측지점 · 발췌 · 위험구간 · 관련 객체를 처음에 몇 개 보이나(Figma 206004). */
export const RIVER_PAGE = { sites: 2, lines: 3, items: 5 } as const;

export interface RainfallSite {
  site: string;
  /** 줄 = 지속시간, 칸 = 빈도(periods 차례). 없는 칸은 null. */
  rows: { duration: string; values: (number | null)[] }[];
}

export interface RainfallTable {
  /** 빈도(년) — 열 머리. 작은 것부터. */
  periods: number[];
  /** 관측지점마다 표 하나 — 온 차례대로. */
  sites: RainfallSite[];
  /** 문서 · 쪽(겹치지 않게). */
  sources: string[];
}

/** 606003 확률강우량 — 관측지점마다 표 하나, 줄 = 지속시간 · 열 = 빈도(Figma 206004 「관측지점마다 표」). */
export function rainfallTable(r: RiverKnowledge): RainfallTable | null {
  const list = r.plan?.probable_rainfall ?? [];
  if (list.length === 0) return null;
  const periods = [...new Set(list.map((x) => x?.return_period_yr).filter((x): x is number => typeof x === "number"))].sort((a, b) => a - b);
  const sites: RainfallSite[] = [];
  const sources: string[] = [];
  for (const x of list) {
    const name = text(x?.site) ?? DASH;
    let site = sites.find((s) => s.site === name);
    if (!site) {
      site = { site: name, rows: [] };
      sites.push(site);
    }
    const duration = text(x?.duration) ?? DASH;
    let row = site.rows.find((d) => d.duration === duration);
    if (!row) {
      row = { duration, values: periods.map(() => null) };
      site.rows.push(row);
    }
    const p = periods.indexOf(x?.return_period_yr as number);
    if (p >= 0 && typeof x?.value_mm === "number") row.values[p] = x.value_mm;
    const doc = text(x?.document);
    if (doc) {
      const s = typeof x?.page === "number" ? `${doc} p.${x.page}` : doc;
      if (!sources.includes(s)) sources.push(s);
    }
  }
  return { periods, sites, sources };
}

/** 606004 치수 대책 — T3Q 원문 발췌 그대로 · 공통 글 안내 · 출처(문서 쪽 · 절 제목). */
export function mitigation(r: RiverKnowledge): { lines: string[]; reportScope: boolean; source: string | null } {
  const lines = (r.mitigation_measures ?? []).map(text).filter((x): x is string => !!x);
  const s = r.mitigation_source;
  const doc = text(s?.document);
  const page = typeof s?.page === "number" ? (typeof s?.page_to === "number" && s.page_to !== s.page ? `p.${s.page}~${s.page_to}` : `p.${s.page}`) : null;
  const source = doc ? [[doc, page].filter(Boolean).join(" "), text(s?.heading)].filter(Boolean).join(" · ") : null;
  return { lines, reportScope: s?.scope === "REPORT", source };
}

export interface RiskSection {
  /** 위험·취약 객체 ID(HZ-…) — 있으면 이름이 객체 상세(205003) 링크다. */
  id: string | null;
  name: string;
  /** 이름 옆 줄 — 「구분 · 길이」. */
  sub: string;
  rows: Row[];
  source: string | null;
}

/** 606005 위험구간 — 머리(위험구간 배지 · 이름 · 「구분 · 길이」) 아래 위치 · 관리기관 · 예경보 지점 · 출처. */
export function riskSections(r: RiverKnowledge): RiskSection[] {
  return (r.risk_sections ?? []).map((s) => {
    const length = num(s?.length_km, "km");
    return {
      id: text(s?.risk_factor_id),
      name: str(s?.name),
      sub: [text(s?.risk_type), length === DASH ? null : length].filter(Boolean).join(" · "),
      rows: [
        { label: "위치", value: str(s?.location) },
        { label: "관리기관", value: str(s?.maintenance_agency) },
        { label: "예경보 지점", value: str(s?.warning_station) },
      ],
      source: text(s?.source),
    };
  });
}

/** 측점별 제원의 열 — T3Q 가 준 칸만, 이 차례로. 모르는 칸은 내보이지 않는다. */
const STATION_COLS: { key: string; label: string }[] = [
  { key: "station_no", label: "측점" },
  { key: "cum_dist_m", label: "누가거리(m)" },
  { key: "design_flood_cms", label: "계획홍수량(㎥/s)" },
  { key: "design_flood_level_elm", label: "계획홍수위(EL.m)" },
  { key: "levee_left_elm", label: "제방고 좌(EL.m)" },
  { key: "levee_right_elm", label: "제방고 우(EL.m)" },
  { key: "freeboard_m", label: "여유고(m)" },
  { key: "freeboard_ok", label: "적부" },
  { key: "plan_width_m", label: "계획하폭(m)" },
  { key: "thalweg_elm", label: "최심하상고(EL.m)" },
  { key: "return_period_yr", label: "빈도(년)" },
];

const cell = (v: unknown): string => {
  if (v === true) return "적합";
  if (v === false) return "부적합";
  if (typeof v === "number") return Number.isFinite(v) ? v.toLocaleString("ko-KR") : DASH;
  return text(v) ?? DASH;
};

/**
 * 606006 측점별 제원 — 값이 하나라도 온 칸만 열로 세운다(측점은 늘).
 * total 은 T3Q 가 가진 측점 수, rows 는 받은 만큼이다.
 */
export function stationTable(r: RiverKnowledge): { cols: string[]; rows: string[][]; total: number } | null {
  const list = (r.stations ?? []).filter((s) => s && typeof s === "object");
  if (list.length === 0) return null;
  const cols = STATION_COLS.filter((c) => c.key === "station_no" || list.some((s) => s[c.key] !== null && s[c.key] !== undefined));
  return {
    cols: cols.map((c) => c.label),
    rows: list.map((s) => cols.map((c) => cell(s[c.key]))),
    total: typeof r.station_total === "number" && r.station_total > list.length ? r.station_total : list.length,
  };
}

/** 606007 하천시설 — 시설 종류별 수 · 용역 전체 기준 안내(T3Q 가 범위를 알려 줄 때만). */
export function facilities(r: RiverKnowledge): { rows: Row[]; projectScope: boolean } {
  const items = (r.facility_items ?? []).filter((f) => text(f?.facility_type));
  return {
    rows: items.map((f) => ({ label: text(f.facility_type) ?? DASH, value: num(f.count) })),
    projectScope: items.some((f) => text(f.scope) !== null),
  };
}

export interface RiverRelated {
  id: string;
  kind: "plan" | "river";
  name: string;
  /** 관계 — 계획 「대상 하천」(PLAN_TARGET_RIVER) · 하천 「지류」(TRIBUTARY_OF). */
  relation: "대상 하천" | "지류";
}

/**
 * 606008 관련 객체 — T3Q-18 이 이 하천에 이은 관계 중 정의서가 정한 둘만.
 * 계획이 이 하천을 대상 하천으로 삼은 것(PLAN_TARGET_RIVER: 계획 → 하천),
 * 이 하천으로 흘러드는 지류(TRIBUTARY_OF: 지류 → 이 하천). 관계를 만들지 않는다.
 */
export function riverRelated(kg: KgResult | null | undefined, riverId: string): RiverRelated[] {
  const nodes = new Map<string, KgNode>();
  for (const n of kg?.nodes ?? []) {
    const id = text(n?.id);
    if (id && !nodes.has(id)) nodes.set(id, n);
  }
  const out: RiverRelated[] = [];
  const seen = new Set<string>([riverId]);
  for (const e of kg?.edges ?? []) {
    if (text(e?.target_id) !== riverId) continue;
    const source = text(e?.source_id);
    if (!source || seen.has(source)) continue;
    const relation = e?.relation_type === "PLAN_TARGET_RIVER" ? "대상 하천" : e?.relation_type === "TRIBUTARY_OF" ? "지류" : null;
    if (!relation) continue;
    const node = nodes.get(source);
    seen.add(source);
    out.push({
      id: source,
      kind: relation === "대상 하천" ? "plan" : "river",
      name: text(node?.name) ?? source,
      relation,
    });
  }
  return out;
}
