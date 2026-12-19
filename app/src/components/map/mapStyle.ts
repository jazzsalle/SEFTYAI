/**
 * 지도 표식 정의 — 범례(LEGEND) · 표식 종류 고르기 · T3Q 코드의 한글 이름.
 *
 * - 표식 그림은 화면설계(Figma 「지도 표식 11-27 정리」 map_marker)에서 내보낸 SVG 를 그대로 쓴다
 *   (그림 파일 public/map-marker, 주소는 markerArt.ts).
 * - 표식은 19종(대분류 5 + 세부 종류 9 + 위치 정보 5)에 대피시설(12-15 확정)을 더한 20종이다.
 *   계획지식 색은 information/60 파랑(12-15 확정).
 * - 어느 표식인지는 T3Q 가 준 값으로만 고른다 — 객체 ID 접두어 · 지도 열쇠(map.key) · entity_type · 분류(category).
 *   객체 이름(display_name)의 낱말로 짐작하지 않는다.
 * - 침수지도·침수흔적 면 색은 여기 두지 않는다 — lib/floodDepth(생활안전지도 5단계 · 행정안전부 고시 6단계).
 * - 단위 테스트가 이 파일을 그대로 읽으므로 다른 모듈을 불러오지 않는다.
 */

/** 표식 기호 — Figma 아이콘 이름(`icon/` 뒤). 그림 파일 이름과 같다. */
export type MarkerIcon =
  | "document" | "map_warning" | "map" | "scrap" | "ellipsis_horizontal"
  | "map_reduction" | "map_improvement" | "map_steep_slope" | "map_flood" | "map_landslide" | "map_storm_flood" | "map_reservoir"
  | "map_underpass" | "map_camping" | "map_evacuation"
  | "map_parcel" | "map_admin_office" | "map_coordinate" | "map_emergency_119" | "map_water_level";

/** 그림 파일이 있어야 하는 기호 전부 — 테스트가 파일과 견준다. */
export const MARKER_ICONS: readonly MarkerIcon[] = [
  "document", "map_warning", "map", "scrap", "ellipsis_horizontal",
  "map_reduction", "map_improvement", "map_steep_slope", "map_flood", "map_landslide", "map_storm_flood", "map_reservoir",
  "map_underpass", "map_camping", "map_evacuation",
  "map_parcel", "map_admin_office", "map_coordinate", "map_emergency_119", "map_water_level",
];

/** 표식 상태 — Figma 기본 · 호버 · 선택. 포커스 그림은 두지 않는다(우리 핀은 캔버스라 초점을 받지 않고, 키보드는 지도 대체정보 목록이 맡는다) */
export type MarkerState = "default" | "hover" | "selected";
export const MARKER_STATES: readonly MarkerState[] = ["default", "hover", "selected"];

/**
 * 표식 그림 한 칸(px) — Figma map_marker 48×56. 꼬리 끝 (24, 45)이 지도 위치다.
 * 배지 위 끝은 기본 8 · 선택(링) 3 — 이름 말풍선을 그 위에 띄운다.
 */
export const MARKER = { w: 48, h: 56, tipX: 24, tipY: 45, top: 8, topSelected: 3 } as const;

/** 면 채움 무늬(범례 견본) */
export type AreaPattern = "dots" | "soft";

export interface LegendEntry {
  id: string;
  /** 범례 이름 */
  label: string;
  /** 이 항목에 들어가는 T3Q entity_type (접두어·지도 열쇠로 고르는 항목은 비어 있다) */
  types: readonly string[];
  /** 표식 배지 색(Figma map_marker) */
  pin: string;
  /** 선 · 면 테두리 색 */
  stroke: string;
  /** 면 채움(반투명, 범례 견본) */
  fill: string;
  /** 세부 종류를 고르지 못했을 때의 표식 기호(대분류 표식) */
  icon: MarkerIcon;
  pattern?: AreaPattern;
}

