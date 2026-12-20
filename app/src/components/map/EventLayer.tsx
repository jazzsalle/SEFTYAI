"use client";
/**
 * 재난사건 펼치기(정의서 UFR-004-002-01) — 개발서버 features/eventMap/components/EventLayer(38412f0)를 OpenLayers 로.
 *
 * 답변의 사건 표식이나 사건 이름을 누르면 지도 패널이 이 겹을 켠다. 다른 사건 표식은 지도(MapView)가 숨긴다.
 * - 그 사건의 침수흔적 면(T3Q 사건 도형)을 칠하고, 시·군·구 묶음마다 표식 「{시·군·구} {건수}」를 T3Q 대표점에 둔다. 멀리서는 「N곳」으로 묶는다.
 * - 시·군·구를 고르면 그리로 가까이 가서 묶음 면을 진하게, 그 시·군·구의 이 사건 침수흔적 낱개(T3Q-30)를 하나씩 그린다.
 * - 위쪽 사건 띠에 [전체 보기로 가기] · [상세 보기] · [위성영상 보기] · [요약 보기].
 * 값은 T3Q 가 준 그대로 — 시·도 합계 같은 값은 만들지 않는다.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type OlMap from "ol/Map";
import type MapBrowserEvent from "ol/MapBrowserEvent";
import type Overlay from "ol/Overlay";
import Feature from "ol/Feature";
import type { FeatureLike } from "ol/Feature";
import VectorLayer from "ol/layer/Vector";
import VectorSource from "ol/source/Vector";
import { fromLonLat } from "ol/proj";
import { Fill, Stroke, Style } from "ol/style";
import { bundleShapes, eventBundlesOf, eventTraces, type BundleShape, type MapGeometry, type TraceSet } from "@/lib/eventMapData";
import { TraceStepLabels, countText, sidoCodeOf, sidoShort, tracePopRows, traceStep, type EventBundle } from "@/lib/eventBundles";
import type { FloodTraceDetail } from "@/lib/floodTrace";
import { satCount, type SatCount } from "@/lib/satelliteData";
import { gridCluster } from "@/lib/satSets";
import { sigunguShapes } from "../summary/MapSummary";
import type { MapFeature } from "./MapView";
import { rgba } from "./mapStyle";
import { MAP_TOP_VAR, boxCenter, fitBox, fitExtent, lonLatAt, markButton, padBox, panIntoMap, putOverlay, readGeometry, useZoomTick } from "./olHelp";
import "./eventMap.css";

interface Props {
  map: OlMap;
  eventId: string;
  /** 펼친 사건 — 답이 이미 받아 둔 사건 도형(shape)과 범위 */
  event: MapFeature;
  satOn: boolean;
  onSat: (on: boolean) => void;
  onAll: () => void;
  onDetail: () => void;
  onTrace: (t: FloodTraceDetail) => void;
}

type Info = { state: "loading" } | { state: "failed" } | { state: "ok"; bundles: EventBundle[]; traces: number | null };
type Shapes = { state: "loading" } | { state: "failed" } | { state: "ok"; by: Map<string, BundleShape> };
type Traces = { code: string; state: "loading" } | { code: string; state: "failed" } | { code: string; state: "ok"; set: TraceSet };

/** 이 확대보다 멀면 가까운 시·군·구 표식을 「N곳」으로 묶는다 */
const CLUSTER_BELOW_ZOOM = 10;
const CLUSTER_CELL = 72;
const EV_LINE = "#063a74";
const EV_FILL = "#0b78cb";
/** 요약 보기 4단계(1~9 · 10~49 · 50~199 · 200건 이상) */
const STEP_COLORS = ["#c6dbef", "#6baed6", "#2171b5", "#08306b"] as const;

const paint = (line: string, width: number, fill: string) => new Style({ stroke: new Stroke({ color: line, width }), fill: new Fill({ color: fill }) });

