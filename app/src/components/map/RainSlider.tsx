"use client";
/**
 * 「비가 이만큼 오면」 — 지도 위 강우 막대(김인건 서기관 제안 2026-11-25, 11-30 재기획, 12-01 기획 보강 · 샘플).
 *
 * 단추는 지도 오른쪽 위에 늘 있다. 누르면 지금 기준지역(시·도 / 시·군·구 / 읍·면·동)으로 우리 서버(/api/rain/points)에 묻고,
 * 지점이 있으면 지도를 그 행정경계로 맞춘 뒤 막대를 연다. 자료 없음·오류·전국은 안내 창으로 알린다.
 * 막대: 3시간·12시간·24시간 탭(재난 기간 합계는 점 카드·상세에 정보로만 — 12-03), 누적 보기(막대 값 이하 모두) / 강우량별 보기(막대 바로 아래 구간만, 사건마다 따로), 재생.
 * 지점 = 법정동·리(12-02 서기관 결합 방식) — 공공시설 피해·복구 기록(한 건씩) · 사유재산 피해(리별 건수, [사유재산 피해 함께 보기]로 켬) · 119 신고.
 * 지점을 누르면 지도 오른쪽 슬라이드 패널(12-02)에 회의 룰셋 단계 ①~⑤ — ① 지역 ② 관측소 ③ 기후 극값
 * ④ 취약지역(홍수위험지도 T3Q-36·EXT-01 보기 · 위험·취약지역 지정 T3Q-05 — 겹침·거리 판단은 하지 않는다)
 * ⑤ 과거 피해·소방 신고(119 = T3Q-33, [과거 피해 상세]는 같은 패널 다음 장 — 공공시설 기록·사유재산 건수·119·그때 비).
 * 아직 T3Q 에 없는 칸(기후 극값)은 「준비 중」.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type OlMap from "ol/Map";
import Overlay from "ol/Overlay";
import Feature from "ol/Feature";
import Point from "ol/geom/Point";
import LineString from "ol/geom/LineString";
import Polygon from "ol/geom/Polygon";
import MultiPolygon from "ol/geom/MultiPolygon";
import type Geometry from "ol/geom/Geometry";
import VectorLayer from "ol/layer/Vector";
import VectorSource from "ol/source/Vector";
import GeoJSON from "ol/format/GeoJSON";
import { fromLonLat } from "ol/proj";
import { boundingExtent, createEmpty, extend as extendExtent, isEmpty as isEmptyExtent } from "ol/extent";
import { Fill, RegularShape, Stroke, Style, Text } from "ol/style";
import { api } from "@/lib/api";
import { scaledPx } from "@/lib/fontScale";
import { baseKey, baseName, baseWire, type BaseRegion } from "@/lib/baseRegion";
import { fetchT3qData, useT3qData } from "@/lib/t3qData";
import {
  UNSURE_ST, WINS, WIN_ORDER, bandOf, litAt, litRecs, reportsOf, shownValue, weakest, winMax, withoutPrv, forWin,
  type RainMode, type RainPoint, type RainPoints, type RainRec, type RainStation, type RainWin,
} from "@/lib/rainMatch";
import { sigunguShapes } from "../summary/MapSummary";

/** 119 신고 = 파랑, 공공시설 피해 = 갈색, 사유재산 피해 = 옅은 갈색, 자료 없음 = 무채색(그래프 빨강 금지 — 경보 눈금만 빨강) */
const REPORT = "#256ef4";
const DAMAGE = "#8a5a2b";
const PRIVATE = "#c4904f";
const colorOf = (k: RainPoint["kind"]) => (k === "119" ? REPORT : k === "prv" ? PRIVATE : DAMAGE);
const KIND_T: Record<RainPoint["kind"], string> = { dmg: "공공시설 피해", prv: "사유재산 피해", "119": "119 신고" };
const STEP_MS = 50;
const STEPS = 220;
/** 홍수위험지도 침수심 5등급 — 옅은 파랑부터 진한 파랑 */
const FMC: Record<string, string> = { D1: "#d4e3fc", D2: "#a9c7f7", D3: "#77a5ee", D4: "#3f7be0", D5: "#1b4aa0" };

const MSG_NAT = "기준지역을 고르면 볼 수 있습니다.";
const MSG_NONE = "이 지역은 정보가 없습니다.";
const MSG_FAIL = "지금 정보를 불러오지 못했습니다.";

type Dot = { el: HTMLDivElement; tag: HTMLSpanElement | null; ov: Overlay; p: RainPoint };
type Phase = "idle" | "loading" | "open";
interface Shape { code: string; name: string; geometry: { type: string; coordinates: unknown } }
/** T3Q-33 한 건(받은 그대로 — 쓰는 칸만 적음) */
interface FireItem {
  report_record_id?: string;
  reported_at?: string | null;
  report_area?: string | null;
  rescue_types?: string[] | null;
  scale?: { label?: string | null } | null;
}
interface FireResp { status: string | null; event: string; items: FireItem[] }
interface FloodMap { flood_map_id?: string; spatial_object_id?: string; depth_grade?: { code?: string; label?: string } | null }
interface FmState { sgg: string; state: "loading" | "ok" | "error"; total: number; shown: number; grades: { code: string; label: string }[] }

const fmt = (v: number | null) => (v == null ? "—" : `${v}mm`);
const n0 = (v: number) => v.toLocaleString("ko-KR");
const won = (v: number | null) => (v == null ? "—" : `${n0(v)}원`);
const kindsT = (r: RainRec) => r.prv?.kinds.map(([k, n]) => `${k} ${n}`).join(" · ") ?? "";