/** Figma map_marker · map_area 색(KRDS 토큰) */
const C = {
  danger: "#F05F42", // danger/40 — 위험·취약지역 표식 · 면 채움
  dangerLine: "#DE3412", // danger/50 — 위험·취약지역 면 테두리
  warning: "#9E6A00", // warning/50 — 잠재 위험요소·취약시설
  warningDk: "#8A5C00",
  navy: "#063A74", // secondary/70 — 유사재난 사례
  plan: "#096AB3", // information/60 — 계획지식(12-15 확정)
  evacuation: "#228738", // success/50 — 대피시설(12-15 확정)
  info: "#0B78CB", // information/50 — 침수흔적 면 · 수위 관측소
  purple: "#6F4BD8", // 침수지도 구역(등급이 없을 때)
  river: "#0A7FA3",
  parcel: "#61758F",
  admin: "#464C53", // 행정구역 중심 · 위경도 지점
  gray: "#6D7882", // gray/50 — 그 밖의 대상
  grayLine: "#8A949E",
  emergency: "#8A240F", // 119 긴급구조
} as const;

/**
 * 범례 — 순서가 곧 범례 표시 순서. 마지막 `other` 는 정의에 없는 대상을 받는다.
 *
 * - 침수흔적 · 침수지도 · 하천은 Figma 에 표식이 없고 면만 있다. 면 가운데 핀은 「그 밖의 대상」 표식으로 둔다(12-15 사용자 결정).
 * - 사건 · 하천기본계획 면(T3Q v1.1 부터 도형이 옴)은 침수흔적 · 하천 면 색을 빌린다(12-15 사용자 결정).
 */
export const LEGEND: readonly LegendEntry[] = [
  { id: "event", label: "유사재난 사례", types: ["EVENT"], pin: C.navy, stroke: C.info, fill: "rgba(11,120,203,0.18)", icon: "document" },
  { id: "riskArea", label: "위험·취약지역", types: ["RISK_AREA"], pin: C.danger, stroke: C.dangerLine, fill: "rgba(18,161,80,0.16)", icon: "map" },
  { id: "facility", label: "잠재 위험요소·취약시설", types: ["FACILITY", "RISK_FACTOR"], pin: C.warning, stroke: C.warningDk, fill: "rgba(158,106,0,0.14)", icon: "map_warning" },
  { id: "evacuation", label: "대피시설", types: [], pin: C.evacuation, stroke: C.evacuation, fill: "rgba(34,135,56,0.14)", icon: "map_evacuation" },
  { id: "floodTrace", label: "침수흔적", types: ["FLOOD_TRACE", "FLOOD_TRACE_BUNDLE"], pin: C.gray, stroke: C.info, fill: "rgba(11,120,203,0.18)", icon: "ellipsis_horizontal" },
  { id: "floodMap", label: "침수지도 구역", types: ["FLOOD_MAP"], pin: C.gray, stroke: C.purple, fill: "rgba(111,75,216,0.14)", icon: "ellipsis_horizontal", pattern: "dots" },
  { id: "river", label: "하천", types: ["RIVER"], pin: C.gray, stroke: C.river, fill: "rgba(10,127,163,0.2)", icon: "ellipsis_horizontal" },
  { id: "plan", label: "계획지식", types: ["PLAN"], pin: C.plan, stroke: C.river, fill: "rgba(10,127,163,0.2)", icon: "scrap" },
  { id: "waterLevel", label: "수위 관측소", types: [], pin: C.info, stroke: C.info, fill: "rgba(11,120,203,0.12)", icon: "map_water_level" },
  { id: "emergency", label: "119 긴급구조", types: [], pin: C.emergency, stroke: C.emergency, fill: "rgba(37,110,244,0.12)", icon: "map_emergency_119" },
  { id: "parcel", label: "필지·건축물", types: ["PARCEL"], pin: C.parcel, stroke: C.parcel, fill: "rgba(97,117,143,0.12)", icon: "map_parcel" },
  { id: "region", label: "행정구역 중심", types: ["REGION"], pin: C.admin, stroke: C.admin, fill: "rgba(70,76,83,0.1)", icon: "map_admin_office" },
  { id: "point", label: "위경도 지점", types: ["POINT"], pin: C.admin, stroke: C.admin, fill: "rgba(70,76,83,0.1)", icon: "map_coordinate" },
  { id: "other", label: "그 밖의 대상", types: [], pin: C.gray, stroke: C.grayLine, fill: "rgba(138,148,158,0.12)", icon: "ellipsis_horizontal" },
];

