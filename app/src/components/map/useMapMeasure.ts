"use client";
/**
 * 지도 거리·면적·반경 재기(FUN-UFR-705001, UFR-004-001-03 — 개발서버 features/map/hooks/useMapMeasure.ts 를 OpenLayers 로).
 * 찍은 점만 재는 임시 도구로, 잰 것은 이 지도에만 남기고 저장·서버 전송·질의 조건 전달을 하지 않는다.
 * [지우기]로 하나씩, [전체 지우기]로 모두 지우며, resetKey(새 대화·기준지역·고른 응답 본문)가 바뀌거나
 * 지도가 사라지면(패널 접기·새로고침) 모두 사라진다.
 * 재는 동안 지도 누름은 점 찍기다 — 핀·묶음·구역은 눌리지 않고(MapView 가 blocks() 를 본다) 두 번 누름 확대도 끈다.
 * 셈·판정은 lib/measure(개발서버와 같은 함수), 여기는 지도에 그리고 누름·키를 받는 일만 한다.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type OlMap from "ol/Map";
import type MapBrowserEvent from "ol/MapBrowserEvent";
import Overlay from "ol/Overlay";
import Feature from "ol/Feature";
import Point from "ol/geom/Point";
import LineString from "ol/geom/LineString";
import Polygon, { circular } from "ol/geom/Polygon";
import VectorLayer from "ol/layer/Vector";
import VectorSource from "ol/source/Vector";
import DoubleClickZoom from "ol/interaction/DoubleClickZoom";
import { fromLonLat, toLonLat } from "ol/proj";
import { Circle as CircleStyle, Fill, Stroke, Style } from "ol/style";
import {
  clickAction, distanceBetween, keptMeasures, keyAction, measureHint, measureValue, nextKind,
  type LatLngLike, type MeasureKind,
} from "@/lib/measure";

export type { MeasureKind };

const ResultName: Record<MeasureKind, string> = { distance: "총거리", area: "총면적", radius: "반경" };

/** 시작할 때 화면 낭독기로 알려 줄 쓰는 법 */
const StartGuide: Record<MeasureKind, string> = {
  distance: "거리 재기: 지도를 눌러 지점을 찍으세요. 마지막 지점을 한 번 더 누르거나 Enter 로 끝내고, Esc 로 그만둡니다.",
  area: "면적 재기: 지도를 눌러 꼭짓점을 3곳 이상 찍으세요. 마지막 지점을 한 번 더 누르거나 Enter 로 끝내고, Esc 로 그만둡니다.",
  radius: "반경 재기: 지도에서 가운데를 누르고, 가장자리를 누르면 끝납니다. Esc 로 그만둡니다.",
};

/** 종류별 색(흰 바탕 글자 대비 4.5:1 이상, 결과 값 글자도 같은 색). 흰 테두리로 위성지도에서도 보이게 한다 */
const Tone: Record<MeasureKind, string> = { distance: "#e5195e", area: "#1f6fe5", radius: "#7c3aed" };
const FillOpacity: Record<MeasureKind, number> = { distance: 0, area: 0.15, radius: 0.15 };
const Casing = "#ffffff";

/** 선·면은 답변 핀·묶음(20~24) 위 겹에 둔다. 결과 상자·안내는 오버레이(그 위) */
const MeasureZ = 25;
/** 지도 오른쪽·아래 끝에서 이만큼(px) 안이면 상자를 점의 왼쪽·위로 뒤집는다 */
const FlipRightPx = 240;
const FlipBottomPx = 90;
/** 마지막 점에서 이만큼(px) 안을 다시 누르면(두 번 누름 포함) 끝낸다 */
const SamePointPx = 6;
/** 재기 누름 뒤 이 시간(ms) 안에 오는 지도 「한 번 누름」(singleclick, 250ms 늦게 온다)은 핀 고르기로 보내지 않는다 */
const SwallowMs = 400;

const rgba = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
const xy = (p: LatLngLike) => fromLonLat([p.lng, p.lat]);
const stroke = (width: number, color: string) => new Stroke({ color, width, lineCap: "round", lineJoin: "round" });

/** 흰 테두리(5px) 위에 색 선(2.5px) — 면이면 옅게 채운다 */
function lineStyles(kind: MeasureKind, fill: boolean): Style[] {
  const tone = Tone[kind];
  return [
    new Style({ stroke: stroke(5, Casing) }),
    new Style({ stroke: stroke(2.5, tone), fill: fill && FillOpacity[kind] ? new Fill({ color: rgba(tone, FillOpacity[kind]) }) : undefined }),
  ];
}

