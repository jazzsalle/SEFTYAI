// 개발서버 features/panel/lib/eventSections.ts(d67245b · 0ffea2b · c829145 · 01e6422 · 619e765) 이식.
// 사건 상세의 대응(FUN-UFR-502002)·복구(502003)·침수흔적(502004)·연관 객체(504001·504002)·사건 위치(403001).
// 값은 T3Q 가 준 그대로다 — 더하거나 다시 정렬하지 않는다.
import type { RefLike } from "./mapRef";

export interface EventResponse {
  road_control_count?: number | null;
  road_control_breakdown?: { by_source?: { source?: string | null; label?: string | null; count?: number | null }[] | null } | null;
  road_incidents?: {
    closure_count?: number | null;
    items?: { incident_id?: string | null; started_at?: string | null; ended_at?: string | null; control_kind?: string | null; road_name?: string | null; title?: string | null }[] | null;
  } | null;
  evacuation?: { text?: string | null; persons?: number | null; relief_report_count?: number | null } | null;
  actions?: { when?: string | null; action?: string | null; detail?: string | null }[] | null;
  expressway_weather_incidents?: number | null;
}

export interface RecoveryStage {
  stage?: string | null;
  record_count?: number | null;
  amount_krw?: number | null;
}
export interface DamageRegister {
  disaster_id?: number | string | null;
  disaster_year?: number | null;
  name?: string | null;
}

export interface KgEventResult {
  nodes?: {
    id?: string | null;
    entity_type?: string | null;
    name?: string | null;
    kind_label?: string | null;
    has_geometry?: boolean | null;
    region?: { sido_name?: string | null; sigungu_name?: string | null } | null;
    map?: { key: string; value: string } | null;
  }[] | null;
  edges?: { source_id?: string | null; target_id?: string | null; relation_type_label?: string | null; link_rule_label?: string | null }[] | null;
  group_counts?: { entity_type?: string | null; count?: number | null; has_more?: boolean | null }[] | null;
}

/** 연관 객체로 묻는 종류 — 문서는 「근거」, 침수흔적은 「침수흔적」 영역이 따로 보여 준다. */
export const RELATED_TYPES = ["RISK_AREA", "FACILITY"];

/** 「2025-07-17T09:52:00」 → 「2025-07-17 09:52」. */
export const minuteText = (v: string | null | undefined): string => (v ? v.replace("T", " ").slice(0, 16) : "—");

/**
 * 고속도로 기상 특별상황 — T3Q 값 그대로. 2017-02 ~ 2023-11 은 원천이 없는 기간이라 「—」(T3Q 회신 3-C02).
 */
export function expresswayText(startedAt: string | null | undefined, value: number | null | undefined): string {
  const month = startedAt?.slice(0, 7) ?? "";
  if (month >= "2017-02" && month <= "2023-11") return "—";
  return typeof value === "number" ? `${value.toLocaleString("ko-KR")}건` : "—";
}

export interface RelatedRow {
  id: string;
  type: string;
  name: string;
  region: string;
  relation: string;
  basis: string;
  /** 상세를 여는 ref. 도형이 있다고 T3Q 가 밝힌 것만 지도에 올린다. */
  ref: RefLike;
  onMap: boolean;
}

/** 관계가 명시된 객체만 — T3Q 가 준 순서 그대로. 이름이 없는 객체는 지어내지 않고 뺀다. */
export function relatedRows(eventId: string, r: KgEventResult | null | undefined): RelatedRow[] {
  const edges = new Map((r?.edges ?? []).filter((e) => e.source_id === eventId).map((e) => [e.target_id, e]));
  return (r?.nodes ?? []).flatMap((n) => {
    const edge = n.id ? edges.get(n.id) : undefined;
    if (!n.id || !n.name || !edge || !RELATED_TYPES.includes(n.entity_type ?? "")) return [];
    const ref = { ref: n.id, entity_type: n.entity_type, entity_id: n.id, display_name: n.name, map: n.map ?? null } as RefLike;
    return [
      {
        id: n.id,
        type: n.kind_label ?? (n.entity_type === "RISK_AREA" ? "위험지구" : "시설"),
        name: n.name,
        region: [n.region?.sido_name, n.region?.sigungu_name].filter(Boolean).join(" "),
        relation: edge.relation_type_label ?? "—",
        basis: edge.link_rule_label ?? "—",
        ref,
        onMap: n.has_geometry === true && Boolean(n.map),
      },
    ];
  });
}

