/**
 * 홍수위험지도(FUN-UFR-706004 — 개발서버 features/rain/lib/floodMaps.ts 그대로) — 시·군·구의 구역(T3Q-36)을 받아
 * 도형(EXT-01)을 구역마다 받는다.
 *
 * 넓은 구역은 도형이 커서 늦거나 실패한다(PM 명세 3장 12번). 그래서 한 구역씩 따로 받아
 * 실패한 것만 빼고 그린다 — 안내 띠에는 「N건 중 M건 표시」로 몇 건이 빠졌는지 보인다.
 * 화면 컴포넌트에서 떼어 내 실패 상황을 단위 테스트로 확인한다(harness/map/floodMaps.test.ts).
 */

/** 침수심 등급 차례(D1 얕음 → D5 깊음) — 깊은 쪽이 위에 그려지도록 이 차례로 정렬한다. */
export const GradeOrder = ["D1", "D2", "D3", "D4", "D5"];

/** 동시에 받는 구역 수. */
export const FloodBatch = 4;

/**
 * 막대 머리 켜기·끄기 단추(개발서버 사용자 지시 2026-12-19) — T3Q-36 map_type 묶음.
 * 하천범람지도 = 국가하천 + 지방하천, 도시침수지도 = 도시침수. 이름은 T3Q map_type_label 의 공통 이름.
 */
export type FloodKind = "river" | "urban";
export const FloodKinds: Record<FloodKind, { name: string; types: readonly string[] }> = {
  river: { name: "하천범람지도", types: ["RIVER_FLOOD_NATIONAL", "RIVER_FLOOD_LOCAL"] },
  urban: { name: "도시침수지도", types: ["URBAN_FLOOD"] },
};
export const FloodKindOrder: FloodKind[] = ["river", "urban"];

export interface FloodMapItemLike {
  flood_map_id: string;
  map_type?: string | null;
  depth_grade?: { code?: string | null; label?: string | null } | null;
}

export interface FloodApiLike {
  floodMaps(sgg: string): Promise<{ status?: string; result?: { items?: FloodMapItemLike[] } | null }>;
  floodGeometry(id: string): Promise<{ result?: { features?: { geometry?: unknown }[] } | null }>;
}

export interface FloodShape {
  id: string;
  geometry: unknown;
  grade: string;
  label: string;
}

export interface FloodResult {
  /** T3Q-36 이 준 구역 수. */
  total: number;
  /** 도형을 받아 그린 구역(등급 차례). */
  shapes: FloodShape[];
  /** 그려진 등급만 — 범례. */
  grades: { code: string; label: string }[];
}

/**
 * 구역과 도형을 받는다.
 *
 * - 구역 목록(T3Q-36)이 오류면 던진다 — 화면이 「불러오지 못했습니다」로 보인다.
 * - 도형 하나가 오류이거나 비어 오면 그 구역만 뺀다(throw 하지 않음).
 * - stale() 이 참이면(다른 시·군·구를 눌렀거나 껐다) 더 받지 않고 null 을 준다.
 * - types 를 주면 그 지도 구분(T3Q map_type)의 구역만 센다·받는다.
 */
export async function loadFloodShapes(api: FloodApiLike, sgg: string, opts: { stale?: () => boolean; types?: readonly string[] } = {}): Promise<FloodResult | null> {
  const stale = opts.stale ?? (() => false);
  const env = await api.floodMaps(sgg);
  if (stale()) return null;
  const all = env.status === "SUCCESS" ? (env.result?.items ?? []) : [];
  const types = opts.types;
  const items = types ? all.filter((it) => !!it.map_type && types.includes(it.map_type)) : all;

  const shapes: FloodShape[] = [];
  for (let i = 0; i < items.length; i += FloodBatch) {
    const got = await Promise.all(
      items.slice(i, i + FloodBatch).map((it) =>
        api
          .floodGeometry(it.flood_map_id)
          .then((g) => ({ it, geometry: g.result?.features?.[0]?.geometry ?? null }))
          .catch(() => ({ it, geometry: null })),
      ),
    );
    if (stale()) return null;
    for (const { it, geometry } of got) {
      if (!geometry) continue;
      shapes.push({ id: it.flood_map_id, geometry, grade: it.depth_grade?.code ?? "", label: it.depth_grade?.label ?? "" });
    }
  }

  shapes.sort((a, b) => GradeOrder.indexOf(a.grade) - GradeOrder.indexOf(b.grade));
  const grades = GradeOrder.flatMap((code) => {
    const s = shapes.find((x) => x.grade === code);
    return s ? [{ code, label: s.label || code }] : [];
  });
  return { total: items.length, shapes, grades };
}
