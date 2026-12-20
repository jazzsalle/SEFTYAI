"use client";
/**
 * 위성영상 보기(FUN-UFR-802001~802004) — 개발서버 features/satellite/components/SatelliteLayer(1863c5d)를 OpenLayers 로.
 * 펼친 사건의 사건 띠 [위성영상 보기]로 켜고 끈다.
 *
 * 1) 묶음마다 지도 위치 표식만 먼저 보인다. 처음 보는 곳은 기준지역이 속한 시·도, 그 시·도에 묶음이 없으면 알림과 [전체 범위 보기].
 * 2) 표식을 누르면 영상 범위(네모)와 비교 태그(재난 전·중 · 중·후 · 전·후).
 * 3) 태그를 누르면 지도 위 비교 창. 닫지 않는 한 여러 개를 켤 수 있고 3개까지다.
 * 영상 이미지는 창을 열 때만 받는다. 위치 이름은 짓지 않는다(T3Q 묶음에 위치 이름이 없다).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type OlMap from "ol/Map";
import type Overlay from "ol/Overlay";
import Feature from "ol/Feature";
import { fromExtent } from "ol/geom/Polygon";
import VectorLayer from "ol/layer/Vector";
import VectorSource from "ol/source/Vector";
import { createEmpty, extend as extendExtent, isEmpty } from "ol/extent";
import { fromLonLat, transformExtent } from "ol/proj";
import { Fill, Stroke, Style } from "ol/style";
import { SAT_MAX_PAGES, SAT_PAGE_SIZE, satAll } from "@/lib/satelliteData";
import { MaxWindows, gridCluster, imageCount, openWindow, placeSets, setsIn, unionBox, windowNo, type BBox, type SatItem, type SatSet, type SatView, type SatWindow } from "@/lib/satSets";
import { sigunguShapes } from "../summary/MapSummary";
import { CompareWindow, TagBar } from "./CompareWindow";
import { boxCenter, fitBox, markButton, padBox, panIntoMap, putOverlay, readGeometry, useZoomTick } from "./olHelp";
import "./satellite.css";

interface Props {
  map: OlMap;
  eventId: string;
  eventName: string;
  /** 기준지역이 속한 시·도(코드 2자리·이름) — 처음 보는 곳. 전국이면 null(전체 범위) */
  startSido: { code: string; name: string } | null;
}

/** 이 확대보다 멀면 가까운 표식을 묶는다 */
const CLUSTER_BELOW_ZOOM = 11;
const CLUSTER_CELL = 46;

/** total · sets 는 T3Q 값 그대로(주지 않으면 null). noBox: 범위가 없어 지도에 두지 못한 묶음. truncated: 쪽 상한을 넘어 앞쪽만 받음 */
interface Load {
  state: "loading" | "ok" | "none" | "unavailable" | "error";
  got: number;
  of: number;
  noBox: number;
  failed: number;
  truncated: boolean;
}
const LOADING: Load = { state: "loading", got: 0, of: 0, noBox: 0, failed: 0, truncated: false };

const toggled = (cur: ReadonlySet<string>, id: string, on: boolean): ReadonlySet<string> => {
  if (cur.has(id) === on) return cur;
  const next = new Set(cur);
  if (on) next.add(id);
  else next.delete(id);
  return next;
};
/** 묶음 표식 자리 — 범위 가운데(경도, 위도) */
const lonLat = (s: SatSet): [number, number] => [s.at[1], s.at[0]];

/** 표식 색 — 재난 중 영상의 T3Q 라벨 화소 수에 홍수(하천 범람)·침수(내수)가 있는가 */
function toneOf(s: SatSet): string {
  const pc = s.images.EVENT?.labels?.pixel_counts;
  if ((pc?.flood ?? 0) > 0) return " is-fl";
  return (pc?.inundation ?? 0) > 0 ? " is-in" : "";
}