/* ── 읍·면·동 경계 · 119 신고 — 한 번 받은 것은 다시 묻지 않는다(못 받으면 다음에 다시) ── */
const emdCache = new Map<string, Promise<Shape[] | null>>();
function emdShapes(sgg: string): Promise<Shape[] | null> {
  const hit = emdCache.get(sgg);
  if (hit) return hit;
  const p = api<{ items: Shape[] }>(`/api/map/emd?sgg=${sgg}`).then((r) => r.items).catch(() => null);
  p.then((v) => v === null && emdCache.delete(sgg));
  emdCache.set(sgg, p);
  return p;
}
async function baseShapes(b: BaseRegion): Promise<Shape[] | null> {
  if (b.emd) return (await emdShapes(b.emd.code.slice(0, 5)))?.filter((x) => x.code === b.emd!.code) ?? null;
  const list = await sigunguShapes(b.sido.code);
  if (!list) return null;
  return b.sigungu ? list.filter((x) => x.code.startsWith(b.sigungu!.code)) : list;
}
const fireCache = new Map<string, Promise<FireResp | null>>();
/** 받아 둔 119 신고 — 같은 기록을 다시 열 때 「불러오는 중」 없이 */
const fireDone = new Map<string, FireResp>();
function fireOf(eid: string, sgg: string): Promise<FireResp | null> {
  const k = `${eid}|${sgg}`;
  const hit = fireCache.get(k);
  if (hit) return hit;
  const p = api<FireResp>(`/api/rain/fire?event=${encodeURIComponent(eid)}&sgg=${sgg}`).catch(() => null);
  p.then((v) => (v === null ? fireCache.delete(k) : fireDone.set(k, v)));
  fireCache.set(k, p);
  return p;
}
/** 그 기록의 119 신고 — 신고 지역이 지점 이름으로 끝나고 날이 맞는 것(날이 안 맞으면 지역만) */
function firesFor(p: RainPoint, r: RainRec, items: FireItem[]): FireItem[] {
  const here = items.filter((f) => (f.report_area ?? "").endsWith(` ${p.name}`));
  const md = (s?: string | null) => {
    const m = s?.match(/^\d{4}-(\d\d)-(\d\d)/);
    return m ? `${m[1]}.${m[2]}` : "";
  };
  const day = here.filter((f) => r.dates.includes(md(f.reported_at)));
  return day.length ? day : here;
}
const fdt = (s?: string | null) => {
  const m = s?.match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d:\d\d:\d\d)/);
  return m ? `${+m[1]}.${+m[2]}.${+m[3]}. ${m[4]}` : s ?? "—";
};

/** 도형 → 다각형들(먼 섬 조각을 가릴 때) */
const partsOf = (g: Geometry | undefined): Polygon[] => (g instanceof MultiPolygon ? g.getPolygons() : g instanceof Polygon ? [g] : []);