const OTHER = LEGEND[LEGEND.length - 1];
const BY_TYPE = new Map<string, LegendEntry>(LEGEND.flatMap((e) => e.types.map((t) => [t, e] as const)));

/** entity_type → 범례 항목 (모르는 유형은 `other`). 접두어·지도 열쇠까지 보려면 lookOf. */
export function legendOf(entityType: string | null | undefined): LegendEntry {
  return (entityType && BY_TYPE.get(entityType)) || OTHER;
}

export const legendById = (id: string): LegendEntry | undefined => LEGEND.find((e) => e.id === id);

/* ─── 표식 종류 고르기 ──────────────────────────────────────────────────── */

/** 대상을 가리키는 열쇠 — 객체 ID(접두어로 갈래를 안다)와 지도 열쇠 이름 */
export interface MarkerRef {
  /** entity_id → spatial_object_id → map.value 순으로 처음 있는 값 */
  id?: string | null;
  /** map.key (underpass_id · evacuation_site_id …) */
  key?: string | null;
}

/** 답의 참조(AgentRef)에서 표식 고르기에 쓰는 열쇠만 */
export function markerRefOf(e: {
  entity_id?: string | null;
  spatial_object_id?: string | null;
  map?: { key?: string | null; value?: string | null } | null;
}): MarkerRef {
  return { id: e.entity_id || e.spatial_object_id || e.map?.value || null, key: e.map?.key ?? null };
}

interface Kind {
  /** 범례 항목 id */
  entry: string;
  icon: MarkerIcon;
}

/**
 * 객체 ID 접두어 · 지도 열쇠 → 표식(T3Q 명세 v1.1 6.2.1 · 6.2.2 표). 접두어가 없는 열쇠는 prefix 를 비운다.
 * 급경사지(SL-)는 T3Q v1.1 부터 점으로 와서 급경사 표식을 쓴다(12-15 사용자 결정).
 */
const ID_KINDS: readonly (Kind & { prefix: string | null; key: string })[] = [
  { prefix: "ES-", key: "evacuation_site_id", entry: "evacuation", icon: "map_evacuation" },
  { prefix: "FR-", key: "emergency_case_no", entry: "emergency", icon: "map_emergency_119" },
  { prefix: null, key: "hydro_station_id", entry: "waterLevel", icon: "map_water_level" },
  { prefix: "CP-", key: "campsite_id", entry: "facility", icon: "map_camping" },
  { prefix: "UP-", key: "underpass_id", entry: "facility", icon: "map_underpass" },
  { prefix: "LS-", key: "landslide_area_id", entry: "riskArea", icon: "map_landslide" },
  { prefix: "SL-", key: "slope_no", entry: "riskArea", icon: "map_steep_slope" },
  { prefix: null, key: "pnu", entry: "parcel", icon: "map_parcel" },
  { prefix: null, key: "bdst_ldgr_unq_no", entry: "parcel", icon: "map_parcel" },
];

/** 그 밖의 지도 열쇠 — 갈래(entity_type)를 모를 때만 쓴다(면 대상의 가운데 핀은 범례 항목의 표식) */
const KEY_KINDS: Readonly<Record<string, string>> = {
  legal_dong_code: "region",
  sigungu_code: "region",
  latlon: "point",
  event_master_id: "event",
  event_id: "event",
  plan_id: "plan",
  trace_code: "floodTrace",
  flood_polygon_id: "floodTrace",
  event_flood_trace: "floodTrace",
  flood_map_id: "floodMap",
  river_code: "river",
};