/** 같은 사건·기준 시·도 동안 한 번 산다 — 부모가 key 로 새로 만든다 */
export default function SatelliteLayer({ map, eventId, eventName, startSido }: Props) {
  const [sets, setSets] = useState<SatSet[]>([]);
  const [load, setLoad] = useState<Load>(LOADING);
  const [sel, setSel] = useState<string | null>(null);
  const [wins, setWins] = useState<SatWindow[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  /** 라벨 영상을 겹친 비교 창 — 하나라도 있으면 범례에 「평소 물」 */
  const [labelOn, setLabelOn] = useState<ReadonlySet<string>>(new Set());
  /** 처음 보는 시·도의 범위 */
  const [start, setStart] = useState<{ name: string; box: BBox } | null>(null);
  const byId = useMemo(() => new Map(sets.map((s) => [s.id, s])), [sets]);
  const zoomTick = useZoomTick(map);

  const fitAll = (list: readonly SatSet[]) => {
    const u = unionBox(list.map((s) => s.bbox));
    if (u) fitBox(map, u, 40, 12);
  };

  // 처음 보는 곳(기준 시·도 경계)과 영상 묶음을 함께 받는다. 전국이거나 경계를 못 받았으면 받은 묶음 전체 범위로
  useEffect(() => {
    let dead = false;
    const items: SatItem[] = [];
    const area = startSido
      ? sigunguShapes(startSido.code).then((list) => {
          if (dead) return true;
          const ext = createEmpty();
          for (const s of list ?? []) {
            const g = readGeometry(s.geometry);
            if (g) extendExtent(ext, g.getExtent());
          }
          if (isEmpty(ext)) return false;
          const box = transformExtent(ext, "EPSG:3857", "EPSG:4326") as BBox;
          setStart({ name: startSido.name, box });
          fitBox(map, box, 40, 12);
          return true;
        })
      : Promise.resolve(false);
    satAll(
      eventId,
      (page, got) => {
        items.push(...page);
        const g = placeSets(items);
        setSets(g.sets);
        setLoad((l) => ({ ...l, got: got.pages, of: got.of, noBox: g.noBox }));
      },
      () => dead,
    ).then(
      async (r) => {
        if (dead) return;
        setLoad((l) => ({ ...l, state: r.state, failed: r.failed, truncated: r.truncated }));
        if (!(await area) && !dead) fitAll(placeSets(items).sets);
      },
      () => {
        if (!dead) setLoad((l) => ({ ...l, state: "error" }));
      },
    );
    return () => {
      dead = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, eventId]);

  // 위치 표식 — 낮은 확대에서는 같은 칸의 표식을 묶어 수로 보인다(누르면 그 묶음들로 확대)
  useEffect(() => {
    const zoom = map.getView().getZoom() ?? 0;
    const res = map.getView().getResolution() ?? 1;
    const pts = sets.map((s) => {
      const [x, y] = fromLonLat(lonLat(s));
      return { s, x: x / res, y: -y / res };
    });
    const groups = zoom < CLUSTER_BELOW_ZOOM ? gridCluster(pts, CLUSTER_CELL) : pts.map((p) => [p]);
    const marks = groups.map((c) => {
      if (c.length > 1) {
        const at = c.map((p) => lonLat(p.s));
        const el = markButton("sat-cl", String(c.length), `위성영상 묶음 ${c.length}개 — 눌러서 가까이 보기`, () => fitBox(map, padBox(at, 0.3), 20, Math.max(zoom + 2, CLUSTER_BELOW_ZOOM)));
        return putOverlay(map, boxCenter(padBox(at, 0)), el, { positioning: "center-center", className: "ol-overlay-container ol-selectable sat-ov-mark" });
      }
      const s = c[0].s;
      const n = windowNo(wins, s.id);
      const on = sel === s.id;
      const el = markButton(`sat-pin${toneOf(s)}${on ? " is-sel" : ""}`, "", `위성영상 묶음 ${s.group ?? ""} — 영상 ${imageCount(s)}장${n ? ` · 비교 창 ${n}` : ""}`, () => setSel((v) => (v === s.id ? null : s.id)));
      el.setAttribute("aria-pressed", String(on));
      if (n) {
        const b = document.createElement("b");
        b.textContent = String(n);
        el.append(b);
      }
      return putOverlay(map, lonLat(s), el, { positioning: "center-center", className: `ol-overlay-container ol-selectable sat-ov-mark${on ? " is-on" : ""}` });
    });
    return () => marks.forEach((o) => map.removeOverlay(o));
  }, [map, sets, zoomTick, sel, wins]);

  // 고른 묶음 — 영상 범위 네모 + 북서 모서리 위 비교 태그
  const selSet = sel ? (byId.get(sel) ?? null) : null;
  const [tagEl] = useState(() => document.createElement("div"));
  useEffect(() => {
    if (!selSet) return;
    const [w, , , n] = selSet.bbox;
    const layer = new VectorLayer({
      source: new VectorSource({ features: [new Feature({ geometry: fromExtent(transformExtent(selSet.bbox, "EPSG:4326", "EPSG:3857")) })] }),
      zIndex: 17,
      style: [
        new Style({ stroke: new Stroke({ color: "rgba(30,33,36,0.55)", width: 4 }) }),
        new Style({ stroke: new Stroke({ color: "#ffffff", width: 2 }), fill: new Fill({ color: "rgba(255,255,255,0.06)" }) }),
      ],
    });
    map.addLayer(layer);
    const tags = putOverlay(map, [w, n], tagEl, { positioning: "bottom-left", offset: [0, -6], className: "ol-overlay-container ol-selectable sat-ov-tag" });
    return () => {
      map.removeOverlay(tags);
      map.removeLayer(layer);
    };
  }, [map, selSet, tagEl]);

  // 비교 창 — 창마다 Overlay 하나(닫기 전까지 여럿). 내용은 React 로 그 안에 그린다
  const [pops] = useState(() => new Map<string, { el: HTMLElement; ov: Overlay | null }>());
  const popOf = (id: string) => {
    let p = pops.get(id);
    if (!p) {
      p = { el: document.createElement("div"), ov: null };
      p.el.className = "sat-pop";
      pops.set(id, p);
    }
    return p;
  };
  /** 누른 창을 맨 위로 */
  const top = useRef(1);
  const toFront = (id: string) => {
    const box = pops.get(id)?.el.parentElement;
    if (box) box.style.zIndex = String(100 + top.current++);
  };
  useEffect(() => {
    const open = new Set(wins.map((w) => w.setId));
    for (const [id, p] of [...pops]) {
      if (open.has(id)) continue;
      pops.delete(id);
      if (p.ov) map.removeOverlay(p.ov);
    }
    for (const { setId: id } of wins) {
      const p = popOf(id);
      const s = byId.get(id);
      if (p.ov || !s) continue;
      p.ov = putOverlay(map, [s.at[1], s.bbox[3]], p.el, { positioning: "bottom-center", offset: [0, -14], className: "ol-overlay-container ol-selectable sat-ov-win" });
      p.el.onpointerdown = () => toFront(id);
      toFront(id);
      requestAnimationFrame(() => panIntoMap(map, p.el, { left: 56, right: 56, bottom: 40 }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, wins, byId]);
  useEffect(
    () => () => {
      for (const p of pops.values()) if (p.ov) map.removeOverlay(p.ov);
      pops.clear();
    },
    [map, pops],
  );

  const showView = (s: SatSet, view: SatView) => {
    const r = openWindow(wins, s.id, view);
    if (r.full) return setNotice(`비교 창은 ${MaxWindows}개까지 열 수 있습니다. 창 하나를 닫은 뒤 여십시오.`);
    setNotice(null);
    setWins(r.list);
    toFront(s.id);
  };
  const closeWin = (id: string) => {
    setNotice(null);
    setLabelOn((cur) => toggled(cur, id, false));
    setWins((l) => l.filter((w) => w.setId !== id));
  };

  // Esc — 고른 묶음을 푼다(비교 창은 그대로)
  useEffect(() => {
    if (!sel) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) setSel(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [sel]);

  const empty = load.state === "ok" && start !== null && sets.length > 0 && setsIn(sets, start.box).length === 0;
  const notes = [
    load.state === "loading" && `위성영상을 불러오는 중입니다${load.of > 1 ? ` ${load.got}/${load.of}` : ""}…`,
    load.state === "error" && "위성영상을 불러오지 못했습니다.",
    load.state === "none" && "이 사건에 연결된 위성영상이 없습니다.",
    load.state === "unavailable" && "이 사건의 위성영상은 제공되지 않습니다.",
    load.noBox > 0 && `범위가 없어 지도에 두지 못한 묶음 ${load.noBox}개`,
    load.truncated && `영상이 많아 앞쪽 ${SAT_MAX_PAGES * SAT_PAGE_SIZE}장만 받았습니다`,
    load.failed > 0 && `일부(${load.failed}쪽)를 받지 못했습니다`,
    empty && `${start?.name}에는 영상 묶음이 없습니다.`,
    notice,
  ].filter(Boolean);

  return (
    <>
      {notes.length > 0 && (
        <p className="sat-note" role="status">
          {notes.join(" · ")}
          {empty && (
            <button type="button" onClick={() => fitAll(sets)}>
              전체 범위 보기
            </button>
          )}
        </p>
      )}
      {sets.length > 0 && (
        <div className="map-corner-legend" aria-label="위성영상 범례">
          <b>위성영상 라벨</b>
          <span>
            <i className="sat-k is-fl" />
            홍수
          </span>
          <span>
            <i className="sat-k is-in" />
            침수
          </span>
          {labelOn.size > 0 && (
            <span>
              <i className="sat-k is-wt" />
              평소 물
            </span>
          )}
          <span>
            <i className="sat-k" />
            없음
          </span>
          <span>
            <i style={{ background: "rgba(11,120,203,0.45)" }} />
            침수흔적
          </span>
        </div>
      )}
      {selSet && createPortal(<TagBar set={selSet} wins={wins} onView={(v) => showView(selSet, v)} onClose={() => setSel(null)} />, tagEl)}
      {wins.map((w) => {
        const s = byId.get(w.setId);
        if (!s) return null;
        return createPortal(
          <CompareWindow
            n={windowNo(wins, w.setId)}
            eventId={eventId}
            eventName={eventName}
            set={s}
            view={w.view}
            onView={(v) => showView(s, v)}
            onClose={() => closeWin(w.setId)}
            onLabel={(on) => setLabelOn((cur) => toggled(cur, w.setId, on))}
            maxBody={Math.max(240, (map.getSize()?.[1] ?? 0) - 250)}
          />,
          popOf(w.setId).el,
          w.setId,
        );
      })}
    </>
  );
}