export default function RainSlider({ map, base, summaryOn = false, onSummaryOff }: {
  map: OlMap | null;
  /** 지금 기준지역(null = 전국) */
  base: BaseRegion | null;
  /** 요약 보기 중이면 막대를 닫는다 */
  summaryOn?: boolean;
  /** 요약 보기 중에 단추를 누르면 지도 보기로 */
  onSummaryOff?: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [data, setData] = useState<RainPoints | null>(null);
  const [pop, setPop] = useState<{ m: string; r?: string } | null>(null);
  const [win, setWin] = useState<RainWin>("3h");
  const [mode, setMode] = useState<RainMode>("cum");
  const [mm, setMm] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [detail, setDetail] = useState<number | null>(null);
  const [fm, setFm] = useState<FmState | null>(null);
  const [focusN, setFocusN] = useState(0);
  /** 사유재산 피해(리별 건수)도 보기 — 처음엔 공공시설 피해·119 신고만 */
  const [prvOn, setPrvOn] = useState(false);
  const open = phase === "open" && !!data;
  const w = WINS[win];
  const M = winMax(w);
  // 이 탭에 값이 없는 곳은 이 탭에서만 「강우 자료 없음」(예: 3시간·12시간만 있고 24시간이 없는 곳)
  const points = useMemo(() => (open ? forWin(prvOn ? data!.points : withoutPrv(data!.points), win) : []), [open, data, prvOn, win]);
  const lit = useMemo(() => (open ? litAt(points, win, mm, mode) : null), [open, points, win, mm, mode]);
  const onIds = useMemo(() => new Set(lit?.on.map((p) => p.id) ?? []), [lit]);
  const selP = points.find((p) => p.id === sel) ?? null;

  const btn = useRef<HTMLButtonElement>(null);
  /* ── 고른 곳 패널 — 연 단추로 초점을 돌려준다 ── */
  const panel = useRef<HTMLElement>(null);
  const panelH = useRef<HTMLHeadingElement>(null);
  const panelB = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const pickPoint = (id: string) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setDetail(null);
    setSel(id);
  };
  const closePanel = () => {
    setSel(null);
    setDetail(null);
    const o = opener.current;
    opener.current = null;
    if (o?.isConnected) o.focus();
  };
  const baseRef = useRef(base);
  baseRef.current = base;
  const seq = useRef(0);

  /* ── 막대 닫기 · 홍수위험지도 거두기 ── */
  const fmLayer = useRef<VectorLayer | null>(null);
  const fmSeq = useRef(0);
  const clearFm = () => {
    fmSeq.current += 1;
    if (fmLayer.current && map) map.removeLayer(fmLayer.current);
    fmLayer.current = null;
    setFm(null);
  };
  const close = () => {
    seq.current += 1;
    setPhase("idle");
    setPlaying(false);
    setSel(null);
    setDetail(null);
    clearFm();
  };

  /* ── [비가 이만큼 오면] → 우리 서버 → 열기 / 안내 ── */
  const request = async () => {
    const b = baseRef.current;
    const wire = baseWire(b);
    const n = ++seq.current;
    if (!wire) {
      close();
      setPop({ m: MSG_NAT });
      return;
    }
    setPhase("loading");
    setPlaying(false);
    setDetail(null);
    try {
      const r = await api<RainPoints>("/api/rain/points", { method: "POST", json: { base: wire } });
      if (n !== seq.current) return;
      if (r.status === "SUCCESS" && r.points.length) {
        setData(r);
        setSel((s) => (s && r.points.some((p) => p.id === s) ? s : null));
        setPhase("open");
        setFocusN((k) => k + 1);
      } else {
        close();
        setPop({ m: MSG_NONE, r: baseName(b) });
      }
    } catch {
      if (n !== seq.current) return;
      close();
      setPop({ m: MSG_FAIL, r: "잠시 뒤 다시 눌러 주세요." });
    }
  };
  const onBtn = () => {
    if (phase === "loading") return;
    if (summaryOn) onSummaryOff?.();
    if (phase === "open") close();
    else void request();
  };

  // 기준지역을 바꾸면 열려 있던 막대는 새 지역으로 다시 묻는다
  const bk = baseKey(base);
  const seenBk = useRef(bk);
  useEffect(() => {
    if (seenBk.current === bk) return;
    seenBk.current = bk;
    if (phase !== "idle") void request();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bk]);
  // 요약 보기를 켜면 막대를 닫는다
  useEffect(() => {
    if (summaryOn && phase !== "idle") close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summaryOn]);

  // 안내 창 — 열리면 [확인]에, 닫으면 단추로
  const ok = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (pop) ok.current?.focus();
  }, [pop]);
  const closePop = () => {
    setPop(null);
    btn.current?.focus();
  };

  // 재생 — 0 에서 끝까지 비를 올린다(보고 때 한 번에 보여 주기)
  useEffect(() => {
    if (!playing) return;
    const t = window.setInterval(() => {
      setMm((v) => {
        const n = Math.min(M, v + M / STEPS);
        if (n >= M) setPlaying(false);
        return n;
      });
    }, STEP_MS);
    return () => window.clearInterval(t);
  }, [playing, M]);

  // 지도 — 점마다 겹 요소(번짐·물결·점·이름·119 태그) + 관측소 삼각형·고른 곳 잇는 점선
  const dots = useRef(new Map<string, Dot>());
  const prevOn = useRef(new Set<string>());
  /** 점을 만든 자료 — 사유재산 켜고 끄기로 다시 만들 때는 이미 켜진 곳에 물결을 다시 치지 않는다 */
  const madeFor = useRef<RainPoints | null>(null);
  const [vec, setVec] = useState<VectorSource | null>(null);
  useEffect(() => {
    if (!map || !open) return;
    const made = dots.current;
    if (madeFor.current !== data) {
      prevOn.current = new Set();
      madeFor.current = data;
    }
    for (const p of points) {
      const el = document.createElement("div");
      el.className = `rp${p.nodata ? " is-nd" : ""}${p.level === "읍면" ? " is-area" : ""}${p.kind === "prv" ? " is-prv" : ""}`;
      el.style.setProperty("--k", colorOf(p.kind));
      el.innerHTML = '<i class="rp-blob"></i><i class="rp-rip"></i><i class="rp-rip r2"></i>';
      const core = document.createElement("button");
      core.type = "button";
      core.className = "rp-core";
      core.setAttribute("aria-label", `${p.name} — ${p.nodata ? "강우 자료 없음" : KIND_T[p.kind]}`);
      core.addEventListener("click", () => {
        opener.current = core;
        setDetail(null);
        setSel((s) => (s === p.id ? null : p.id));
      });
      const lab = document.createElement("span");
      lab.className = "rp-lab";
      lab.textContent = p.name;
      el.append(core, lab);
      // 119 태그 — 막대로 켜질 수 있는 곳만 만들고, 건수·보임은 켜기에서(lit.tags)
      let tag: HTMLSpanElement | null = null;
      if (!p.nodata && reportsOf(p) > 0) {
        tag = document.createElement("span");
        tag.className = "rp-tag";
        el.append(tag);
      }
      el.addEventListener("animationend", (e) => {
        if ((e.target as HTMLElement).classList.contains("r2")) el.classList.remove("go");
      });
      const ov = new Overlay({ element: el, position: fromLonLat([p.lon, p.lat]), positioning: "center-center", stopEvent: true });
      map.addOverlay(ov);
      made.set(p.id, { el, tag, ov, p });
    }
    const src = new VectorSource();
    for (const s of data!.stations) {
      const ft = new Feature({ geometry: new Point(fromLonLat([s.lon, s.lat])) });
      ft.setStyle(
        new Style({
          image: new RegularShape({ points: 3, radius: 8, fill: new Fill({ color: "#464c53" }), stroke: new Stroke({ color: "#fff", width: 1.5 }) }),
          text: new Text({
            text: `${s.name} 관측소`, offsetX: 12, textAlign: "left", font: `700 ${scaledPx(12)}px "Pretendard GOV", sans-serif`,
            fill: new Fill({ color: "#1e2124" }), stroke: new Stroke({ color: "#fff", width: 4 }),
          }),
        }),
      );
      src.addFeature(ft);
    }
    const layer = new VectorLayer({ source: src, zIndex: 41 });
    map.addLayer(layer);
    setVec(src);
    return () => {
      for (const d of made.values()) map.removeOverlay(d.ov);
      made.clear();
      map.removeLayer(layer);
      setVec(null);
    };
  }, [map, open, data, points]);

  // 켜기 — 새로 켜진 곳은 물결을 한 번, 119 태그는 아래 합계와 같은 건수로
  useEffect(() => {
    if (!lit) return;
    for (const d of dots.current.values()) {
      const on = onIds.has(d.p.id);
      const front = lit.front.has(d.p.id);
      const n = lit.tags.get(d.p.id) ?? 0;
      if (d.tag && n) d.tag.textContent = `119 신고 ${n}건`;
      d.el.classList.toggle("has-tag", n > 0);
      d.el.classList.toggle("is-on", on);
      d.el.classList.toggle("is-front", front);
      d.el.classList.toggle("is-sel", sel === d.p.id);
      d.el.classList.toggle("show-lab", front || sel === d.p.id);
      if (on && !prevOn.current.has(d.p.id)) {
        d.el.classList.remove("go");
        void d.el.offsetWidth;
        d.el.classList.add("go");
      }
    }
    prevOn.current = onIds;
  }, [lit, onIds, sel, vec]);

  // 119 태그 — 화면에서 겹치면 위로 한 칸씩 올리고 점까지 선을 긋는다(켜질 때·지도 움직임이 끝날 때마다)
  useEffect(() => {
    if (!map || !vec || !open) return;
    const stations = data!.stations;
    const layout = () => {
      const placed: { x: number; y: number; w: number }[] = stations.flatMap((s) => {
        const px = map.getPixelFromCoordinate(fromLonLat([s.lon, s.lat]));
        return px ? [{ x: px[0] - 10, y: px[1] - 10, w: 90 }] : [];
      });
      const items = [...dots.current.values()]
        .filter((d) => d.tag && lit?.tags.has(d.p.id))
        .map((d) => ({ d, px: map.getPixelFromCoordinate(d.ov.getPosition()!) }))
        .filter((o) => o.px)
        .sort((a, b) => a.px[1] - b.px[1] || a.px[0] - b.px[0]);
      for (const { d, px } of items) {
        const tw = d.tag!.offsetWidth || 80;
        const x = px[0] - tw / 2;
        const baseY = px[1] - 36;
        let y = baseY;
        while (placed.some((r) => x < r.x + r.w + 4 && r.x < x + tw + 4 && y < r.y + 24 && r.y < y + 24)) y -= 24;
        placed.push({ x, y, w: tw });
        d.tag!.style.setProperty("--dy", `${y - baseY}px`);
      }
    };
    layout();
    map.on("moveend", layout);
    return () => map.un("moveend", layout);
  }, [map, vec, open, data, lit]);

  // 고른 곳 ↔ 그 비의 관측소 점선
  const r0 = selP ? litRecs(selP, win, mm, mode)[0] ?? selP.recs.find((r) => r[w.key] === weakest(selP, w.key)) ?? selP.recs[0] : null;
  useEffect(() => {
    if (!vec || !open) return;
    const old = vec.getFeatureById("link");
    if (old) vec.removeFeature(old);
    if (!selP || !r0 || selP.nodata || !onIds.has(selP.id)) return;
    const st = data!.stations.find((s) => s.name === r0.st);
    if (!st) return;
    const ft = new Feature({ geometry: new LineString([fromLonLat([selP.lon, selP.lat]), fromLonLat([st.lon, st.lat])]) });
    ft.setId("link");
    ft.setStyle(new Style({ stroke: new Stroke({ color: "#464c53", width: 1.6, lineDash: [6, 5] }) }));
    vec.addFeature(ft);
  }, [vec, open, data, selP, r0, onIds]);

  // 열 때·기준지역을 바꿀 때 — 지도를 기준지역 행정경계로 맞추고 경계를 긋는다(막대가 아래를 가리니 아래 여백은 막대 높이만큼)
  const bar = useRef<HTMLElement>(null);
  const [outline, setOutline] = useState<VectorLayer | null>(null);
  useEffect(() => {
    if (!map || !focusN || !open) return;
    const b = baseRef.current;
    if (!b) return;
    let gone = false;
    const fallback = () => boundingExtent(data!.points.map((p) => fromLonLat([p.lon, p.lat])));
    void baseShapes(b).then((list) => {
      if (gone) return;
      const fmtG = new GeoJSON();
      const geoms = (list ?? []).map((x) => fmtG.readGeometry(x.geometry, { dataProjection: "EPSG:4326", featureProjection: "EPSG:3857" }));
      const polys = geoms.flatMap(partsOf);
      const big = Math.max(0, ...polys.map((q) => q.getArea()));
      const ext = createEmpty();
      for (const q of polys) if (q.getArea() >= big * 0.05) extendExtent(ext, q.getExtent());
      const h = bar.current?.offsetHeight ?? 260;
      map.getView().fit(isEmptyExtent(ext) ? fallback() : ext, { padding: [60, 70, h + 30, 70], maxZoom: 14, duration: 450 });
      // 시·군·구·읍·면·동이면 그 경계를 긋는다(시·도는 배경 경계로 충분)
      if (!b.sigungu || !geoms.length) return;
      const src = new VectorSource({ features: geoms.map((g) => new Feature({ geometry: g })) });
      const layer = new VectorLayer({
        source: src, zIndex: 39,
        style: new Style({ stroke: new Stroke({ color: "#256ef4", width: 2.5, lineDash: [8, 5] }), fill: new Fill({ color: "rgba(37, 110, 244, 0.04)" }) }),
      });
      map.addLayer(layer);
      setOutline(layer);
    });
    return () => {
      gone = true;
    };
  }, [map, focusN, open, data]);
  useEffect(() => {
    if (!map || !outline) return;
    return () => {
      map.removeLayer(outline);
    };
  }, [map, outline]);
  // 닫으면 경계를 거둔다
  useEffect(() => {
    if (!open) setOutline(null);
  }, [open]);
  // 새로 맞출 때 앞 경계를 거둔다
  useEffect(() => setOutline(null), [focusN]);

  // Esc — 다음 장이면 카드로, 카드면 닫기(초점이 지도·막대·패널 어디에 있어도. 안내 창이 떠 있으면 그 창이 먼저)
  const panelUp = useRef({ detail, pop: !!pop });
  panelUp.current = { detail, pop: !!pop };
  useEffect(() => {
    if (!sel) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || panelUp.current.pop) return;
      const host = panel.current?.parentElement;
      const a = document.activeElement;
      if (host && a && a !== document.body && !host.contains(a)) return;
      e.preventDefault();
      if (panelUp.current.detail != null) {
        setDetail(null);
        return;
      }
      setSel(null);
      const o = opener.current;
      opener.current = null;
      if (o?.isConnected) o.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [sel]);
  // 패널을 열거나 장을 넘기면 — 제목에 초점, 맨 위부터
  useEffect(() => {
    if (!sel) return;
    panelH.current?.focus({ preventScroll: true });
    panelB.current?.scrollTo?.(0, 0);
  }, [sel, detail]);
  // 고른 곳이 패널·막대에 가리면 지도를 옮긴다
  useEffect(() => {
    if (!map || !sel || !data) return;
    const p = data.points.find((x) => x.id === sel);
    const size = map.getSize();
    if (!p || !size) return;
    const px = map.getPixelFromCoordinate(fromLonLat([p.lon, p.lat]));
    if (!px) return;
    const right = size[0] - (panel.current ? panel.current.offsetWidth + 60 : 50) - 40;
    const bottom = size[1] - (bar.current?.offsetHeight ?? 0) - 50;
    const clamp = (v: number, lo: number, hi: number) => (hi - lo < 80 ? v : Math.min(Math.max(v, lo), hi));
    const dx = px[0] - clamp(px[0], 40, right);
    const dy = px[1] - clamp(px[1], 70, bottom);
    if (!dx && !dy) return;
    const c = map.getCoordinateFromPixel([size[0] / 2 + dx, size[1] / 2 + dy]);
    if (c) map.getView().animate({ center: c, duration: 350 });
  }, [map, sel, data]);

  /* ── [홍수위험지도 보기] — 그 시·군·구 T3Q-36 목록 → 한 건씩 EXT-01 도형(넷씩 함께) ── */
  const showFm = async (sgg: string) => {
    clearFm();
    if (!map) return;
    const n = ++fmSeq.current;
    setFm({ sgg, state: "loading", total: 0, shown: 0, grades: [] });
    try {
      const env = await fetchT3qData<{ status?: string; result?: { items?: FloodMap[] } | null }>({
        api: "T3Q-36", body: { region: { admin_code: sgg.padEnd(10, "0"), level: "SIGUNGU" }, page: 1, size: 50 },
      });
      const items = env.status === "SUCCESS" ? env.result?.items ?? [] : [];
      const fmtG = new GeoJSON();
      const feats: Feature[] = [];
      for (let i = 0; i < items.length; i += 4) {
        const part = await Promise.all(
          items.slice(i, i + 4).map((it) => {
            const id = it.spatial_object_id ?? it.flood_map_id;
            if (!id) return Promise.resolve({ it, g: null });
            return api<{ envelope?: { result?: { features?: { geometry?: unknown }[] } | null } }>("/api/t3q/geometry", {
              method: "POST", json: { items: [{ ref: id, key: "spatial_object_id", value: id }] },
            })
              .then((r) => ({ it, g: r.envelope?.result?.features?.[0]?.geometry ?? null }))
              .catch(() => ({ it, g: null }));
          }),
        );
        if (n !== fmSeq.current) return;
        for (const { it, g } of part) {
          if (!g) continue;
          const f = new Feature({ geometry: fmtG.readGeometry(g, { dataProjection: "EPSG:4326", featureProjection: "EPSG:3857" }) });
          f.set("grade", it.depth_grade?.code ?? "");
          f.set("label", it.depth_grade?.label ?? "");
          feats.push(f);
        }
      }
      if (n !== fmSeq.current) return;
      const order = ["D1", "D2", "D3", "D4", "D5"];
      feats.sort((a, b) => order.indexOf(a.get("grade")) - order.indexOf(b.get("grade")));
      const layer = new VectorLayer({
        // 가장자리 선 — 강우 번짐(같은 파랑)과 섞이지 않게
        source: new VectorSource({ features: feats }), zIndex: 38, opacity: 0.8,
        style: (f) => new Style({ fill: new Fill({ color: FMC[f.get("grade") as string] ?? "#a9c7f7" }), stroke: new Stroke({ color: "#063a74", width: 1 }) }),
      });
      map.addLayer(layer);
      fmLayer.current = layer;
      const grades = order.flatMap((c) => {
        const f = feats.find((x) => x.get("grade") === c);
        return f ? [{ code: c, label: (f.get("label") as string) || c }] : [];
      });
      setFm({ sgg, state: "ok", total: items.length, shown: feats.length, grades });
    } catch {
      if (n === fmSeq.current) setFm({ sgg, state: "error", total: 0, shown: 0, grades: [] });
    }
  };
  // 지도가 바뀌거나 사라지면 층을 거둔다
  useEffect(
    () => () => {
      if (fmLayer.current && map) map.removeLayer(fmLayer.current);
      fmLayer.current = null;
    },
    [map],
  );

  const loading = phase === "loading";
  const button = (
    <button
      ref={btn} type="button" className={`rain-btn${loading ? " is-load" : ""}`}
      aria-pressed={open} aria-busy={loading} onClick={onBtn}
    >
      {loading && <i className="rain-spin" aria-hidden="true" />}
      {loading ? "불러오는 중" : "비가 이만큼 오면"}
      {open && <span className="rain-btn-x" aria-hidden="true">×</span>}
    </button>
  );
  const popup = pop && (
    <div className="rain-pop" onKeyDown={(e) => e.key === "Escape" && closePop()}>
      <div className="rain-pop-b" role="alertdialog" aria-modal="true" aria-labelledby="rain-pop-m">
        <p className="rain-pop-m" id="rain-pop-m">{pop.m}</p>
        {pop.r && <p className="rain-pop-r">{pop.r}</p>}
        <button ref={ok} type="button" onClick={closePop}>확인</button>
      </div>
    </div>
  );
  // 홍수위험지도 범례 — 패널이 열려 있으면 ④ 안에, 닫혀 있으면 단추 아래 띠로
  const fmChip = fm && !sel && (
    <div className="rain-fm" role="status">
      <b>홍수위험지도</b>
      <FmKeys fm={fm} />
      <button type="button" aria-label="홍수위험지도 닫기" onClick={clearFm}>×</button>
    </div>
  );
  if (!open || !lit) return <>{button}{popup}</>;

  const pct = (v: number) => Math.max(0, Math.min(1, v / M)) * 100;
  const band = bandOf(w);
  const lo = Math.max(0, mm - band);
  const shown = lit.over ? `${w.cap}mm 이상` : `${Math.round(mm)}mm`;
  const [adv, warn] = w.marks;
  const stop = () => setPlaying(false);
  const changeWin = (k: RainWin) => {
    stop();
    setWin(k);
    setMm(0);
  };
  const changeMode = (m: RainMode) => {
    stop();
    setMode(m);
    setMm(0);
    prevOn.current = new Set();
  };
  // 사유재산 끄기 — 고른 곳이 사유재산뿐이면 패널을 닫는다
  const togglePrv = () => {
    if (prvOn && sel && !withoutPrv(data!.points).some((p) => p.id === sel)) closePanel();
    setPrvOn(!prvOn);
  };
  const isBand = mode === "band";
  /** 패널 다음 장 — [과거 피해 상세]로 연 기록 */
  const rec = selP && detail != null ? selP.recs[detail] ?? null : null;
  const ticks = isBand
    ? points.flatMap((p) => (p.nodata ? [] : p.recs.filter((r) => r[w.key] != null).map((r) => ({ k: `${p.id}-${r.ev}`, p, v: r[w.key]!, on: litRecs(p, win, mm, mode).includes(r) }))))
    : points.flatMap((p) => {
        const v = weakest(p, w.key);
        return p.nodata || v == null ? [] : [{ k: p.id, p, v, on: onIds.has(p.id) }];
      });

  return (
    <>
      {button}
      {popup}
      {fmChip}
      <section ref={bar} className={`rain-bar${selP ? " has-panel" : ""}`} aria-label="비가 이만큼 오면 — 강우량에 맞춘 과거 피해·119 신고">
        <header className="rain-head">
          <strong>비가 이만큼 오면</strong>
          {data!.sample && <em className="rain-tag">샘플</em>}
          <span className="rain-basis">{w.basis}</span>
          <div className="rain-seg" role="group" aria-label="강우 기준 시간">
            {WIN_ORDER.map((k) => (
              <button key={k} type="button" aria-pressed={win === k} onClick={() => changeWin(k)}>
                {WINS[k].label.replace(" 누적", "")}
              </button>
            ))}
          </div>
          <button type="button" className="rain-x" onClick={close} aria-label="닫기">×</button>
        </header>
        <div className="rain-body">
          <div className="rain-main">
            <div className="rain-row">
              <div className="rain-seg rain-vm" role="group" aria-label="막대 보기 방식">
                <button type="button" aria-pressed={!isBand} onClick={() => changeMode("cum")}>누적 보기</button>
                <button type="button" aria-pressed={isBand} onClick={() => changeMode("band")}>강우량별 보기</button>
              </div>
              <button type="button" className="rain-prv" aria-pressed={prvOn} onClick={togglePrv}>사유재산 피해 함께 보기</button>
              <button
                type="button" className="rain-play" aria-pressed={playing}
                onClick={() => { if (!playing && mm >= M) setMm(0); setPlaying((v) => !v); }}
              >
                {playing ? "멈춤" : "▶ 재생"}
              </button>
              <button type="button" className="rain-reset" onClick={() => { stop(); setMm(0); }}>처음으로</button>
              <output className="rain-now">
                {isBand && <span className="rain-band-l">{lit.over ? `${w.cap}mm 넘는 비` : `${Math.round(lo)}~${Math.round(mm)}mm 구간`}</span>}
                {w.label} <b>{lit.over ? w.cap : Math.round(mm)}</b>mm{lit.over && <strong>이상</strong>}
              </output>
            </div>
            <div className="rain-trk">
              <div className="rain-in" aria-hidden="true">
                {w.marks.map((m) => (
                  <span key={m.mm} className={`rain-mk is-${m.kind}`} style={{ left: `${pct(m.mm)}%` }}>{m.text}</span>
                ))}
                <div className="rain-rail">
                  {adv && warn && (
                    <>
                      <i className="is-adv" style={{ left: `${pct(adv.mm)}%`, width: `${pct(warn.mm) - pct(adv.mm)}%` }} />
                      <i className="is-warn" style={{ left: `${pct(warn.mm)}%`, right: 0 }} />
                    </>
                  )}
                  <i className="rain-fill" style={{ width: `${lit.over ? 100 : pct(mm)}%` }} />
                  <i className="rain-over" style={{ left: `${pct(w.cap)}%` }} />
                  {isBand && (
                    <i
                      className="rain-bandhi"
                      style={lit.over ? { left: `${pct(w.cap)}%`, right: 0 } : { left: `${pct(lo)}%`, width: `${pct(mm) - pct(lo)}%` }}
                    />
                  )}
                </div>
                {w.marks.map((m) => (
                  <span key={m.mm} className={`rain-mkl is-${m.kind}`} style={{ left: `${pct(m.mm)}%` }} />
                ))}
                <div className="rain-ticks">
                  {ticks.map(({ k, p, v, on }) => (
                    <i key={k} style={{ left: `${v > w.cap ? pct((w.cap + M) / 2) : pct(v)}%`, background: on ? colorOf(p.kind) : undefined }} />
                  ))}
                </div>
                <div className="rain-scale">
                  {w.scale.map((v) => (
                    <span key={v} style={{ left: `${pct(v)}%` }}>{v}</span>
                  ))}
                  <span style={{ left: `${pct((w.cap + M) / 2)}%` }}>그 이상</span>
                </div>
              </div>
              <input
                type="range" min={0} max={M} step={0.5} value={mm}
                onChange={(e) => { stop(); const v = Number(e.target.value); setMm(v > w.cap ? M : v); }}
                aria-label={`${w.label} 강우량(mm)`} aria-valuetext={`${w.label} ${shown}`}
              />
            </div>
            <p className="rain-sum" role="status">
              <span>{isBand ? "이 구간에서 " : ""}켜진 곳 <b>{lit.on.length}</b>곳</span>
              <span>공공시설 피해 <b>{lit.pub}</b>건</span>
              {prvOn && <span>사유재산 피해 <b>{lit.prv}</b>건</span>}
              <span>그때 119 신고 <b>{lit.reports}</b>건</span>
              <span className="rain-m">강우 자료 없는 곳 <b>{lit.noData.length}</b>곳(무채색, 늘 표시)</span>
              <span className="rain-m">빗금 = {w.label.replace(" 누적", "")} {w.cap}mm 넘는 비 · 그 비에서 피해 {lit.overCount}곳</span>
            </p>
            <p className="rain-foot">
              {isBand && `강우량별 보기 — 막대 바로 아래 ${band}mm 구간의 비에서 피해·신고가 난 곳만 켜집니다(사건마다 따로). `}
              {w.marks.length
                ? `노랑 = 호우주의보 기준부터 · 빨강 = 호우경보 기준부터(기상청 ${w.label.replace(" 누적", "")} 기준, 특보는 3시간·12시간 중 하나만 넘어도 발표)`
                : `${w.label.replace(" 누적", "")}에는 특보 기준 눈금이 없습니다(기상청 호우특보는 3시간·12시간 기준)`}
            </p>
            <p className="rain-key" aria-label="범례">
              <span><i className="k-dot" style={{ background: DAMAGE }} />공공시설 피해</span>
              {prvOn && <span><i className="k-dot is-prv" style={{ background: PRIVATE }} />사유재산 피해(리별 건수)</span>}
              <span><i className="k-dot" style={{ background: REPORT }} />119 신고</span>
              <span><i className="k-nd" />강우 자료 없음</span>
              <span><i className="k-tag">119 1건</i>그때 그 자리 신고</span>
              <span><i className="k-st" />기상관측소</span>
            </p>
          </div>
          <div className="rain-side">
            <p className="rain-side-h">켜진 곳 <small>{lit.on.length}곳 · 119 신고 {lit.reports}건</small></p>
            <ol className="rain-list">
              {lit.on.length === 0 && <li className="rain-empty">아직 켜진 곳이 없습니다. 막대를 올려 보세요.</li>}
              {lit.on.map((p) => (
                <Row key={p.id} p={p} v={shownValue(p, win, mm, mode)} isNew={lit.front.has(p.id)} isSel={sel === p.id} onPick={() => pickPoint(p.id)} />
              ))}
              {lit.noData.length > 0 && <li className="rain-sub">강우 자료 없는 곳(늘 표시)</li>}
              {lit.noData.map((p) => (
                <Row key={p.id} p={p} v={null} isNew={false} isSel={sel === p.id} onPick={() => pickPoint(p.id)} />
              ))}
            </ol>
          </div>
        </div>
      </section>
      {selP && (
        // 고른 곳 — 지도 오른쪽 슬라이드 패널(12-02 — 막대 옆 좁은 칸에서 옮김). 막대는 그대로 움직일 수 있다
        <aside ref={panel} className="rain-panel" aria-labelledby="rain-pn-t">
          <header className="rain-pn-h">
            {rec && <button type="button" className="rain-back" onClick={() => setDetail(null)} aria-label={`${selP.name} 카드로`}>‹</button>}
            <h3 id="rain-pn-t" ref={panelH} tabIndex={-1}>{rec ? "과거 피해 상세" : selP.name}</h3>
            {!rec && (
              <span className={`rain-kind ${selP.nodata ? "is-nd" : `is-${selP.kind}`}`}>
                {selP.nodata ? "강우 자료 없음" : KIND_T[selP.kind]}
              </span>
            )}
            <button type="button" className="rain-x" onClick={closePanel} aria-label="고른 곳 닫기">×</button>
          </header>
          {rec && <p className="rain-pn-sub">{selP.name} · {rec.ev}</p>}
          <div ref={panelB} className="rain-pn-b">
            {rec ? (
              <DamageDetail p={selP} r={rec} />
            ) : (
              <PointCard
                p={selP} area={data!.area} stations={data!.stations} win={win} mm={mm} mode={mode}
                fm={fm && fm.sgg === selP.emd.slice(0, 5) ? fm : null}
                onFm={() => (fm && fm.sgg === selP.emd.slice(0, 5) ? clearFm() : void showFm(selP.emd.slice(0, 5)))}
                onDetail={setDetail}
              />
            )}
          </div>
        </aside>
      )}
    </>
  );
}

