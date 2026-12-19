"use client";
/**
 * 지도 대상에 얹는 것 — 분류(세부 종류·표식) · 침수심 색 · 침수지도 말풍선 덧줄 · 늦게 온 큰 면.
 * 개발서버 useMapCategories · useFloodMapFacts · useMapLayers(묶음 나눠 받기) · MapPane 의 depths/legendDepths.
 */
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { FloodMapDepthColor, depthKeys, traceDepthsOf, type DepthKey, type TraceDepthClass } from "@/lib/floodDepth";
import { floodFactSource, floodMapFactsFromResponse, floodMapFactsOf, type FloodMapFactsEnvelope, type MapFact } from "@/lib/floodMapFacts";
import { isHeavyGeometry } from "@/lib/geometryBatch";
import type { GeoEnvelope, JobFull, T3qRef } from "@/lib/jobTypes";
import { missingCategoryIds } from "@/lib/mapCategories";
import { detailIdOf } from "@/lib/mapRef";
import { fetchT3qData } from "@/lib/t3qData";
import type { T3qSummary } from "@/lib/t3qSummary";
import type { MapFeature } from "./MapView";
import { categoriesOf, depthsOf, lookOf, markerRefOf } from "./mapStyle";

/** T3Q-05 한 번에 받는 줄 수(상류 기본값) */
const LIST_PAGE = 100;
/** 지도 열쇠만 온 대상(slope_no 등)도 T3Q 객체 ID 로 맞춘다 */
const idOf = (f: MapFeature): string | null => (f.t3qRef ? (detailIdOf(f.t3qRef) ?? markerRefOf(f.t3qRef).id ?? null) : null);

type RiskList = { result?: { items?: { object_id?: string; category?: string | null }[] } | null };

/** T3Q 객체 ID → 분류. 답의 한눈 요약이 준 값이 먼저고, 거기 없는 위험·취약 대상은 T3Q-05 로 받는다. 못 받은 대상은 분류 없이(「기타」) */
function useCategories(features: MapFeature[], summary: T3qSummary | null | undefined): ReadonlyMap<string, string> {
  const given = useMemo(() => categoriesOf(summary), [summary]);
  const missing = missingCategoryIds(features.map(idOf), given).join(",");
  const [fetched, setFetched] = useState<ReadonlyMap<string, string>>(new Map());
  useEffect(() => {
    if (!missing) return;
    let alive = true;
    const ids = missing.split(",");
    const chunks = Array.from({ length: Math.ceil(ids.length / LIST_PAGE) }, (_, i) => ids.slice(i * LIST_PAGE, (i + 1) * LIST_PAGE));
    void Promise.allSettled(chunks.map((c) => fetchT3qData<RiskList>({ api: "T3Q-05", body: { object_ids: c, page: { page: 1, size: LIST_PAGE } } }))).then((results) => {
      if (!alive) return;
      setFetched((before) => {
        const next = new Map(before);
        for (const r of results) {
          if (r.status !== "fulfilled") continue;
          for (const it of r.value?.result?.items ?? []) if (it.object_id && it.category) next.set(it.object_id, it.category);
        }
        return next;
      });
    });
    return () => {
      alive = false;
    };
  }, [missing]);
  return useMemo(() => new Map([...fetched, ...given]), [given, fetched]);
}

/** 분류·침수심 색을 얹은 지도 대상과 범례의 침수심 칸 */
export function useMapDecor(features: MapFeature[], summary: T3qSummary | null | undefined): { features: MapFeature[]; depths: DepthKey[] } {
  const categories = useCategories(features, summary);
  return useMemo(() => {
    const grades = depthsOf(summary);
    const traces = traceDepthsOf(summary);
    const usedMaps = new Map<string, string>();
    const usedTraces = new Map<string, TraceDepthClass>();
    const out = features.map((f) => {
      const id = idOf(f) ?? "";
      const category = categories.get(id);
      const grade = grades.get(id);
      const trace = traces.get(id);
      // 면으로 칠한 것만 범례에 적는다 — 점(대표 위치)은 침수심 색으로 칠하지 않는다
      if (/Polygon/.test(f.geometry?.type ?? "")) {
        if (grade) usedMaps.set(grade.grade, grade.label);
        if (trace) usedTraces.set(trace.grade, trace);
      }
      const depthColor = (grade ? FloodMapDepthColor[grade.grade] : undefined) ?? trace?.color;
      return category || depthColor ? { ...f, category, depthColor } : f;
    });
    return { features: out, depths: depthKeys([...usedMaps].map(([grade, label]) => ({ grade, label })), [...usedTraces.values()]) };
  }, [features, summary, categories]);
}