/**
 * 연관 객체 줄의 덧말 — 지역 · 관계 이름 · 관계 근거. 객체 ID(HZ-… 등)는 상세·지도 연결에만 쓰고 화면에 적지 않는다
 * (담당자가 읽을 값이 아니다 — 위험·취약 대상 상세 머리와 같다). 근거가 없으면(「—」) 뺀다.
 */
export const relatedMeta = (r: Pick<RelatedRow, "region" | "relation" | "basis">): string =>
  [r.region, r.relation, r.basis === "—" ? "" : r.basis].filter(Boolean).join(" · ");

/** 받은 쪽 말고 더 있는 종류가 있는가. */
export const relatedHasMore = (r: KgEventResult | null | undefined): boolean =>
  (r?.group_counts ?? []).some((g) => RELATED_TYPES.includes(g.entity_type ?? "") && g.has_more === true);

/** 사건 위치 — 이어진 침수흔적 범위(T3Q-10 location). 도형이 없으면 null. */
export function eventMapRef(
  eventId: string,
  name: string,
  location: { flood_trace_bundle?: { has_geometry?: boolean | null; map?: { key: string; value: string } | null } | null } | null | undefined,
): RefLike | null {
  const b = location?.flood_trace_bundle;
  if (!b?.map || b.has_geometry !== true) return null;
  return { ref: eventId, entity_type: "EVENT", entity_id: eventId, display_name: name, map: b.map } as RefLike;
}

/** 침수흔적 목록 — 처음 보이는 수와 [더보기] 한 번에 늘어나는 수(화면설계 1991:28602 · Missions PR #149 디자인 검수). */
export const TRACE_FIRST = 5;

const day = (v: string | null | undefined): string | null => (v ? v.slice(0, 10).replaceAll("-", ".") : null);

/**
 * 침수흔적 한 줄의 둘째 줄 — 「{침수면적}㎡ · {침수 원인} · {YYYY.MM.DD} ~ {YYYY.MM.DD}」. 값은 받은 그대로, 없는 칸은 「—」.
 */
export function traceSubLine(t: { area_m2?: number | null; cause?: string | null; started_on?: string | null; ended_on?: string | null }): string {
  const area = typeof t.area_m2 === "number" ? `${t.area_m2.toLocaleString("ko-KR")}㎡` : "—";
  const cause = t.cause?.trim() || "—";
  const from = day(t.started_on);
  const to = day(t.ended_on);
  const period = from || to ? `${from ?? "—"} ~ ${to ?? "—"}` : "—";
  return `${area} · ${cause} · ${period}`;
}

/** 침수흔적 [더보기]에 적는 남은 수 — 전체(T3Q total_count, 없으면 받은 수) − 실제로 보이는 수(받은 것 중 shown 까지). 0 이하면 단추를 두지 않는다. */
export function traceLeft(total: number | null, loaded: number, shown: number): number {
  return Math.max((total ?? loaded) - Math.min(shown, loaded), 0);
}

/**
 * 침수흔적을 shown 건까지 보이려면 받아야 할 다음 쪽 번호. 받은 수로 쪽을 셈하므로 실패한 쪽을 건너뛰지 않는다.
 * 이미 받은 것으로 충분하거나 전체를 다 받았으면 null.
 */
export function traceNextPage(shown: number, loaded: number, total: number | null, pageSize: number): number | null {
  if (shown <= loaded) return null;
  if (total !== null && loaded >= total) return null;
  return Math.floor(loaded / pageSize) + 1;
}