/** 홍수위험지도 범례 — 등급 · 받은 건수 */
function FmKeys({ fm }: { fm: FmState }) {
  if (fm.state === "loading") return <span>불러오는 중</span>;
  if (fm.state === "error") return <span>불러오지 못했습니다</span>;
  if (fm.total === 0) return <span>이 시·군·구 자료 없음</span>;
  return (
    <>
      {fm.grades.map((g) => <span key={g.code}><i style={{ background: FMC[g.code] }} />{g.label}</span>)}
      <span className="rain-fm-n">{fm.total}건 중 {fm.shown}건 표시</span>
    </>
  );
}

function Row({ p, v, isNew, isSel, onPick }: { p: RainPoint; v: number | null; isNew: boolean; isSel: boolean; onPick: () => void }) {
  const n = reportsOf(p);
  return (
    <li>
      <button type="button" className={`rain-li${isNew ? " is-new" : ""}${isSel ? " is-sel" : ""}`} aria-current={isSel || undefined} onClick={onPick}>
        <i className={p.nodata ? "k-nd" : "k-dot"} style={p.nodata ? undefined : { background: colorOf(p.kind) }} />
        <span className="rain-li-n">{p.name}</span>
        <span className="rain-li-v">{p.nodata ? "자료 없음" : fmt(v)}</span>
        {n > 0 ? <span className="rain-li-t">119 {n}</span> : <span />}
      </button>
    </li>
  );
}

