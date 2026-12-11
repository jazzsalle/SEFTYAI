"use client";
/**
 * 기준지역 행정경계 도형(브이월드 — 서버 /api/map/sigungu · /api/map/emd 가 대신 받는다). 한 번 받은 것은 다시 묻지 않는다(못 받으면 다음에 다시).
 * 지도의 행정구역 이름(MapView)과 강우막대의 지도 맞춤(RainSlider)이 같은 것을 함께 쓴다 — 지도가 이미 받아 둔 경계다.
 *
 * 개발서버 경계(useMapLayers boundary)와 같은 단위: 시·도 → 그 안 시·군·구들 · 시·군·구 → 그 안 읍·면·동들 · 읍·면·동 → 그 하나.
 */
import { api } from "@/lib/api";
import { sigunguShapes } from "../summary/MapSummary";

export interface AdminShape {
  code: string;
  name: string;
  geometry: { type: string; coordinates: unknown };
}

const emdCache = new Map<string, Promise<AdminShape[] | null>>();
/** 시·군·구(5자리) 안 읍·면·동 경계 */
export function emdShapes(sgg: string): Promise<AdminShape[] | null> {
  const hit = emdCache.get(sgg);
  if (hit) return hit;
  const p = api<{ items: AdminShape[] }>(`/api/map/emd?sgg=${sgg}`).then((r) => r.items).catch(() => null);
  p.then((v) => v === null && emdCache.delete(sgg));
  emdCache.set(sgg, p);
  return p;
}

/** 기준지역 코드(시·도 2 · 시·군·구 5 · 읍·면·동 8자리)의 경계 도형들. 못 받으면 null */
export async function baseShapes(code: string | null | undefined): Promise<AdminShape[] | null> {
  if (!code || !/^\d+$/.test(code)) return null;
  if (code.length === 2) return sigunguShapes(code);
  if (code.length === 5) {
    const list = await emdShapes(code);
    if (list?.length) return list;
    // 읍·면·동을 못 받으면(구가 있는 시 등) 시·군·구 경계 그 자체로
    return (await sigunguShapes(code.slice(0, 2)))?.filter((x) => x.code.startsWith(code)) ?? list;
  }
  if (code.length === 8) return (await emdShapes(code.slice(0, 5)))?.filter((x) => x.code === code) ?? null;
  return null;
}

/** 도형들 → GeoJSON 묶음(lib/rainModel fitBox 가 읽는 꼴) */
export const shapesFc = (list: AdminShape[] | null) =>
  list ? { type: "FeatureCollection" as const, features: list.map((x) => ({ type: "Feature" as const, properties: {}, geometry: x.geometry })) } : null;