/**
 * T3Q 분류(category) 값 → 세부 종류 표식. 값은 띄어쓰기와 끝의 괄호 덧말을 떼고 견준다
 * (「지하차도(취약시설)」 = 「지하차도」, 「자연재해저감 종합계획 위험지구」 = 「자연재해저감종합계획위험지구」).
 */
const CATEGORY_KINDS: Readonly<Record<string, Kind>> = {
  자연재해저감종합계획위험지구: { entry: "riskArea", icon: "map_reduction" },
  자연재해위험개선지구: { entry: "riskArea", icon: "map_improvement" },
  급경사지붕괴위험지역: { entry: "riskArea", icon: "map_steep_slope" },
  붕괴위험지역: { entry: "riskArea", icon: "map_steep_slope" },
  급경사지: { entry: "riskArea", icon: "map_steep_slope" },
  홍수취약지구: { entry: "riskArea", icon: "map_flood" },
  산사태취약지역: { entry: "riskArea", icon: "map_landslide" },
  풍수해생활권종합정비지구: { entry: "riskArea", icon: "map_storm_flood" },
  // 재해위험저수지는 T3Q 가 「잠재 위험요소·취약시설」로 준다(유형 RISK_FACTOR, 12-18 실측) — 한눈 요약과 같은 갈래로 둔다(감리 FC-013).
  재해위험저수지: { entry: "facility", icon: "map_reservoir" },
  지하차도: { entry: "facility", icon: "map_underpass" },
  캠핑장: { entry: "facility", icon: "map_camping" },
  야영장: { entry: "facility", icon: "map_camping" },
};

const categoryKey = (c: string) => c.replace(/\s+/g, "").replace(/\([^)]*\)$/, "");

/** 위험·취약 갈래 — 분류로 세부 종류 표식을 고른다 */
const RISK_TYPES = new Set(["RISK_AREA", "FACILITY", "RISK_FACTOR"]);

/**
 * 대상 하나의 표식 — 앞에서부터 처음 맞는 것.
 *
 * 1. 객체 ID 접두어 · 지도 열쇠(대피시설 · 119 · 수위 관측소 · 캠핑장 · 지하차도 · 산사태 · 급경사지 · 필지·건축물)
 * 2. 위험·취약 갈래와 법정 위험지구(HZ-)는 분류 값 → 세부 종류. 분류가 없으면 대분류 표식
 *    (HZ- 이면서 FACILITY 는 재해위험저수지뿐이다 — 명세 부록 B-4. 갈래는 T3Q 가 주는 대로 잠재 위험요소·취약시설)
 * 3. 그 밖의 갈래(사건 · 계획 · 침수 · 하천 · 행정구역 · 지점 · 필지)는 범례 항목의 표식
 * 4. 갈래를 모르면 지도 열쇠(법정동 · 시군구 → 행정구역 중심, 위경도 → 위경도 지점, 하천 · 침수 · 사건 · 계획 열쇠),
 *    그래도 없으면 「그 밖의 대상」(GeoAI 침수 추정 구역 등 — 12-15 사용자 결정)
 */