/** 꼭짓점 — 같은 색 테두리의 흰 점 */
function dot(at: LatLngLike, kind: MeasureKind): Feature {
  const f = new Feature({ geometry: new Point(xy(at)) });
  f.setStyle(new Style({ image: new CircleStyle({ radius: 4, fill: new Fill({ color: Casing }), stroke: new Stroke({ color: Tone[kind], width: 2 }) }) }));
  return f;
}

/** 찍은 점으로 그릴 선·면. 면적은 점이 셋이면 다각형으로 닫는다. 반경 원은 지구 위의 원(경위도로 만든 뒤 지도 좌표로) */
function shapesOf(kind: MeasureKind, pts: readonly LatLngLike[]): Feature[] {
  if (pts.length === 0) return [];
  const out: Feature[] = [];
  const add = (f: Feature, styles: Style[]) => {
    f.setStyle(styles);
    out.push(f);
  };
  if (kind === "radius") {
    const [center, edge] = pts;
    if (edge) {
      const radius = distanceBetween(center, edge);
      if (radius > 0) add(new Feature({ geometry: circular([center.lng, center.lat], radius, 128).transform("EPSG:4326", "EPSG:3857") }), lineStyles(kind, true));
      add(new Feature({ geometry: new LineString([xy(center), xy(edge)]) }), lineStyles(kind, false));
      out.push(dot(edge, kind));
    }
    out.push(dot(center, kind));
    return out;
  }
  if (kind === "area" && pts.length >= 3) {
    const ring = pts.map(xy);
    add(new Feature({ geometry: new Polygon([[...ring, ring[0]]]) }), lineStyles(kind, true));
  } else if (pts.length >= 2) {
    add(new Feature({ geometry: new LineString(pts.map(xy)) }), lineStyles(kind, false));
  }
  pts.forEach((p) => out.push(dot(p, kind)));
  return out;
}

/** 글자는 모두 textContent 로 넣는다(HTML 로 이어 붙이지 않는다) */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** 상자가 지도 밖으로 잘리지 않게 — 오른쪽·아래 끝의 점이면 왼쪽·위로 뒤집는다(CSS is-left · is-up) */
function placeBox(map: OlMap, at: LatLngLike, node: HTMLElement): void {
  const p = map.getPixelFromCoordinate(xy(at));
  const size = map.getSize();
  if (!p || !size) return;
  node.classList.toggle("is-left", p[0] > size[0] - FlipRightPx);
  node.classList.toggle("is-up", p[1] > size[1] - FlipBottomPx);
}

/** 글을 쓰는 중이면 Enter·Esc 를 가로채지 않는다(대화 입력창 등) */
function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/** 지도에 남긴 잰 결과 하나 — 도형과 결과 상자 */
interface KeptItem {
  remove(): void;
}

export interface MapMeasure {
  /** 지금 재고 있는 것. 재지 않으면 null */
  kind: MeasureKind | null;
  /** 그 단추를 눌렀다 — 같은 것이면 끝내고, 다른 것이면 지금 것을 끝내고 바꾼다 */
  toggle: (kind: MeasureKind) => void;
  /** 재기를 끝낸다(끝낼 수 있으면 결과를 남기고, 아니면 버린다) */
  stop: () => void;
  /** 화면 낭독기로 읽어 줄 마지막 알림 */
  status: string;
  /** 지도에 남아 있는 잰 결과 수 — 0 이면 [전체 지우기]를 숨긴다 */
  count: number;
  /** 그리던 것을 버리고 남긴 결과를 모두 지운다 */
  clearAll: () => void;
  /** 지금 지도 누름이 재기의 것인가 — 재는 중이거나 방금 재기로 누른 것(MapView 가 핀 고르기·묶음 확대를 막는다) */
  blocks: () => boolean;
}