/** 도형 하나를 겹으로 얹는다. 돌려주는 함수로 거둔다 */
function addShape(map: OlMap, g: MapGeometry, zIndex: number, style: Style): (() => void) | undefined {
  const geometry = readGeometry(g);
  if (!geometry) return undefined;
  const layer = new VectorLayer({ source: new VectorSource({ features: [new Feature({ geometry })] }), zIndex, style });
  map.addLayer(layer);
  return () => void map.removeLayer(layer);
}

function satText(c: SatCount | null): { text: string; can: boolean } {
  if (!c) return { text: "확인 중", can: false };
  if (c.state === "ok") return { text: `영상 묶음 ${c.sets ?? "—"}개`, can: true };
  if (c.state === "none") return { text: "영상 묶음 0개", can: false };
  if (c.state === "unavailable") return { text: "제공되지 않음", can: false };
  return { text: "확인 불가", can: false };
}

const tag = <K extends keyof HTMLElementTagNameMap>(name: K, text: string, className = ""): HTMLElementTagNameMap[K] => {
  const el = document.createElement(name);
  el.textContent = text;
  if (className) el.className = className;
  return el;
};

/** 지도에서 누름이 다른 뜻인 동안(거리·면적 재기) — 여기서는 받지 않는다 */
const measuring = (map: OlMap) => !!map.getTargetElement()?.closest(".is-measuring");