export function kindOf(
  entityType: string | null | undefined,
  category: string | null | undefined,
  ref?: MarkerRef | null,
): Kind {
  const id = ref?.id ?? "";
  const key = ref?.key ?? "";
  const byId = ID_KINDS.find((k) => (k.prefix && id.startsWith(k.prefix)) || k.key === key);
  if (byId) return { entry: byId.entry, icon: byId.icon };

  const hazard = id.startsWith("HZ-") || key === "hazard_zone_id";
  if (hazard || (entityType && RISK_TYPES.has(entityType))) {
    const byCategory = category ? CATEGORY_KINDS[categoryKey(category)] : undefined;
    if (byCategory) return byCategory;
    if (hazard && entityType === "FACILITY") return { entry: "facility", icon: "map_reservoir" };
    const e = entityType === "FACILITY" || entityType === "RISK_FACTOR" ? legendById("facility")! : legendById("riskArea")!;
    return { entry: e.id, icon: e.icon };
  }

  const byType = entityType ? BY_TYPE.get(entityType) : undefined;
  if (byType) return { entry: byType.id, icon: byType.icon };
  const byKey = KEY_KINDS[key] ? legendById(KEY_KINDS[key]) : undefined;
  if (byKey) return { entry: byKey.id, icon: byKey.icon };
  return { entry: OTHER.id, icon: OTHER.icon };
}

/** 선·면 가운데 핀을 꽂는 범례 항목 — 상세 보기가 있는 갈래 */
const SHAPE_PIN_ENTRIES = new Set(["event", "riskArea", "facility", "plan", "river", "floodTrace"]);

/**
 * 선·면 대상의 가운데에 핀을 꽂는가 — 상세 보기가 있는 대상에만 꽂는다(12-15 사용자 결정).
 *
 * - 상세가 있다: 사건(T3Q-10) · 위험·취약 대상(T3Q-15) · 계획(T3Q-17) · 하천(T3Q-16) · 침수흔적 낱개(T3Q-30).
 * - 상세가 없다: 침수흔적 묶음(FTB- — 묶음 하나를 여는 API 가 없다) · GeoAI 침수 추정 구역(도형만) ·
 *   침수지도 구역(T3Q-36 으로 구역 속성은 받지만 UNE 상세 화면이 아직 없다) · 모르는 대상 → 면만.
 * 점 대상은 늘 핀이다(이 함수를 쓰지 않는다).
 */
export function pinOnShape(entityType: string | null | undefined, ref?: MarkerRef | null): boolean {
  const id = ref?.id ?? "";
  const bundle = entityType === "FLOOD_TRACE_BUNDLE" || id.startsWith("FTB-") || ref?.key === "event_flood_trace";
  if (bundle && entityType !== "EVENT") return false;
  return SHAPE_PIN_ENTRIES.has(kindOf(entityType, null, ref).entry);
}

/* ─── 세부 종류 — T3Q 가 준 분류(category) 그대로. 이름으로 짐작하지 않는다 ─── */

export interface SubKind {
  id: string;
  /** 범례·말풍선에 보이는 이름 — T3Q 분류 값 그대로 */
  label: string;
  icon: MarkerIcon;
}

/** 세부 종류를 나누는 유형 (사례·행정구역·필지·침수 도면류는 나누지 않는다) */
const SUB_TYPES = new Set(["RISK_AREA", "RISK_FACTOR", "FACILITY", "PLAN", "POINT", "FLOOD_MAP"]);

export function subKindOf(
  entityType: string | null | undefined,
  category: string | null | undefined,
  ref?: MarkerRef | null,
): SubKind | null {
  if (!category) return null;
  const known = !!entityType && BY_TYPE.has(entityType);
  if (known && !SUB_TYPES.has(entityType!)) return null;
  return { id: category, label: category, icon: kindOf(entityType, category, ref).icon };
}

/** 답의 한눈 요약(result.summary)에서 객체 ID → 분류. 요약에 실리지 않은 대상은 분류가 없다(「기타」). */
export function categoriesOf(
  summary: { groups?: { items?: { object_id?: string | null; category?: string | null }[] | null }[] | null } | null | undefined,
): Map<string, string> {
  const out = new Map<string, string>();
  for (const g of summary?.groups ?? [])
    for (const it of g.items ?? []) if (it.object_id && it.category) out.set(it.object_id, it.category);
  return out;
}

