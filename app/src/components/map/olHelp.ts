/**
 * 지도에 겹을 얹는 화면(재난사건 펼치기 EventLayer · 위성영상 SatelliteLayer)이 함께 쓰는 OpenLayers 도구.
 * 표식·말풍선은 DOM 요소를 Overlay 로 세운다 — 지도 누름(singleclick)으로 새지 않고 키보드로도 누를 수 있다.
 */
import { useEffect, useState } from "react";
import type OlMap from "ol/Map";
import Overlay, { type Options } from "ol/Overlay";
import GeoJSON from "ol/format/GeoJSON";
import type Geometry from "ol/geom/Geometry";
import { getCenter } from "ol/extent";
import { fromLonLat, toLonLat, transformExtent } from "ol/proj";

const fmt = new GeoJSON();
/** 받은 도형(EPSG:4326) → 지도 좌표. 읽을 수 없으면 null */
export function readGeometry(g: { type: string; coordinates: unknown }): Geometry | null {
  try {
    return fmt.readGeometry(g, { dataProjection: "EPSG:4326", featureProjection: "EPSG:3857" });
  } catch {
    return null;
  }
}

/** [서, 남, 동, 북] 범위로 맞춤 */
export function fitBox(map: OlMap, b: readonly number[], pad: number, maxZoom: number) {
  fitExtent(map, transformExtent([b[0], b[1], b[2], b[3]], "EPSG:4326", "EPSG:3857"), pad, maxZoom);
}
export function fitExtent(map: OlMap, ext: number[], pad: number, maxZoom: number) {
  if (!ext.every(Number.isFinite)) return;
  const v = map.getView();
  v.cancelAnimations();
  const [w, h] = map.getSize() ?? [0, 0];
  const p = Math.min(pad, Math.min(w, h) / 4);
  v.fit(ext, { padding: [p, p, p, p], maxZoom, duration: 300 });
}
/** 점들을 덮는 범위(경위도)를 가로·세로 r 배만큼 넓힌다 — 묶음 표식을 눌러 가까이 볼 때 */
export function padBox(pts: readonly (readonly [number, number])[], r: number): number[] {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [w, s, e, n] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  return [w - (e - w) * r, s - (n - s) * r, e + (e - w) * r, n + (n - s) * r];
}
export const boxCenter = (b: readonly number[]): [number, number] => getCenter([...b]) as [number, number];

/** 경위도에 DOM 요소를 세운다. 돌려주는 함수로 거둔다 */
export function putOverlay(map: OlMap, at: readonly [number, number], element: HTMLElement, opt: Options = {}): Overlay {
  const o = new Overlay({ element, stopEvent: true, position: fromLonLat([...at]), ...opt });
  map.addOverlay(o);
  return o;
}

/** 지도 배율이 바뀔 때마다 오르는 수 — 화면 거리로 묶는 표식을 다시 센다 */
export function useZoomTick(map: OlMap): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    let last = map.getView().getResolution();
    const on = () => {
      const r = map.getView().getResolution();
      if (r === last) return;
      last = r;
      setN((x) => x + 1);
    };
    map.on("moveend", on);
    return () => map.un("moveend", on);
  }, [map]);
  return n;
}

/** 지도 위쪽 띠(재난사건 펼치기의 사건 띠) 아래 끝(px) — 지도 칸에 적어 두면 알림·말풍선이 띠 밑으로 온다(개발서버 shared/lib/mapTopBar) */
export const MAP_TOP_VAR = "--ev-bar-b";

/** 요소가 지도 칸 안에 다 들어오게 지도를 민다 — 위쪽은 사건 띠 아래로 */
export function panIntoMap(map: OlMap, el: HTMLElement, pad: { left: number; right: number; bottom: number }) {
  const host = map.getTargetElement();
  if (!host || !el.offsetWidth) return;
  const m = host.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  const bar = Number.parseFloat(getComputedStyle(host).getPropertyValue(MAP_TOP_VAR));
  const top = m.top + (Number.isFinite(bar) ? bar + 12 : 70);
  // 양쪽이 다 넘치면 왼쪽·위쪽(제목)을 보인다
  const dx = r.left < m.left + pad.left ? r.left - m.left - pad.left : Math.max(0, Math.min(r.right - (m.right - pad.right), r.left - m.left - pad.left));
  const dy = r.top < top ? r.top - top : Math.max(0, Math.min(r.bottom - (m.bottom - pad.bottom), r.top - top));
  if (!dx && !dy) return;
  const v = map.getView();
  const c = v.getCenter();
  const res = v.getResolution();
  if (!c || !res) return;
  v.animate({ center: [c[0] + dx * res, c[1] - dy * res], duration: 250 });
}

/** 지도 위 표식 단추 — 이름(보조기술)과 누름을 단다 */
export function markButton(className: string, text: string, label: string | null, onClick: () => void): HTMLButtonElement {
  const el = document.createElement("button");
  el.type = "button";
  el.className = className;
  el.textContent = text;
  if (label) el.setAttribute("aria-label", label);
  el.addEventListener("click", onClick);
  return el;
}

/** 화면 자리의 경위도 */
export const lonLatAt = (map: OlMap, pixel: number[]): [number, number] => toLonLat(map.getCoordinateFromPixel(pixel)) as [number, number];