export default function EventLayer({ map, eventId, event, satOn, onSat, onAll, onDetail, onTrace }: Props) {
  const name = event.displayName ?? eventId;
  const shape = event.shape ?? null;
  const [info, setInfo] = useState<Info>({ state: "loading" });
  const [shapes, setShapes] = useState<Shapes>({ state: "loading" });
  const [picked, setPicked] = useState<string | null>(null);
  const [traces, setTraces] = useState<Traces | null>(null);
  const [summary, setSummary] = useState(false);
  const [sum, setSum] = useState<{ state: "idle" | "loading" | "failed"; missing: number }>({ state: "idle", missing: 0 });
  const [sat, setSat] = useState<SatCount | null>(null);
  const zoomTick = useZoomTick(map);
  const barRef = useRef<HTMLDivElement>(null);
  const onTraceRef = useRef(onTrace);
  onTraceRef.current = onTrace;

  // 사건 띠 아래 끝을 지도 칸에 적는다 — 알림 줄·말풍선이 띠 밑으로 온다(띠가 여러 줄로 접혀도)
  useLayoutEffect(() => {
    const bar = barRef.current;
    const host = bar?.parentElement;
    if (!bar || !host) return;
    const put = () => host.style.setProperty(MAP_TOP_VAR, `${bar.offsetTop + bar.offsetHeight}px`);
    put();
    const ro = new ResizeObserver(put);
    ro.observe(bar);
    return () => {
      ro.disconnect();
      host.style.removeProperty(MAP_TOP_VAR);
    };
  }, []);

  // 말풍선은 하나 — 시·군·구 목록 또는 침수흔적
  const pop = useRef<Overlay | null>(null);
  const closePop = () => {
    if (pop.current) map.removeOverlay(pop.current);
    pop.current = null;
  };
  const openPop = (at: [number, number], box: HTMLElement) => {
    closePop();
    const wrap = tag("div", "", "ev-pop");
    const x = markButton("ev-pop-x", "×", "말풍선 닫기", closePop);
    wrap.append(x, box);
    pop.current = putOverlay(map, at, wrap, { positioning: "bottom-center", offset: [0, -14], className: "ol-overlay-container ol-selectable ev-ov-pop" });
    requestAnimationFrame(() => panIntoMap(map, wrap, { left: 20, right: 20, bottom: 20 }));
  };
  const closePopRef = useRef(closePop);
  closePopRef.current = closePop;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) closePopRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      closePopRef.current();
    };
  }, []);

  // 사건 상세(T3Q-10) — 시·군·구 묶음과 침수흔적 건수. 같은 사건은 다시 묻지 않는다(t3qData)
  useEffect(() => {
    let alive = true;
    eventBundlesOf(eventId).then(
      (r) => alive && setInfo({ state: "ok", ...r }),
      () => alive && setInfo({ state: "failed" }),
    );
    void satCount(eventId).then((c) => alive && setSat(c));
    return () => {
      alive = false;
    };
  }, [eventId]);

  const bundles = info.state === "ok" ? info.bundles : null;
  useEffect(() => {
    if (!bundles) return;
    let alive = true;
    bundleShapes(eventId, bundles).then(
      (by) => alive && setShapes({ state: "ok", by }),
      () => alive && setShapes({ state: "failed" }),
    );
    return () => {
      alive = false;
    };
  }, [eventId, bundles]);

  // 펼치면 그 사건 범위로 — 한 번만(사람이 옮긴 지도를 빼앗지 않는다)
  useEffect(() => {
    if (event.bbox) return fitBox(map, event.bbox, 48, 13);
    const g = shape && readGeometry(shape);
    if (g) fitExtent(map, g.getExtent(), 48, 13);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, eventId]);

  // 위성영상을 켜면 말풍선과 요약 보기를 푼다(침수흔적 면만 흐리게)
  useEffect(() => {
    if (!satOn) return;
    closePopRef.current();
    setSummary(false);
  }, [satOn]);

  const traceShown = traces?.state === "ok" && traces.code === picked;

  // ① 사건 침수흔적 면 — 요약 보기 중에는 시·군·구 색칠이 대신한다. 위성영상·낱개를 볼 때는 흐리게
  useEffect(() => {
    if (!shape || summary) return;
    const soft = satOn || traceShown;
    return addShape(map, shape, 12, paint(soft ? "rgba(255,255,255,0.7)" : rgba(EV_LINE, 0.9), soft ? 0.8 : 1, rgba(EV_FILL, satOn ? 0.2 : traceShown ? 0.12 : 0.45)));
  }, [map, shape, summary, satOn, traceShown]);

  // ② 고른 시·군·구 묶음 면 — 진하게(낱개가 오면 옅게 깔아 둔다)
  const pickedShape = picked && shapes.state === "ok" ? shapes.by.get(picked) : undefined;
  useEffect(() => {
    if (!pickedShape || satOn || summary) return;
    return addShape(map, pickedShape.geometry, 13, paint(EV_LINE, 2, rgba(EV_LINE, traceShown ? 0.15 : 0.6)));
  }, [map, pickedShape, satOn, summary, traceShown]);

  const pick = (b: EventBundle) => {
    closePop();
    setPicked(b.code);
    const s = shapes.state === "ok" ? shapes.by.get(b.code) : undefined;
    if (s?.bbox) fitBox(map, s.bbox, 60, 14);
    setTraces({ code: b.code, state: "loading" });
    eventTraces(eventId, b).then(
      (set) => setTraces((cur) => (cur?.code === b.code ? { code: b.code, state: "ok", set } : cur)),
      () => setTraces((cur) => (cur?.code === b.code ? { code: b.code, state: "failed" } : cur)),
    );
  };
  const pickRef = useRef(pick);
  pickRef.current = pick;

  const openList = (list: EventBundle[], pts: [number, number][]) => {
    const box = tag("div", "", "ev-list");
    const ul = document.createElement("ul");
    for (const b of [...list].sort((x, y) => (y.count ?? -1) - (x.count ?? -1))) {
      const li = document.createElement("li");
      const el = markButton("ev-list-i", "", null, () => pickRef.current(b));
      el.append(tag("span", `${sidoShort(b.sido)} ${b.name ?? "—"}`.trim()), tag("b", `${countText(b.count)}건`));
      li.append(el);
      ul.append(li);
    }
    const near = markButton("ev-list-near", "이곳 가까이 보기", null, () => {
      closePop();
      fitBox(map, padBox(pts, 0.3), 20, Math.max((map.getView().getZoom() ?? 0) + 2, CLUSTER_BELOW_ZOOM));
    });
    box.append(tag("p", `침수흔적 시·군·구 ${list.length}곳`, "ev-list-h"), ul, near);
    openPop(boxCenter(padBox(pts, 0)), box);
  };
  const openListRef = useRef(openList);
  openListRef.current = openList;

  // ③ 시·군·구 표식 — 멀리서는 「N곳」으로 묶고, 누르면 그 시·군·구 목록
  useEffect(() => {
    if (satOn || summary || shapes.state !== "ok" || !bundles) return;
    const res = map.getView().getResolution() ?? 1;
    const pts = bundles.flatMap((b) => {
      const at = shapes.by.get(b.code)?.center;
      if (!at) return [];
      const [x, y] = fromLonLat(at);
      return [{ b, at, x: x / res, y: -y / res }];
    });
    const groups = (map.getView().getZoom() ?? 0) < CLUSTER_BELOW_ZOOM ? gridCluster(pts, CLUSTER_CELL) : pts.map((p) => [p]);
    const marks = groups.map((g) => {
      if (g.length > 1) {
        const at = g.map((p) => p.at);
        const el = markButton("ev-bcl", `${g.length}곳`, `침수흔적 시·군·구 ${g.length}곳 — 눌러서 목록 보기`, () => openListRef.current(g.map((p) => p.b), at));
        return putOverlay(map, boxCenter(padBox(at, 0)), el, { positioning: "center-center", className: "ol-overlay-container ol-selectable ev-ov-mark" });
      }
      const { b, at } = g[0];
      const on = picked === b.code;
      const el = markButton(`ev-bmk${on ? " is-on" : ""}`, "", `${b.sido ?? ""} ${b.name ?? "—"} 침수흔적 ${countText(b.count)}건 — 눌러서 가까이 보기`, () => pickRef.current(b));
      el.setAttribute("aria-pressed", String(on));
      el.append(tag("b", b.name ?? "—"), tag("span", countText(b.count)));
      return putOverlay(map, at, el, { positioning: "center-center", className: `ol-overlay-container ol-selectable ev-ov-mark${on ? " is-on" : ""}` });
    });
    return () => marks.forEach((o) => map.removeOverlay(o));
  }, [map, satOn, summary, shapes, bundles, zoomTick, picked]);

  const popTrace = (t: FloodTraceDetail, at: [number, number]) => {
    const box = tag("div", "", "ev-tpop");
    const dl = document.createElement("dl");
    for (const [k, v] of tracePopRows(t)) {
      const d = document.createElement("div");
      d.append(tag("dt", k), tag("dd", v));
      dl.append(d);
    }
    box.append(tag("p", t.district_name ?? t.flood_trace_id, "ev-tpop-h"), dl, markButton("ev-tpop-go", "침수흔적 상세 보기", null, () => onTraceRef.current(t)));
    openPop(at, box);
  };
  const popTraceRef = useRef(popTrace);
  popTraceRef.current = popTrace;

  // ④ 고른 시·군·구의 침수흔적 낱개 — 누르면 말풍선. 빈 곳을 누르면 말풍선만 닫는다
  const traceSet = traces?.state === "ok" && traces.code === picked && !satOn && !summary ? traces.set : null;
  useEffect(() => {
    const src = new VectorSource();
    for (const t of traceSet?.items ?? []) {
      const g = t.spatial_object_id ? traceSet?.shapes.get(t.spatial_object_id) : undefined;
      const geometry = g && readGeometry(g);
      if (!geometry) continue;
      const f = new Feature({ geometry });
      f.set("trace", t);
      src.addFeature(f);
    }
    // saShape — 지도(MapView)가 이 면을 누른 것을 제 대상 누름으로 받지 않게
    const layer = new VectorLayer({ source: src, zIndex: 16, style: paint(EV_LINE, 1, rgba(EV_FILL, 0.6)), properties: { saShape: true } });
    map.addLayer(layer);
    const hit = (pixel: number[]): FeatureLike | undefined => {
      // 다른 대상의 표식이 위에 있으면 그 표식이 먼저다
      if (measuring(map) || map.hasFeatureAtPixel(pixel, { hitTolerance: 4, layerFilter: (l) => !!l.get("saPins") })) return undefined;
      return map.forEachFeatureAtPixel(pixel, (f) => f, { layerFilter: (l) => l === layer });
    };
    const onClick = (e: MapBrowserEvent) => {
      const f = hit(e.pixel);
      if (!f) return closePopRef.current();
      popTraceRef.current(f.get("trace") as FloodTraceDetail, lonLatAt(map, e.pixel));
    };
    const onMove = (e: MapBrowserEvent) => {
      const el = map.getTargetElement();
      if (e.dragging || !el) return;
      el.classList.toggle("ev-hover", !!hit(e.pixel));
    };
    map.on("singleclick", onClick);
    map.on("pointermove", onMove);
    return () => {
      map.un("singleclick", onClick);
      map.un("pointermove", onMove);
      map.getTargetElement()?.classList.remove("ev-hover");
      map.removeLayer(layer);
    };
  }, [map, traceSet]);

  // ⑤ 요약 보기 — 펼친 사건의 시·군·구를 침수흔적 건수(T3Q 묶음 값)로 4단계 칠한다. 경계는 브이월드 시·군·구(시·도 단위로 받는다)
  useEffect(() => {
    if (!summary || satOn || !bundles) return;
    let alive = true;
    let off: (() => void) | null = null;
    setSum({ state: "loading", missing: 0 });
    const bySig = new Map(bundles.map((b) => [b.code, b]));
    const sidos = [...new Set(bundles.flatMap((b) => sidoCodeOf(b.code)?.slice(0, 2) ?? []))];
    void Promise.all(sidos.map(sigunguShapes)).then((sets) => {
      if (!alive) return;
      const list = sets.flatMap((s) => s ?? []);
      if (!list.length) return setSum({ state: "failed", missing: 0 });
      const found = new Set(list.map((s) => s.code.slice(0, 5)));
      setSum({ state: "idle", missing: bundles.filter((b) => !found.has(b.code)).length });
      const src = new VectorSource();
      for (const s of list) {
        const geometry = readGeometry(s.geometry);
        if (!geometry) continue;
        const f = new Feature({ geometry });
        const b = bySig.get(s.code.slice(0, 5));
        const st = traceStep(b?.count);
        f.setStyle(st === -1 ? paint("rgba(138,148,158,0.8)", 0.6, "rgba(255,255,255,0.02)") : paint("#ffffff", 1, rgba(STEP_COLORS[st], 0.85)));
        if (b) f.set("tip", `${b.name ?? "—"} ${countText(b.count)}건`);
        src.addFeature(f);
      }
      const layer = new VectorLayer({ source: src, zIndex: 15 });
      map.addLayer(layer);
      // 마우스를 올리면 「{시·군·구} {건수}건」
      const tipEl = tag("div", "", "ev-tip");
      const tip = putOverlay(map, [0, 0], tipEl, { position: undefined, positioning: "bottom-center", offset: [0, -10], stopEvent: false });
      tip.setPosition(undefined);
      const onMove = (e: MapBrowserEvent) => {
        const text = e.dragging ? undefined : (map.forEachFeatureAtPixel(e.pixel, (f) => f.get("tip") as string | undefined, { layerFilter: (l) => l === layer }) ?? undefined);
        if (text) tipEl.textContent = text;
        tip.setPosition(text ? map.getCoordinateFromPixel(e.pixel) : undefined);
      };
      map.on("pointermove", onMove);
      off = () => {
        map.un("pointermove", onMove);
        map.removeOverlay(tip);
        map.removeLayer(layer);
      };
    });
    return () => {
      alive = false;
      off?.();
    };
  }, [map, summary, satOn, bundles]);

  const noCenter = bundles && shapes.state === "ok" ? bundles.filter((b) => !shapes.by.get(b.code)?.center).length : 0;
  const s = satText(sat);
  const pickedBundle = picked ? bundles?.find((b) => b.code === picked) : undefined;
  const mine = traces?.code === picked ? traces : null;

  let note: string | null = null;
  if (info.state === "failed") note = "사건 상세를 불러오지 못해 시·군·구 표식을 둘 수 없습니다.";
  else if (shapes.state === "failed") note = "시·군·구 묶음 도형을 불러오지 못했습니다.";
  else if (summary && sum.state === "loading") note = "시·군·구 경계를 불러오는 중입니다…";
  else if (summary && sum.state === "failed") note = "시·군·구 경계를 불러오지 못했습니다.";
  else if (summary && sum.missing > 0) note = `경계를 찾지 못한 시·군·구 ${sum.missing}곳은 칠하지 않았습니다.`;
  else if (!summary && pickedBundle && mine?.state === "loading") note = `${pickedBundle.name ?? "—"} 침수흔적 ${countText(pickedBundle.count)}건을 불러오는 중입니다…`;
  else if (!summary && mine?.state === "failed") note = "침수흔적 낱개를 불러오지 못했습니다.";
  else if (!summary && pickedBundle && mine?.state === "ok") {
    const set = mine.set;
    const noShape = set.items.filter((t) => !(t.spatial_object_id && set.shapes.has(t.spatial_object_id))).length;
    const parts: string[] = [];
    // T3Q-30 정상 0건 — 묶음 건수와 달라도 지어내지 않고 그대로 알린다
    if (set.items.length === 0) parts.push(`${pickedBundle.name ?? "—"} 침수흔적 목록이 0건입니다.`);
    if (set.truncated) parts.push(`침수흔적이 많아 앞쪽 ${countText(set.items.length)}건만 받았습니다.`);
    if (noShape > 0) parts.push(`도형이 없어 그리지 못한 침수흔적 ${countText(noShape)}건`);
    note = parts.length ? parts.join(" · ") : null;
  }

  return (
    <>
      <div ref={barRef} className="ev-bar" role="group" aria-label={`재난사건 ${name}`}>
        <button type="button" className="ev-bar-all" onClick={onAll}>
          ← 전체 보기로 가기
        </button>
        <p className="ev-bar-chip">
          <b>{name}</b> · 침수흔적 시·군·구 {bundles?.length ?? "—"}곳 · {countText(info.state === "ok" ? info.traces : null)}건
          {noCenter > 0 && <span className="is-w"> · 도형이 없어 지도에 두지 못한 시·군·구 {noCenter}곳</span>}
        </p>
        <button type="button" className="ev-bar-btn ev-bar-detail" onClick={onDetail}>
          상세 보기
        </button>
        <button type="button" className="ev-bar-btn" aria-pressed={satOn} disabled={!satOn && !s.can} onClick={() => onSat(!satOn)}>
          위성영상 보기 <small>{s.text}</small>
        </button>
        <button
          type="button"
          className="ev-bar-btn"
          aria-pressed={summary && !satOn}
          onClick={() => {
            if (satOn) {
              onSat(false);
              setSummary(true);
              return;
            }
            closePop();
            setSummary((v) => !v);
          }}
        >
          요약 보기
        </button>
      </div>
      {!satOn && note && (
        <p className="ev-note" role="status">
          {note}
        </p>
      )}
      {!satOn && (
        <div className="map-corner-legend" aria-label="범례">
          {summary ? (
            <>
              <b>침수흔적 건수</b>
              {TraceStepLabels.map((t, i) => (
                <span key={t}>
                  <i style={{ background: STEP_COLORS[i] }} />
                  {t}
                </span>
              ))}
            </>
          ) : (
            <>
              <span>
                <i className="ev-k-bmk" />
                침수흔적 시·군·구(숫자 = 침수흔적 건수)
              </span>
              <span>
                <i style={{ background: EV_FILL }} />
                침수흔적 면
              </span>
            </>
          )}
        </div>
      )}
    </>
  );
}