/**
 * 침수지도 침수심 등급(T3Q-36 depth_grade D1~D5). 칠 색은 lib/floodDepth 의 FloodMapDepthColor 한 곳에만 둔다
 * (생활안전지도 하천범람지도 5단계 — 바꾸지 않는다). 이 파일은 단위 테스트가 그대로 읽어 다른 모듈을 불러오지 않으므로
 * 등급 이름만 둔다 — 두 표가 같은지는 harness/map/floodDepth.test.ts 가 본다.
 */
export const DEPTH_GRADES: readonly string[] = ["D1", "D2", "D3", "D4", "D5"];

export interface FloodDepth {
  grade: string;
  /** T3Q 가 준 침수심 구간 이름 */
  label: string;
}

/**
 * 답의 한눈 요약에서 침수지도 객체 ID → 침수심 등급·구간. 요약에 실리지 않은 구역은 등급이 없다(한 색).
 */
export function depthsOf(
  summary:
    | {
        groups?: {
          group?: string | null;
          items?: { object_id?: string | null; grade?: string | null; key_attributes?: { key?: string | null; value?: unknown }[] | null }[] | null;
        }[] | null;
      }
    | null
    | undefined,
): Map<string, FloodDepth> {
  const out = new Map<string, FloodDepth>();
  for (const g of summary?.groups ?? []) {
    if (g.group !== "FLOOD_MAP") continue;
    for (const it of g.items ?? []) {
      if (!it.object_id || !it.grade || !DEPTH_GRADES.includes(it.grade)) continue;
      const label = it.key_attributes?.find((a) => a.key === "depth_grade_label")?.value;
      out.set(it.object_id, { grade: it.grade, label: typeof label === "string" && label ? label : it.grade });
    }
  }
  return out;
}

/** 표식 하나의 생김새 — 범례 항목 + 세부 종류 + 표식 기호 */
export interface Look {
  entry: LegendEntry;
  sub: SubKind | null;
  icon: MarkerIcon;
}
export function lookOf(
  entityType: string | null | undefined,
  category: string | null | undefined,
  ref?: MarkerRef | null,
): Look {
  const kind = kindOf(entityType, category, ref);
  return { entry: legendById(kind.entry) ?? OTHER, sub: subKindOf(entityType, category, ref), icon: kind.icon };
}

/** 거르기 열쇠를 항목·세부 종류로 — 분류 이름에 「/」가 있어도 첫 「/」에서만 가른다 */
export function splitFilter(filter: string): [string, string | undefined] {
  const at = filter.indexOf("/");
  return at < 0 ? [filter, undefined] : [filter.slice(0, at), filter.slice(at + 1)];
}

/** 범례 거르기 열쇠 — 항목 전체 `riskArea` · 세부 종류 `facility/underpass` · 세부 종류 없음 `facility/_` */
export const filterKey = (entryId: string, subId?: string | null) => (subId === undefined ? entryId : `${entryId}/${subId ?? "_"}`);
export function matchFilter(filter: string | null | undefined, look: Look): boolean {
  if (!filter) return true;
  const [eid, sid] = splitFilter(filter);
  if (eid !== look.entry.id) return false;
  if (sid === undefined) return true;
  return sid === "_" ? !look.sub : look.sub?.id === sid;
}

/* ─── T3Q 코드 한글 ──────────────────────────────────────────────────────── */

/** T3Q entity_type 한글 (툴팁용). 모르는 코드는 원래 값을 그대로 보인다. */
export const ENTITY_TYPE_KO: Readonly<Record<string, string>> = {
  EVENT: "재난사건",
  RISK_AREA: "위험·취약지역",
  FACILITY: "취약시설",
  RISK_FACTOR: "잠재 위험요소",
  FLOOD_TRACE: "침수흔적",
  FLOOD_MAP: "침수지도 구역",
  RIVER: "하천",
  REGION: "행정구역",
  POINT: "지점",
  PARCEL: "필지",
  PLAN: "계획",
  FLOOD_TRACE_BUNDLE: "침수흔적 묶음",
};
export function entityTypeKo(t: string | null | undefined): string {
  if (!t) return "유형 미제공";
  return ENTITY_TYPE_KO[t] ?? t;
}