/** 아직 T3Q 에 없는 칸 */
const Wait = ({ t = "준비 중" }: { t?: string }) => <em className="rain-chip">{t}</em>;

function Step({ n, k, children }: { n: string; k: string; children: ReactNode }) {
  return (
    <div className="rain-stp">
      <i aria-hidden="true">{n}</i>
      <div>
        <b className="rain-stp-k">{k}</b>
        {children}
      </div>
    </div>
  );
}

/** 점 카드 — 회의 룰셋 단계 ①~⑤(패널 몸통) */
function PointCard({ p, area, stations, win, mm, mode, fm, onFm, onDetail }: {
  p: RainPoint; area: string; stations: RainStation[]; win: RainWin; mm: number; mode: RainMode;
  /** 이 지점 시·군·구의 홍수위험지도가 지도에 있으면 그 상태 */
  fm: FmState | null; onFm: () => void; onDetail: (i: number) => void;
}) {
  const key = WINS[win].key;
  const lr = litRecs(p, win, mm, mode);
  const r0 = lr[0] ?? p.recs.find((r) => r[key] === weakest(p, key)) ?? p.recs[0];
  const st = stations.find((s) => s.name === r0?.st);
  const emdName = p.name.split(" ")[0];
  return (
    <>
      {p.nodata && <p className="rain-why">{p.nodata}</p>}
      <Step n="①" k="지역"><p>{area} {p.name}</p></Step>
      <Step n="②" k="모니터링할 관측소">
        <p>{st ? `${st.name} 관측소 · ${st.kind}` : "—"}</p>
        {st && UNSURE_ST.includes(st.name) && <p className="rain-note">{st.name} 관측소 값은 두 질의 답이 달라 확인 필요</p>}
      </Step>
      <Step n="③" k="그 관측소의 비 기록(기후 극값)">
        <p>최대 1시간 — · 최대 24시간 — <Wait /></p>
      </Step>
      {/* ④ 정보만 — 홍수위험지도(T3Q-36)를 지도에, 위험·취약지역 지정(T3Q-05). 겹침·거리는 판단하지 않는다(12-02) */}
      <Step n="④" k="취약지역">
        <div className="rain-tags">
          <button type="button" aria-pressed={!!fm} onClick={onFm}>{fm ? "홍수위험지도 끄기" : "홍수위험지도 보기"}</button>
        </div>
        {fm && <p className="rain-fmk" role="status"><FmKeys fm={fm} /></p>}
        <RiskLine emd={p.emd} name={emdName} />
      </Step>
      <Step n="⑤" k="과거 피해·소방 신고">
        {p.recs.map((r, i) => (
          <RecBlock key={i} p={p} r={r} win={win} isLit={lr.includes(r)} onDetail={() => onDetail(i)} />
        ))}
      </Step>
    </>
  );
}

