/**
 * 재난사건 지도 펼치기(정의서 UFR-004-002-01)의 조회 — 개발서버 features/eventMap/api/eventMapApi(698ce9d) 이식.
 * 시·군·구 묶음 도형(EXT-01 event_flood_trace)과 고른 시·군·구의 침수흔적 낱개(T3Q-30 + EXT-01). 값은 받은 그대로.
 */
import { api } from "./api";
import { bundleRegion, bundlesOf, type BundleRaw, type EventBundle } from "./eventBundles";
import type { FloodTraceDetail } from "./floodTrace";
import { fetchT3qData, type T3qEnvelope } from "./t3qData";

export interface MapGeometry {
  type: string;
  coordinates: unknown;
}
/** 묶음 도형 — T3Q 대표점(center)·범위(bbox)·도형 */
export interface BundleShape {
  center: [number, number] | null;
  bbox: [number, number, number, number] | null;
  geometry: MapGeometry;
}
/** 침수흔적 낱개 — T3Q-30 목록과 흔적마다 도형(spatial_object_id) */
export interface TraceSet {
  items: FloodTraceDetail[];
  /** T3Q total_count, 주지 않으면 null */
  total: number | null;
  shapes: Map<string, MapGeometry>;
  /** 쪽 상한을 넘어 앞쪽만 받았다 */
  truncated: boolean;
}

/** T3Q-30 한 쪽 크기와 받는 쪽 상한(3,000건) */
const PAGE_SIZE = 100;
const MAX_PAGES = 30;
/** 도형 한 번에 묻는 수 · 동시에 묻는 수 */
const GEO_BATCH = 100;
const POOL = 6;

/** 한 번에 n 개까지만 나란히 — 결과는 넣은 차례대로 */
export async function pooled<T, R>(list: readonly T[], n: number, run: (x: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(list.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, list.length) }, async () => {
      while (next < list.length) {
        const i = next++;
        out[i] = await run(list[i]);
      }
    }),
  );
  return out;
}

interface GeoFeature {
  geometry?: MapGeometry | null;
  properties?: { ref?: string; center?: [number, number] | null; bbox?: [number, number, number, number] | null };
}
const geometry = (items: { ref: string; key: string; value: string }[]) =>
  api<{ envelope?: { status?: string; result?: { features?: GeoFeature[] } | null } }>("/api/t3q/geometry", { method: "POST", json: { items } }).then((r) => r.envelope ?? null);

/** 사건 상세(T3Q-10)가 준 시·군·구 묶음과 침수흔적 건수. 못 받으면 거부한다 */
export async function eventBundlesOf(eventId: string): Promise<{ bundles: EventBundle[]; traces: number | null }> {
  const env = await fetchT3qData<T3qEnvelope<{ location?: { flood_trace_count?: number | null; flood_trace_bundles_by_sigungu?: BundleRaw[] | null } | null }>>({ api: "T3Q-10", id: eventId });
  if (env.status !== "SUCCESS" || !env.result) throw new Error(env.status ?? "T3Q-10");
  const loc = env.result.location;
  return { bundles: bundlesOf(loc?.flood_trace_bundles_by_sigungu), traces: loc?.flood_trace_count ?? null };
}

const shapeCache = new Map<string, Promise<Map<string, BundleShape>>>();
/** 시·군·구 묶음 도형을 한 번에 — 표식 자리(T3Q center)와 고른 시·군·구의 면. 열쇠는 시·군·구 코드 */
export function bundleShapes(eventId: string, bundles: readonly EventBundle[]): Promise<Map<string, BundleShape>> {
  const hit = shapeCache.get(eventId);
  if (hit) return hit;
  const items = bundles.flatMap((b) => (b.value ? [{ ref: b.code, key: "event_flood_trace", value: b.value }] : []));
  const run = (async () => {
    const out = new Map<string, BundleShape>();
    if (!items.length) return out;
    const env = await geometry(items);
    if (env?.status !== "SUCCESS" && env?.status !== "PARTIAL_SUCCESS") throw new Error(env?.status ?? "EXT-01");
    for (const f of env.result?.features ?? []) {
      const ref = f.properties?.ref;
      if (ref && f.geometry) out.set(ref, { center: f.properties?.center ?? null, bbox: f.properties?.bbox ?? null, geometry: f.geometry });
    }
    return out;
  })();
  run.catch(() => shapeCache.delete(eventId));
  shapeCache.set(eventId, run);
  return run;
}

const traceCache = new Map<string, Promise<TraceSet>>();
/** 고른 시·군·구의 이 사건 침수흔적 낱개(T3Q-30 region + event_master_id)와 흔적마다 도형 */
export function eventTraces(eventId: string, bundle: EventBundle): Promise<TraceSet> {
  const key = `${eventId}:${bundle.code}`;
  const hit = traceCache.get(key);
  if (hit) return hit;
  const run = (async (): Promise<TraceSet> => {
    const items: FloodTraceDetail[] = [];
    let total: number | null = null;
    let page = 1;
    for (; page <= MAX_PAGES; page++) {
      const env = await fetchT3qData<T3qEnvelope<{ total_count?: number; items?: FloodTraceDetail[] }>>({
        api: "T3Q-30",
        body: { region: bundleRegion(bundle), event_master_id: eventId, page: { page, size: PAGE_SIZE } },
      });
      if (env.status === "NO_RESULT") break;
      if (env.status !== "SUCCESS") throw new Error(env.status ?? "T3Q-30");
      const got = env.result?.items ?? [];
      total = env.result?.total_count ?? total;
      items.push(...got);
      if (got.length < PAGE_SIZE || (total !== null && items.length >= total)) break;
    }
    const ids = [...new Set(items.flatMap((t) => (t.has_geometry !== false && t.spatial_object_id ? [t.spatial_object_id] : [])))];
    const batches = Array.from({ length: Math.ceil(ids.length / GEO_BATCH) }, (_, i) => ids.slice(i * GEO_BATCH, (i + 1) * GEO_BATCH));
    let failed = false;
    const envs = await pooled(batches, POOL, (b) =>
      geometry(b.map((v) => ({ ref: v, key: "spatial_object_id", value: v }))).catch(() => {
        failed = true;
        return null;
      }),
    );
    const shapes = new Map<string, MapGeometry>();
    for (const env of envs) for (const f of env?.result?.features ?? []) if (f.properties?.ref && f.geometry) shapes.set(f.properties.ref, f.geometry);
    // 도형 일부를 못 받았으면 담아 두지 않는다 — 다시 고르면 다시 받는다
    if (failed) traceCache.delete(key);
    return { items, total, shapes, truncated: page > MAX_PAGES };
  })();
  traceCache.set(key, run);
  run.catch(() => traceCache.delete(key));
  return run;
}