/** 말풍선 머리의 갈래 이름 — 아는 entity_type 은 한글, 모르면(대피시설 · 119 · 관측소 …) 표식 대분류 이름 */
export function typeLabelOf(entityType: string | null | undefined, look: Look): string {
  return entityType && ENTITY_TYPE_KO[entityType] ? ENTITY_TYPE_KO[entityType] : look.entry.label;
}

/** EXT-01 properties.precision 한글 (설명서 6.2) */
export const PRECISION_KO: Readonly<Record<string, string>> = {
  exact: "원천 도형",
  bbox: "범위(사각형)",
  bbox_unchecked: "범위(사각형·미검증)", // 개발 서버 실측 값 — 설명서에는 없음
  // 개발 서버 실측 값 — 설명서에는 없음(2026-11-03 jibun·jibun_main, 11-23 road_addr·source_point). 뜻은 T3Q 확인 대기.
  road_addr: "도로명주소 위치",
  jibun: "지번 위치",
  jibun_main: "지번(본번) 위치",
  source_point: "원천 지점 좌표",
  centroid_only: "중심점",
  building_center: "건축물 중심",
  generalized: "표시용 간략 도형",
  grid_100m: "100m 격자 지점",
  substitute: "대체 위치(근사)",
  sido_center: "시도 중심(근사)",
  dong_center: "동 중심(근사)",
  emd_center: "읍면동 중심(근사)",
  sigungu_center: "시군구 중심(근사)",
};

/** 근사 정도 — 0 원천 위치 · 1 동/읍면동 중심·대체점 · 2 시군구·시도 중심. building_center 는 근사로 보지 않는다. */
export function approxLevel(p: string | null | undefined): 0 | 1 | 2 {
  // substitute — 급경사지의 필지·주소 대체점(T3Q v1.1). 정확한 위치가 아니다.
  if (p === "substitute") return 1;
  if (!p || !p.endsWith("_center") || p === "building_center") return 0;
  return p === "sigungu_center" || p === "sido_center" ? 2 : 1;
}
export const isApproxPrecision = (p: string | null | undefined) => approxLevel(p) > 0;
/** 범위 사각형(원천 도형 아님) */
export const isRangePrecision = (p: string | null | undefined) => !!p && p.startsWith("bbox");

export function precisionKo(p: string | null | undefined): string | null {
  if (!p) return null;
  // 모르는 값은 상류 코드를 그대로 내보이지 않는다(사용자 지시 11-23 — 「정밀도 road_addr」이 비쳤다).
  return PRECISION_KO[p] ?? (isRangePrecision(p) ? "범위(사각형)" : approxLevel(p) ? "행정구역 중심(근사)" : "위치 정밀도 미확인");
}

/** "#RRGGBB" → rgba() */
export function rgba(hex: string, a: number): string {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** 흰색(t>0) 또는 검정(t<0) 쪽으로 섞은 색 */
export function shade(hex: string, t: number): string {
  const h = hex.replace("#", "");
  const n = parseInt(h.slice(0, 6), 16);
  const to = t > 0 ? 255 : 0;
  const k = Math.abs(t);
  const ch = (v: number) => Math.round(v + (to - v) * k).toString(16).padStart(2, "0");
  return `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`;
}

/**
 * 범례의 「지도 표시 n곳」 — 답의 대상 수(감리 FC-013). 한눈 요약의 대상 수와 같은 것을 센다.
 * 행정구역 중심 · 위경도 지점은 질의 위치를 보이는 표식이지 답의 대상이 아니라 합계에서 뺀다(범례 줄에는 그대로 둔다).
 */
export function targetTotal(groups: { id: string; n: number }[]): number {
  return groups.filter((g) => g.id !== "region" && g.id !== "point").reduce((s, g) => s + g.n, 0);
}