/** ④ 위험·취약지역 지정 — 그 읍·면·동(T3Q-05 RISK_AREA)에 지정된 곳의 구분별 수(지점과의 겹침은 판단하지 않음) */
function RiskLine({ emd, name }: { emd: string; name: string }) {
  const s = useT3qData<{ status?: string; result?: { total_count?: number; items?: { category?: string }[] } | null }>({
    api: "T3Q-05", body: { data_group: "RISK_AREA", region: { admin_code: emd.padEnd(10, "0"), level: "EMD" }, page: { page: 1, size: 100 } },
  });
  let body: string;
  if (s.state === "loading") body = "불러오는 중";
  else if (s.state === "error" || s.data.status !== "SUCCESS") body = "—";
  else {
    const items = s.data.result?.items ?? [];
    const by = new Map<string, number>();
    for (const it of items) if (it.category) by.set(it.category, (by.get(it.category) ?? 0) + 1);
    const total = Number(s.data.result?.total_count ?? items.length);
    body = [...by].map(([c, n]) => `${c} ${n}`).join(" · ") + (total > items.length ? ` 등 ${n0(total)}곳` : "") || "—";
  }
  return (
    <p className="rain-rk">
      <span>위험·취약지역 지정 <small>{name}</small></span>
      <b>{body}</b>
    </p>
  );
}