/** 고른 대상이 침수지도 구역이면 빈도 · 면적 줄. 답의 한눈 요약에 실린 값이 먼저고, 없을 때만 T3Q-36 으로 그 구역 하나를 받는다 */
export function useFloodMapFacts(f: MapFeature | undefined, summary: T3qSummary | null | undefined): MapFact[] | null {
  const given = useMemo(() => floodMapFactsOf(summary), [summary]);
  const ref = f?.t3qRef ? markerRefOf(f.t3qRef) : null;
  const source = floodFactSource(f ? lookOf(f.entityType, null, ref).entry.id : null, ref?.id, given);
  const fetchId = source.from === "fetch" ? source.id : null;
  const [fetched, setFetched] = useState<{ id: string; facts: MapFact[] } | null>(null);
  useEffect(() => {
    if (!fetchId) return;
    let alive = true;
    const put = (env: FloodMapFactsEnvelope | null) => {
      if (alive) setFetched({ id: fetchId, facts: floodMapFactsFromResponse(fetchId, env) });
    };
    fetchT3qData<FloodMapFactsEnvelope>({ api: "T3Q-36", body: { spatial_object_ids: [fetchId], page: 1, size: 1 } }).then(put, () => put(null));
    return () => {
      alive = false;
    };
  }, [fetchId]);
  if (source.from === "none") return null;
  if (source.from === "summary") return source.facts;
  return fetched?.id === source.id ? fetched.facts : null;
}

/** 다시 물은 큰 면 — 작업마다 한 번(화면을 옮겨 다녀도 다시 묻지 않는다). 실패하면 지우고 다음에 다시 */
const heavyAsked = new Map<string, Promise<GeoEnvelope>>();
function askHeavy(job: JobFull): Promise<GeoEnvelope> {
  const hit = heavyAsked.get(job.id);
  if (hit) return hit;
  const items = ((job.raw?.result?.refs ?? []) as T3qRef[])
    .filter((r) => r.map?.key && r.map.value && isHeavyGeometry({ key: r.map.key, value: r.map.value }))
    .map((r) => ({ ref: r.ref, key: r.map.key, value: r.map.value }));
  const pending = api<{ envelope: GeoEnvelope }>("/api/t3q/geometry", { method: "POST", json: { items } }).then((r) => r.envelope);
  pending.catch(() => heavyAsked.delete(job.id));
  heavyAsked.set(job.id, pending);
  return pending;
}

/**
 * 서버가 답 직후 받다가 큰 면(사건 묶음·하천·침수지도)만 못 받은 답 — 그 묶음을 긴 제한시간으로 다시 받아 합친다.
 * 돌려주는 함수는 그 답의 도형(합친 것)을 준다. 다시 받은 뒤에는(실패해도) heavy_failed 가 내려간다
 */
export function useHeavyGeometry(jobs: readonly string[], full: Record<string, JobFull | undefined>): (jobId: string) => GeoEnvelope | null {
  const [late, setLate] = useState<Readonly<Record<string, GeoEnvelope | null>>>({});
  const want = jobs.filter((id) => full[id]?.geo?.heavy_failed && !(id in late)).join(",");
  useEffect(() => {
    if (!want) return;
    let alive = true;
    for (const id of want.split(",")) {
      const job = full[id];
      if (!job) continue;
      const put = (g: GeoEnvelope | null) => {
        if (alive) setLate((p) => ({ ...p, [id]: g }));
      };
      askHeavy(job).then(put, () => put(null));
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want]);
  return useMemo(() => {
    const merged = new Map<string, GeoEnvelope>();
    return (jobId: string) => {
      const g = full[jobId]?.geo ?? null;
      if (!g?.heavy_failed || !(jobId in late)) return g;
      const hit = merged.get(jobId);
      if (hit) return hit;
      const out: GeoEnvelope = { ...g, heavy_failed: false, result: { ...g.result, features: [...(g.result?.features ?? []), ...(late[jobId]?.result?.features ?? [])] } };
      merged.set(jobId, out);
      return out;
    };
  }, [full, late]);
}