export function useMapMeasure(map: OlMap | null, resetKey = ""): MapMeasure {
  const [kind, setKind] = useState<MeasureKind | null>(null);
  const [status, setStatus] = useState("");
  const [count, setCount] = useState(0);
  const [kept] = useState(() => keptMeasures<KeptItem>(setCount));
  /** 그리던 것을 끝내는(finish) · 알림 없이 버리는(drop) 함수 — 재는 중일 때만 있다 */
  const finishRef = useRef<(() => void) | null>(null);
  const dropRef = useRef<(() => void) | null>(null);
  const kindRef = useRef(kind);
  kindRef.current = kind;
  const lastClick = useRef(0);
  /** 남긴 결과를 그리는 겹 — 지도마다 하나 */
  const keptSrc = useRef<VectorSource | null>(null);

  // 지도가 바뀌면(접었다 펴기) 새 지도에는 잰 것이 없다
  useEffect(() => {
    setKind(null);
    kept.forget();
    if (!map) return;
    const src = new VectorSource();
    const layer = new VectorLayer({ source: src, zIndex: MeasureZ });
    map.addLayer(layer);
    keptSrc.current = src;
    return () => {
      map.removeLayer(layer);
      keptSrc.current = null;
    };
  }, [map, kept]);

  const lastKey = useRef(resetKey);
  useEffect(() => {
    if (lastKey.current === resetKey) return;
    lastKey.current = resetKey;
    dropRef.current?.();
    kept.clear();
  }, [resetKey, kept]);

  useEffect(() => {
    if (!map || !kind) return;
    const target = map.getTargetElement();
    target?.classList.add("is-measuring");
    // 두 번 누름 확대를 끈다(두 번 누름 = 마지막 점 다시 누름 = 끝)
    const dbl = map.getInteractions().getArray().filter((i): i is DoubleClickZoom => i instanceof DoubleClickZoom && i.getActive());
    dbl.forEach((i) => i.setActive(false));

    const drawSrc = new VectorSource();
    const drawing = new VectorLayer({ source: drawSrc, zIndex: MeasureZ + 1 });
    map.addLayer(drawing);
    const points: LatLngLike[] = [];
    let preview: LatLngLike | null = null;

    // 마우스를 따라다니는 안내 — 지금 값과 다음에 할 일
    const liveBox = el("div", "map-measure-live");
    const liveValue = el("strong", "map-measure-live-value");
    const liveHint = el("span", "map-measure-live-hint");
    liveBox.append(liveValue, liveHint);
    const live = new Overlay({ element: liveBox, positioning: "top-left", offset: [14, 14], stopEvent: false });
    map.addOverlay(live);

    const paint = () => {
      drawSrc.clear(true);
      const pts = preview ? [...points, preview] : points;
      drawSrc.addFeatures(shapesOf(kind, pts));
      const value = measureValue(kind, pts);
      liveValue.textContent = value ? `${ResultName[kind]} ${value}` : "";
      liveValue.hidden = !value;
      liveHint.textContent = measureHint(kind, points.length);
      const at = preview ?? points[points.length - 1];
      if (!at) {
        live.setPosition(undefined);
        return;
      }
      placeBox(map, at, liveBox);
      live.setPosition(xy(at));
    };

    /** 다 그린 것을 남긴다 — 마지막 점(반경은 가장자리)에 결과 상자와 [지우기] */
    const keep = (pts: LatLngLike[], value: string) => {
      const src = keptSrc.current;
      if (!src) return;
      const feats = shapesOf(kind, pts);
      src.addFeatures(feats);
      const name = ResultName[kind];
      const at = pts[pts.length - 1];
      const box = el("div", "map-measure-box");
      const row = el("p", "map-measure-box-row");
      const valueText = el("strong", "map-measure-box-value", value);
      valueText.style.color = Tone[kind];
      row.append(el("span", "map-measure-box-name", name), valueText);
      const clear = el("button", "map-measure-clear", "지우기");
      clear.type = "button";
      clear.setAttribute("aria-label", `${name} ${value} 지우기`);
      box.append(row, clear);
      // 상자를 누른 것은 지도 누름(점 찍기·핀 고르기)으로 새지 않는다(stopEvent)
      const ov = new Overlay({ element: box, position: xy(at), positioning: "top-left", offset: [10, 10], stopEvent: true });
      const item: KeptItem = {
        remove() {
          for (const f of feats) if (src.hasFeature(f)) src.removeFeature(f);
          map.removeOverlay(ov);
        },
      };
      clear.addEventListener("click", () => {
        kept.drop(item);
        setStatus("잰 결과를 지웠습니다.");
      });
      map.addOverlay(ov);
      placeBox(map, at, box);
      kept.add(item);
    };

    /** 끝냈거나 그만둔 재기에 다시 손대지 않는다(Enter 와 단추 누름이 겹치는 경우 등) */
    let done = false;

    /** 끝낼 수 있으면 결과를 남기고 끝낸다. 남겼으면 true */
    const finish = (): boolean => {
      if (done) return false;
      const value = measureValue(kind, points);
      if (!value) return false;
      done = true;
      keep([...points], value);
      setStatus(`${ResultName[kind]} ${value}`);
      setKind(null);
      return true;
    };

    const cancel = (say = true) => {
      if (done) return;
      done = true;
      if (say) setStatus("재기를 그만두었습니다.");
      setKind(null);
    };

    finishRef.current = () => {
      if (!finish()) cancel();
    };
    dropRef.current = () => cancel(false);

    const samePlace = (a: LatLngLike, b: LatLngLike) => {
      const pa = map.getPixelFromCoordinate(xy(a));
      const pb = map.getPixelFromCoordinate(xy(b));
      return !!pa && !!pb && Math.hypot(pa[0] - pb[0], pa[1] - pb[1]) <= SamePointPx;
    };
    const at = (e: MapBrowserEvent<PointerEvent | KeyboardEvent | WheelEvent>): LatLngLike => {
      const [lng, lat] = toLonLat(e.coordinate);
      return { lat, lng };
    };

    // 「누름」(click) — 한 번 누름(singleclick)은 250ms 늦게 오므로 바로 오는 click 으로 받는다(개발서버 Leaflet click 과 같음)
    const onClick = (e: MapBrowserEvent<PointerEvent | KeyboardEvent | WheelEvent>) => {
      if (done) return;
      lastClick.current = Date.now();
      const p = at(e);
      const last = points[points.length - 1];
      const action = clickAction(kind, points.length, !!last && samePlace(last, p));
      if (action === "ignore") return;
      if (action === "finish") {
        finish();
        return;
      }
      points.push(p);
      if (action === "add-finish") {
        finish();
        return;
      }
      preview = null;
      paint();
    };
    const onMove = (e: MapBrowserEvent<PointerEvent | KeyboardEvent | WheelEvent>) => {
      if (done || e.dragging) return;
      preview = at(e);
      paint();
    };
    const vp = map.getViewport();
    const onOut = () => {
      if (done) return;
      preview = null;
      paint();
    };
    const onKey = (e: KeyboardEvent) => {
      const action = keyAction(e.key, points.length, {
        typing: typing(e.target),
        // 단추·링크 위의 Enter 는 그 단추의 일이다(재기 단추를 다시 누르면 단추가 끝낸다)
        onButton: e.target instanceof Element && !!e.target.closest("button, a"),
        // 대화상자도 document 에서 Esc 를 받는다 — 열려 있으면 그쪽만 닫히게 둔다
        modalOpen: !!document.querySelector('[aria-modal="true"]'),
      });
      if (!action) return;
      e.preventDefault();
      if (action === "cancel") cancel();
      else finish();
    };

    map.on("click", onClick);
    map.on("pointermove", onMove);
    vp.addEventListener("pointerleave", onOut);
    document.addEventListener("keydown", onKey);
    setStatus(StartGuide[kind]);

    return () => {
      finishRef.current = null;
      dropRef.current = null;
      document.removeEventListener("keydown", onKey);
      vp.removeEventListener("pointerleave", onOut);
      map.un("click", onClick);
      map.un("pointermove", onMove);
      map.removeLayer(drawing);
      map.removeOverlay(live);
      target?.classList.remove("is-measuring");
      dbl.forEach((i) => i.setActive(true));
    };
  }, [map, kind, kept]);

  const stop = useCallback(() => finishRef.current?.(), []);

  const toggle = useCallback(
    (pressed: MeasureKind) => {
      const next = nextKind(kind, pressed);
      finishRef.current?.();
      if (next) setKind(next);
    },
    [kind],
  );

  const clearAll = useCallback(() => {
    dropRef.current?.();
    const n = kept.clear();
    if (n > 0) setStatus(`잰 결과 ${n}개를 모두 지웠습니다.`);
  }, [kept]);

  const blocks = useCallback(() => !!kindRef.current || Date.now() - lastClick.current < SwallowMs, []);

  return { kind, toggle, stop, status, count, clearAll, blocks };
}