/** 그 기록의 119 신고 — 받기 */
function useFires(p: RainPoint, r: RainRec): { state: "none" | "loading" | "ok"; event: string | null; items: FireItem[] } {
  const [got, setGot] = useState<{ k: string; v: FireResp | null } | null>(null);
  const k = r.n119 && r.eid ? `${r.eid}|${p.emd.slice(0, 5)}` : "";
  useEffect(() => {
    if (!k) return;
    let live = true;
    void fireOf(r.eid!, p.emd.slice(0, 5)).then((v) => live && setGot({ k, v }));
    return () => {
      live = false;
    };
  }, [k, r.eid, p.emd]);
  if (!k) return { state: "none", event: null, items: [] };
  const v = got?.k === k ? got.v : fireDone.get(k);
  if (v === undefined) return { state: "loading", event: null, items: [] };
  const items = v ? firesFor(p, r, v.items) : [];
  return { state: "ok", event: items.length ? v!.event : null, items };
}

function RecBlock({ p, r, win, isLit, onDetail }: { p: RainPoint; r: RainRec; win: RainWin; isLit: boolean; onDetail: () => void }) {
  const fire = useFires(p, r);
  return (
    <div className="rain-rec">
      <p className="rain-rec-h">
        <b>{r.ev}</b>
        <span>{r.dates.join("·")}</span>
        {isLit && <em>이 비에서 켜짐</em>}
      </p>
      {r.v3 == null && r.v12 == null && r.v24 == null ? (
        <p className="rain-why">관측소 {r.st} — 그 기간 강우 자료 없음</p>
      ) : (
        <dl className="rain-nums">
          <div className={win === "3h" ? "is-cur" : ""}><dt>최대 3시간</dt><dd>{fmt(r.v3)}</dd></div>
          <div className={win === "12h" ? "is-cur" : ""}><dt>최대 12시간</dt><dd>{fmt(r.v12)}</dd></div>
          <div className={win === "24h" ? "is-cur" : ""}><dt>최대 24시간</dt><dd>{fmt(r.v24)}</dd></div>
        </dl>
      )}
      <p className="rain-rec-st">
        가까운 관측소 <b>{r.st}</b>
        {r.vt != null && <> · 재난 기간 합계 <b>{fmt(r.vt)}</b></>}
        {r.n119 > 0 && <> · 119 신고 <b className="is-119">{r.n119}건</b></>}
        {fire.event && <> · 사건 {fire.event}</>}
      </p>
      {!!r.pub?.length && (
        <p className="rain-rec-d">
          공공시설 피해 <b>{r.pub.length}건</b> — {r.pub.slice(0, 3).map((x) => x.name).join(" · ")}{r.pub.length > 3 && ` 외 ${r.pub.length - 3}건`}
        </p>
      )}
      {r.prv && <p className="rain-rec-d">사유재산 피해 <b>{r.prv.n}건</b> — {kindsT(r)}</p>}
      <div className="rain-tags">
        <button type="button" className="is-pri" onClick={onDetail}>과거 피해 상세</button>
      </div>
    </div>
  );
}

