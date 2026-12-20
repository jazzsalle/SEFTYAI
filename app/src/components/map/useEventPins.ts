"use client";
/**
 * 재난사건 표식(정의서 UFR-004-002-01 · 개발서버 MapPane eventTags·eventNo, 698ce9d).
 * 사건은 면을 칠하지 않고 표식 하나(T3Q 대표점, 없으면 도형 범위 가운데) + 답변 차례 번호 + 태그 「침수흔적 시·군·구 N곳」만 둔다.
 * 받은 면은 shape 에 남겨 두었다가 펼칠 때(EventLayer) 칠한다.
 */
import { useEffect, useMemo, useState } from "react";
import { bundleTag } from "@/lib/eventBundles";
import { eventBundlesOf } from "@/lib/eventMapData";
import { eventIdOf } from "@/lib/eventRef";
import type { MapFeature } from "./MapView";

/** 도형 좌표 전체의 범위 [서, 남, 동, 북] */
export function boundsOf(coordinates: unknown): [number, number, number, number] | null {
  const b: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  const walk = (c: unknown) => {
    if (!Array.isArray(c)) return;
    if (typeof c[0] === "number" && typeof c[1] === "number") {
      b[0] = Math.min(b[0], c[0]);
      b[1] = Math.min(b[1], c[1]);
      b[2] = Math.max(b[2], c[0]);
      b[3] = Math.max(b[3], c[1]);
    } else c.forEach(walk);
  };
  walk(coordinates);
  return Number.isFinite(b[0]) ? b : null;
}

/** 사건 대상을 표식 하나로 — 사건이 아닌 대상은 받은 그대로. 자리를 구할 수 없으면 그대로 둔다 */
export function eventPins(features: MapFeature[], tags: ReadonlyMap<string, string | null>): MapFeature[] {
  let no = 0;
  return features.map((f) => {
    const id = f.t3qRef ? eventIdOf(f.t3qRef) : null;
    if (!id) return f;
    const box = f.bbox ?? boundsOf(f.geometry.coordinates);
    const at = f.center ?? (box ? [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2] : null);
    if (!at) return f;
    no += 1;
    return { ...f, geometry: { type: "Point", coordinates: at }, shape: f.geometry, bbox: box, depthColor: null, event: { id, no, tag: tags.get(id) ?? null } };
  });
}

/** 사건마다 사건 상세(T3Q-10)를 한 번 불러 태그를 단다 — 같은 사건은 다시 부르지 않는다(t3qData). 못 받으면 「—」 */
export function useEventPins(features: MapFeature[]): MapFeature[] {
  const ids = useMemo(() => [...new Set(features.flatMap((f) => (f.t3qRef ? (eventIdOf(f.t3qRef) ?? []) : [])))].join(","), [features]);
  const [tags, setTags] = useState<ReadonlyMap<string, string | null>>(new Map());
  useEffect(() => {
    if (!ids) return;
    let alive = true;
    for (const id of ids.split(","))
      void eventBundlesOf(id)
        .then((r) => bundleTag(r.bundles), () => bundleTag(null, true))
        .then((tag) => {
          if (alive) setTags((m) => (m.has(id) && m.get(id) === tag ? m : new Map(m).set(id, tag)));
        });
    return () => {
      alive = false;
    };
  }, [ids]);
  return useMemo(() => eventPins(features, tags), [features, tags]);
}