/** [과거 피해 상세] — 공공시설 피해·복구 기록(한 건씩) · 사유재산 피해(리별 건수) · 그때 119 신고(T3Q-33) · 그때 내린 비 */
function DamageDetail({ p, r }: { p: RainPoint; r: RainRec }) {
  const fire = useFires(p, r);
  const kv = (rows: [string, string][]) => (
    <dl className="rain-kv">
      {rows.map(([k, v]) => (
        <div key={k}><dt>{k}</dt><dd className={v === "—" ? "is-e" : ""}>{v}</dd></div>
      ))}
    </dl>
  );
  return (
    <>
      <p className="rain-dh">공공시설 피해·복구{!!r.pub?.length && <small>{r.pub.length}건</small>}</p>
      {r.period && <p className="rain-sub2">재난 기간 {r.period}</p>}
      {!r.pub?.length ? <p className="rain-sub2">—</p>
        : r.pub.map((x, i) => (
          <div key={`${x.id}-${i}`} className="rain-pub">
            <p className="rain-pub-h"><b>{x.name}</b><span>{x.type}</span></p>
            {kv([["피해 위치", x.addr || "—"], ["피해 내용", x.what || "—"], ["피해액", won(x.dmg)], ["복구액", won(x.fix)], ["근거 ID", x.id]])}
          </div>
        ))}
      {r.prv && (
        <>
          <p className="rain-dh">사유재산 피해<small>{r.prv.n}건</small></p>
          <p className="rain-sub2">{kindsT(r)}</p>
        </>
      )}
      <p className="rain-dh">119 신고</p>
      {r.n119 === 0 ? <p className="rain-sub2">—</p>
        : fire.state === "loading" ? <p className="rain-sub2">불러오는 중</p>
        : fire.items.length === 0 ? <p className="rain-sub2">—</p>
        : fire.items.map((f, i) => (
          <p key={f.report_record_id ?? i} className="rain-fr">
            <b>{fdt(f.reported_at)}</b> · {(f.rescue_types ?? []).join("·") || "—"}
            <br />
            {f.report_area ?? "—"}{f.scale?.label ? ` · ${f.scale.label}` : ""}
            {fire.event && <><br />사건 {fire.event}</>}
          </p>
        ))}
      <p className="rain-dh">그때 내린 비</p>
      {kv([["관측소", `${r.st} 관측소`], ["최대 3시간", fmt(r.v3)], ["최대 12시간", fmt(r.v12)], ["최대 24시간", fmt(r.v24)], ["재난 기간 합계", fmt(r.vt)]])}
    </>
  );
}
