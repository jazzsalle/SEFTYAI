"use client";
/**
 * 강우막대 「비가 이만큼 오면」 — FUN-UFR-706001~706005 · 정의서 UFR-004-002-03(김인건 서기관 제안 2026-11-25).
 * 개발서버 features/rain/components/RainBar.tsx(Leaflet)와 같은 동작·문구를 OpenLayers 로 지었다(코드는 옮기지 않음).
 *
 * 단추는 지도 오른쪽 위에 늘 있다. 누르면 지금 기준지역으로 우리 서버(/api/rain/points → T3Q-37)에 묻고, 점이 있으면 막대를 연다.
 * 전국·시·도 전체·자료 없음·오류는 안내 창으로 알린다. 요약 보기 중에는 단추를 막는다(둘 다 지도를 칠한다).
 * 열리면 지도는 답변 표식을 숨기고(MapView rainOn) 기준지역 행정경계(지도가 받아 둔 것 — adminShapes)로 맞춘다.
 * 열어 둔 채 새 답이 오거나 다른 답을 고르거나 [지도에서 보기]를 누르면 닫는다.
 * 막대 머리 [하천범람지도]·[도시침수지도]로 기준지역 시·군·구의 홍수위험지도(T3Q-36·EXT-01)를 켜고 끈다. 범례는 막대 위 한 줄.
 * 공공시설 피해의 위험지도 판정(T3Q-37 zone_overlap)은 T3Q 가 하고, 산사태위험지도 1·2급 건수는 119 이름표와 나란히 켜진다.
 * 점 카드 ① 지역 ② 관측소 ③ 그 관측소의 비 기록(T3Q-38) ④ 취약지역(위험·취약지역 지정 T3Q-05)
 * ⑤ 과거 피해·소방 신고, [과거 피해 상세]는 같은 패널 다음 장. 값은 T3Q 응답 그대로(lib/rainModel 은 견주기만).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type OlMap from "ol/Map";
import Overlay from "ol/Overlay";
import Feature from "ol/Feature";
import LineString from "ol/geom/LineString";
import VectorLayer from "ol/layer/Vector";
import VectorSource from "ol/source/Vector";
import GeoJSON from "ol/format/GeoJSON";
import { fromLonLat, transformExtent } from "ol/proj";
import { boundingExtent } from "ol/extent";
import { Fill, Stroke, Style } from "ol/style";
import { api } from "@/lib/api";
import { baseKey, baseName, baseWire, type BaseRegion } from "@/lib/baseRegion";
import { fetchT3qData, useT3qData } from "@/lib/t3qData";
import { FloodKindOrder, FloodKinds, loadFloodShapes, type FloodApiLike, type FloodKind } from "@/lib/floodMaps";
import { DepthLineColor, DepthLineWeight, FloodMapDepthColor } from "@/lib/floodDepth";
import { groupTags, tagParts, tagWidth, type TagGroup, type TagPoint } from "@/lib/tagGroups";
import {
  KindColor, KindLabel, RainWindows, WinOrder, bandWidth, barMax, fitBox, hasOwnPoint, isLsInside, litRecs, mmText, n119, nLs, nullReasonText,
  ownMarkText, periodText, precisionText, prvKindsText, reportedText, shownValue, summarize, viewPoints, weakest, wonText, zoneBadges, zoneLine,
  type ViewMode, type ViewPoint, type WinId, type ZoneBadge,
} from "@/lib/rainModel";
import type { RainPointsResult, RainPub, RainRec, RainStation } from "@/lib/rainTypes";
import { baseShapes, shapesFc } from "./adminShapes";

/**
 * 기상관측소 표식(개발서버 사용자 지시 2026-12-07) — 우량계(깔때기 + 눈금 통) 그림 · 밝은 초록(map.css .st-*).
 * 강우 점(동그라미)과 모양으로 갈리게 둥근 네모로 한다. 지도 표식과 범례가 같은 그림을 쓴다.
 */
const StationGlyph = {
  gauge: "M6 5.5h10l-3.5 4v6.5a1.5 1.5 0 0 1-3 0V9.5z",
  ticks: "M11 12h1.5M11 14.5h1.5",
};
const StationSvg =
  '<svg class="st-ic" width="22" height="22" viewBox="0 0 22 22" aria-hidden="true" focusable="false">' +
  '<rect class="st-box" x="1" y="1" width="20" height="20" rx="6"/>' +
  `<path class="st-gauge" d="${StationGlyph.gauge}"/><path class="st-ticks" d="${StationGlyph.ticks}"/></svg>`;

/** 범례의 관측소 그림 — 지도 표식(StationSvg)과 같은 그림 */
function StationMark() {
  return (
    <svg className="st-ic" width="14" height="14" viewBox="0 0 22 22" aria-hidden="true" focusable="false">
      <rect className="st-box" x={1} y={1} width={20} height={20} rx={6} />
      <path className="st-gauge" d={StationGlyph.gauge} />
      <path className="st-ticks" d={StationGlyph.ticks} />
    </svg>
  );
}

const Msg = {
  noRegion: "기준지역을 고르면 볼 수 있습니다.",
  tooWide: "시·군·구나 읍·면·동을 고르면 볼 수 있습니다.",
  tooWideWhy: "시·도 전체는 한 번에 볼 수 없습니다.",
  empty: "이 지역은 정보가 없습니다.",
  failed: "지금 정보를 불러오지 못했습니다.",
  retry: "잠시 뒤 다시 눌러 주세요.",
};

/** 재생 — 50ms 마다 막대 끝까지 220번에 나눠 올린다(시연과 같음) */
const PlayTickMs = 50;
const PlaySteps = 220;

const hexA = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

/** 막대를 연 뒤 지도를 맞출 때·묶인 이름표로 확대할 때 비우는 여백(px) — 위·오른쪽·(아래 = 막대 높이 + 70)·왼쪽 */
const padFor = (barH: number) => [60, 70, barH + 70, 70];

interface FloodState {
  state: "loading" | "ok" | "error";
  total: number;
  shown: number;
  grades: { code: string; label: string }[];
}

type FloodStates = Record<FloodKind, FloodState | null>;
const NoFlood: FloodStates = { river: null, urban: null };

/** 이름표 두 칸(119 · 산사태 1·2급)에 글자를 넣는다 — 0 인 칸은 비우고 숨긴다(map.css :empty) */
function fillTag(tag: HTMLElement, g: { ids: string[]; n: number; ls?: number }) {
  const { t119, tLs } = tagParts(g);
  const [a, b] = tag.children;
  if (a) a.textContent = t119 ?? "";
  if (b) b.textContent = tLs ?? "";
  tag.title = [t119, tLs?.replace("산사태 1·2급", "산사태위험지도 1·2급 위험구역 안 공공시설 피해")].filter(Boolean).join(" · ");
}

/** 홍수위험지도 받기 — T3Q-36 구역 목록(맨 위 page·size) · 도형은 EXT-01 flood_map_id(설명서 v0.4.7 T3Q-36 「도형은 6.2절 키 flood_map_id」) */
const floodApi: FloodApiLike = {
  floodMaps: (sgg) =>
    fetchT3qData({ api: "T3Q-36", body: { region: { admin_code: sgg.slice(0, 5).padEnd(10, "0"), level: "SIGUNGU" }, page: 1, size: 50 } }) as ReturnType<FloodApiLike["floodMaps"]>,
  floodGeometry: (id) =>
    api<{ envelope?: { result?: { features?: { geometry?: unknown }[] } | null } }>("/api/t3q/geometry", {
      method: "POST",
      json: { items: [{ ref: id, key: "flood_map_id", value: id }] },
    }).then((r) => r.envelope ?? {}),
};

interface Props {
  map: OlMap | null;
  /** 지금 기준지역(null = 전국) */
  base: BaseRegion | null;
  /** 요약 보기가 켜져 있으면 막대를 닫고 단추를 막는다 — 둘 다 지도를 칠한다 */
  disabled?: boolean;
  /** 지도가 보여 주는 답의 열쇠(lib/mapAnswerKey). 막대가 열린 동안 다른 답이 서면 닫는다 */
  answerKey?: string;
  /** [지도에서 보기]·대상 이름을 누른 횟수. 늘면 막대를 닫는다 */
  focusAt?: number;
  /**
   * 막대가 열리고 닫힐 때 — 지도가 답변 표식을 숨기고 되돌린다(정의서 UFR-004-002-03).
   * byUser 는 사람이 직접 닫은 것(직전 지도 범위로 되돌린다). 열릴 때는 지도를 맞추기 전에 부른다.
   */
  onShownChange?: (shown: boolean, byUser: boolean) => void;
}

export default function RainSlider({ map, base, disabled = false, answerKey = "", focusAt, onShownChange }: Props) {
  const [phase, setPhase] = useState<"idle" | "loading" | "open">("idle");
  const [data, setData] = useState<RainPointsResult | null>(null);
  const [pop, setPop] = useState<{ m: string; r?: string } | null>(null);
  const [winId, setWinId] = useState<WinId>("3h");
  const [mode, setMode] = useState<ViewMode>("cum");
  const [mm, setMm] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [selId, setSelId] = useState<string | null>(null);
  const [detail, setDetail] = useState<number | null>(null);
  const [showPrv, setShowPrv] = useState(false);
  const [flood, setFlood] = useState<FloodStates>(NoFlood);

  const open = phase === "open" && !!data;
  const win = RainWindows[winId];
  const max = barMax(win);

  const view = useMemo(() => (open && data ? viewPoints(data.points, showPrv, win) : []), [open, data, showPrv, win]);
  const sum = useMemo(() => (open ? summarize(view, win, mm, mode) : null), [open, view, win, mm, mode]);
  const onIds = useMemo(() => new Set(sum?.on.map((p) => p.id) ?? []), [sum]);
  const sel = view.find((p) => p.id === selId) ?? null;

  const btnRef = useRef<HTMLButtonElement>(null);
  const popBtnRef = useRef<HTMLButtonElement>(null);
  const barRef = useRef<HTMLElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const headRef = useRef<HTMLHeadingElement>(null);
  const panelBody = useRef<HTMLDivElement>(null);
  /** 패널을 닫으면 초점을 돌려줄 곳(누른 점·목록 줄) */
  const backFocus = useRef<HTMLElement | null>(null);
  const seq = useRef(0);
  const floodSeq = useRef<Record<FloodKind, number>>({ river: 0, urban: 0 });
  const floodLayer = useRef<Record<FloodKind, { map: OlMap; layer: VectorLayer } | null>>({ river: null, urban: null });

  const baseRef = useRef(base);
  baseRef.current = base;

  /** 홍수위험지도 한 구분(없으면 둘 다)을 끈다 */
  const clearFlood = useCallback((kind?: FloodKind) => {
    for (const k of kind ? [kind] : FloodKindOrder) {
      floodSeq.current[k] += 1;
      const f = floodLayer.current[k];
      if (f) f.map.removeLayer(f.layer);
      floodLayer.current[k] = null;
    }
    setFlood((f) => (kind ? { ...f, [kind]: null } : NoFlood));
  }, []);

  /** 결과가 지도에 서 있는가 — 기준지역을 바꿔 다시 받는 동안에도 참이라 답변 표식이 잠깐 나타나지 않는다 */
  const shownRef = useRef(false);
  const onShownRef = useRef(onShownChange);
  onShownRef.current = onShownChange;

  const close = useCallback(
    (byUser = false) => {
      if (shownRef.current) {
        shownRef.current = false;
        onShownRef.current?.(false, byUser);
      }
      seq.current += 1;
      setPhase("idle");
      setPlaying(false);
      setSelId(null);
      setDetail(null);
      clearFlood();
    },
    [clearFlood],
  );

  const load = useCallback(async () => {
    const b = baseRef.current;
    const wire = baseWire(b);
    const my = ++seq.current;
    if (!wire) {
      close();
      setPop({ m: Msg.noRegion });
      return;
    }
    setPhase("loading");
    setPlaying(false);
    setDetail(null);
    try {
      const res = await api<RainPointsResult>("/api/rain/points", { method: "POST", json: { base: wire } });
      if (my !== seq.current) return;
      if (res.status === "SUCCESS" && res.points.length) {
        setData(res);
        setSelId((s) => (s && res.points.some((p) => p.id === s) ? s : null));
        if (!shownRef.current) {
          shownRef.current = true;
          onShownRef.current?.(true, false);
        }
        setPhase("open");
        return;
      }
      close();
      if (res.status === "NO_REGION") setPop({ m: Msg.noRegion });
      else if (res.status === "REGION_TOO_WIDE") setPop({ m: Msg.tooWide, r: Msg.tooWideWhy });
      else if (res.status === "FAILED") setPop({ m: Msg.failed, r: Msg.retry });
      else setPop({ m: Msg.empty, r: baseName(b) });
    } catch {
      if (my !== seq.current) return;
      close();
      setPop({ m: Msg.failed, r: Msg.retry });
    }
  }, [close]);

  const onButton = () => {
    if (phase === "loading" || disabled) return;
    if (phase === "open") close(true);
    else void load();
  };

  // 기준지역을 바꾸면 그 지역으로 다시 받는다
  const regionKey = baseKey(base);
  const lastRegion = useRef(regionKey);
  useEffect(() => {
    if (lastRegion.current === regionKey) return;
    lastRegion.current = regionKey;
    if (phase !== "idle") void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regionKey]);

  useEffect(() => {
    if (disabled && phase !== "idle") close();
  }, [disabled, phase, close]);

  // 열어 둔 채 새 답이 오거나 다른 답을 골랐으면 닫고 그 답을 보여 준다. 보여 줄 답이 없는 것('')은 닫지 않는다
  const lastAnswer = useRef(answerKey);
  useEffect(() => {
    if (lastAnswer.current === answerKey) return;
    lastAnswer.current = answerKey;
    if (answerKey && shownRef.current) close();
  }, [answerKey, close]);
  const lastFocus = useRef(focusAt);
  useEffect(() => {
    if (lastFocus.current === focusAt) return;
    lastFocus.current = focusAt;
    if (focusAt !== undefined && shownRef.current) close();
  }, [focusAt, close]);

  useEffect(() => {
    if (pop) popBtnRef.current?.focus();
  }, [pop]);
  const closePop = () => {
    setPop(null);
    btnRef.current?.focus();
  };

  // 재생
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setMm((v) => {
        const next = Math.min(max, v + max / PlaySteps);
        if (next >= max) setPlaying(false);
        return next;
      });
    }, PlayTickMs);
    return () => window.clearInterval(id);
  }, [playing, max]);

  // ── 지도 점·관측소 — 오버레이(HTML) ──────────────────────────────────────
  const marks = useRef(new Map<string, { el: HTMLElement; tag: HTMLElement | null }>());
  /** 묶인 「119 신고」 이름표(머리 점 ID) → 묶인 점들의 범위(지도 좌표). 이름표를 누르면 이 범위로 확대한다 */
  const groupExtents = useRef(new Map<string, number[]>());
  const wasOn = useRef(new Set<string>());
  const lastData = useRef<RainPointsResult | null>(null);
  const [drawn, setDrawn] = useState(0);

  useEffect(() => {
    if (!map || !open || !data) return;
    const made: Overlay[] = [];
    const reg = marks.current;
    reg.clear();
    if (lastData.current !== data) {
      wasOn.current = new Set();
      lastData.current = data;
    }
    for (const p of view) {
      const el = document.createElement("div");
      el.className = `rp${p.nodata ? " is-nd" : ""}${p.kind === "prv" ? " is-prv" : ""}`;
      el.style.setProperty("--k", KindColor[p.kind]);
      el.innerHTML = '<i class="rp-blob"></i><i class="rp-rip"></i><i class="rp-rip r2"></i>'; // 고정 그림(외부 값 없음)
      const core = document.createElement("button");
      core.type = "button";
      core.className = "rp-core";
      core.setAttribute("aria-label", `${p.name} — ${p.nodata ? "강우 자료 없음" : KindLabel[p.kind]}`);
      core.addEventListener("click", () => {
        backFocus.current = core;
        setDetail(null);
        setSelId((s) => (s === p.id ? null : p.id));
      });
      const lab = document.createElement("span");
      lab.className = "rp-lab";
      lab.textContent = p.name;
      el.append(core, lab);
      let tag: HTMLElement | null = null;
      // 이름표 — 119 신고 칸과 산사태위험지도 1·2급 칸(T3Q 판정)이 나란히 붙는다. 재생할 때 함께 켜진다
      if (!p.nodata && p.recs.some((r) => n119(r) > 0 || nLs(r) > 0)) {
        tag = document.createElement("span");
        tag.className = "rp-tag";
        const t119 = document.createElement("span");
        t119.className = "rp-t119";
        const tLs = document.createElement("span");
        tLs.className = "rp-tls";
        tag.append(t119, tLs);
        // 묶인 이름표를 누르면 묶인 점들이 다 보이게 확대한다 — 마우스 지름길이다(점마다의 건수는 오른쪽 목록으로도 고른다)
        tag.addEventListener("click", () => {
          const ext = groupExtents.current.get(p.id);
          if (!ext) return;
          const v = map.getView();
          v.cancelAnimations();
          v.fit(ext, { padding: padFor(barRef.current?.offsetHeight ?? 260), maxZoom: 16, duration: 300 });
        });
        el.append(tag);
      }
      el.addEventListener("animationend", (e) => {
        if ((e.target as HTMLElement).classList.contains("r2")) el.classList.remove("go");
      });
      const ov = new Overlay({ element: el, position: fromLonLat([p.lon, p.lat]), positioning: "center-center", stopEvent: true });
      map.addOverlay(ov);
      made.push(ov);
      reg.set(p.id, { el, tag });
    }
    for (const s of data.stations) {
      const el = document.createElement("div");
      el.className = "rp-st";
      el.innerHTML = StationSvg; // 고정 그림(외부 값 없음)
      const name = document.createElement("span");
      name.textContent = `${s.name} 관측소`;
      el.append(name);
      const ov = new Overlay({ element: el, position: fromLonLat([s.lon, s.lat]), positioning: "center-center", stopEvent: false });
      map.addOverlay(ov);
      made.push(ov);
    }
    setDrawn((n) => n + 1);
    return () => {
      for (const ov of made) map.removeOverlay(ov);
      reg.clear();
    };
  }, [map, open, data, view]);

  // 막대에 맞춰 켜고 끈다 — 점을 다시 만들지 않고 이름표만 바꾼다(번지는 그림이 끊기지 않게)
  useEffect(() => {
    if (!sum) return;
    for (const [id, m] of marks.current) {
      const on = onIds.has(id);
      const tags = sum.tags.get(id) ?? 0;
      const ls = sum.lsTags.get(id) ?? 0;
      if (m.tag && (tags || ls)) fillTag(m.tag, { ids: [id], n: tags, ls });
      m.el.classList.toggle("has-tag", tags > 0 || ls > 0);
      m.el.classList.toggle("is-on", on);
      m.el.classList.toggle("is-front", sum.front.has(id));
      m.el.classList.toggle("is-sel", selId === id);
      m.el.classList.toggle("show-lab", sum.front.has(id) || selId === id);
      if (on && !wasOn.current.has(id)) {
        m.el.classList.remove("go");
        void m.el.offsetWidth;
        m.el.classList.add("go");
      }
    }
    wasOn.current = onIds;
  }, [sum, onIds, selId, drawn]);

  /*
    「119 신고 N건」 이름표 묶기(lib/tagGroups, 개발서버 사용자 지시 2026-12-07) — 쌓지 않고, 이름표가 겹칠 만큼 가까운 점은
    건수 많은 점의 이름표 하나로 묶어 「119 신고 12건 · 5곳」으로 보인다. 점은 묶지 않는다. 고른 점은 묶지 않고 제 건수를 보인다.
    확대·축소할 때마다 다시 묶는다(옮기기만 하면 점 사이 거리는 그대로라 다시 묶지 않는다).
  */
  useEffect(() => {
    if (!map || !open || !sum) return;
    const byId = new Map(view.map((p) => [p.id, p]));
    const place = () => {
      const pts: TagPoint[] = [];
      for (const id of new Set([...sum.tags.keys(), ...sum.lsTags.keys()])) {
        const p = byId.get(id);
        if (!p || id === selId || !marks.current.get(id)?.tag) continue;
        const at = map.getPixelFromCoordinate(fromLonLat([p.lon, p.lat]));
        if (!at) continue;
        const n = sum.tags.get(id) ?? 0;
        const ls = sum.lsTags.get(id) ?? 0;
        pts.push({ id, x: at[0], y: at[1], n, ls, w: tagWidth(n, ls) });
      }
      const heads = new Map<string, TagGroup>();
      const merged = new Set<string>();
      groupExtents.current.clear();
      for (const g of groupTags(pts)) {
        heads.set(g.lead, g);
        if (g.ids.length < 2) continue;
        for (const id of g.ids) if (id !== g.lead) merged.add(id);
        groupExtents.current.set(g.lead, boundingExtent(g.ids.flatMap((id) => {
          const p = byId.get(id);
          return p ? [fromLonLat([p.lon, p.lat])] : [];
        })));
      }
      for (const [id, m] of marks.current) {
        if (!m.tag) continue;
        const g = heads.get(id);
        const n = sum.tags.get(id) ?? 0;
        const ls = sum.lsTags.get(id) ?? 0;
        m.el.classList.toggle("tag-merged", merged.has(id));
        m.el.classList.toggle("tag-group", !!g && g.ids.length > 1);
        if (g) fillTag(m.tag, g);
        else if (n || ls) fillTag(m.tag, { ids: [id], n, ls });
      }
    };
    place();
    let res = map.getView().getResolution();
    const onMoveEnd = () => {
      const r = map.getView().getResolution();
      if (r === res) return;
      res = r;
      place();
    };
    map.on("moveend", onMoveEnd);
    return () => map.un("moveend", onMoveEnd);
  }, [map, open, view, sum, selId, drawn]);

  // 받은 뒤 지도를 기준지역 행정경계로 맞춘다(FUN-UFR-706001) — 아래 막대 높이만큼 비운다. 움직임 없이.
  // 경계는 지도가 받아 둔 것(adminShapes — 행정구역 이름과 같은 것), 받지 못했으면(실패·볼 수 없음) 점들의 범위로 대신한다
  const fittedFor = useRef<RainPointsResult | null>(null);
  useEffect(() => {
    if (!map || !open || !data || fittedFor.current === data) return;
    fittedFor.current = data;
    let gone = false;
    void baseShapes(baseKey(baseRef.current)).then((list) => {
      if (gone) return;
      const fit = fitBox(shapesFc(list), data.points);
      if (!fit) return;
      const [[s, w], [n, e]] = fit.box;
      const v = map.getView();
      v.cancelAnimations();
      v.fit(transformExtent([w, s, e, n], "EPSG:4326", "EPSG:3857"), { padding: padFor(barRef.current?.offsetHeight ?? 260), maxZoom: 14 });
    });
    return () => {
      gone = true;
    };
  }, [map, open, data]);
  useEffect(() => {
    if (!open) fittedFor.current = null;
  }, [open]);

  // 고른 점 ↔ 그 관측소 점선
  const selRec = sel ? pickRec(sel, winId, mm, mode) : null;
  useEffect(() => {
    if (!map || !open || !data || !sel || !selRec || sel.nodata || !onIds.has(sel.id)) return;
    const st = data.stations.find((s) => s.id === selRec.stationId);
    if (!st) return;
    const line = new Feature({ geometry: new LineString([fromLonLat([sel.lon, sel.lat]), fromLonLat([st.lon, st.lat])]) });
    line.setStyle(new Style({ stroke: new Stroke({ color: "#464c53", width: 1.6, lineDash: [6, 5] }) }));
    const layer = new VectorLayer({ source: new VectorSource({ features: [line] }), zIndex: 40 });
    map.addLayer(layer);
    return () => {
      map.removeLayer(layer);
    };
  }, [map, open, data, sel, selRec, onIds]);

  /*
    [과거 피해 상세]를 연 동안 — T3Q 가 판정한 공공시설 피해(지번 좌표)를 제 자리에 표식으로 그린다. 점은 리·동 첫 기록 좌표라
    시설 자리와 다를 수 있어 점에서 점선을 잇는다. 판정하지 않은 기록(리·동 중심점)은 그리지 않는다.
  */
  const [pickPub, setPickPub] = useState<RainPub | null>(null);
  const openRec = sel && detail != null ? (sel.recs[detail] ?? null) : null;
  useEffect(() => setPickPub(null), [openRec]);
  useEffect(() => {
    if (!map || !open || !sel || !openRec) return;
    const own = openRec.pub.filter(hasOwnPoint);
    if (!own.length) return;
    const from = fromLonLat([sel.lon, sel.lat]);
    const layer = new VectorLayer({
      source: new VectorSource({ features: own.map((x) => new Feature({ geometry: new LineString([from, fromLonLat([x.lon as number, x.lat as number])]) })) }),
      style: new Style({ stroke: new Stroke({ color: "#464c53", width: 1.2, lineDash: [3, 4] }) }),
      zIndex: 40,
    });
    map.addLayer(layer);
    const made = own.map((x) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = `rp-own${isLsInside(x) ? " is-ls" : ""}${pickPub === x ? " is-pick" : ""}`;
      el.textContent = ownMarkText(x);
      el.title = `${x.name ?? x.id} — ${zoneBadges(x).map((b) => b.text).join(", ")}`;
      el.setAttribute("aria-label", el.title);
      el.addEventListener("click", () => setPickPub(x));
      const ov = new Overlay({ element: el, position: fromLonLat([x.lon as number, x.lat as number]), positioning: "center-center", stopEvent: true });
      map.addOverlay(ov);
      return ov;
    });
    return () => {
      map.removeLayer(layer);
      for (const ov of made) map.removeOverlay(ov);
    };
  }, [map, open, sel, openRec, pickPub]);
  /** 시설 자리로 옮긴다 — 아래 막대·오른쪽 패널에 가리지 않는 칸의 가운데에 오게 */
  const showPub = (x: RainPub) => {
    setPickPub(x);
    const size = map?.getSize();
    if (!map || !size || x.lat == null || x.lon == null) return;
    const v = map.getView();
    const zoom = Math.max(v.getZoom() ?? 15, 15);
    const res = v.getResolutionForZoom(zoom);
    const barH = barRef.current?.offsetHeight ?? 260;
    const panelW = panelRef.current?.offsetWidth ?? 0;
    const want = [(size[0] - panelW - 56) / 2, Math.max(40, (size[1] - barH - 52) / 2)];
    const at = fromLonLat([x.lon, x.lat]);
    v.cancelAnimations();
    // 화면 y 는 아래로, 지도 y 는 위로 커진다
    v.animate({ center: [at[0] + (size[0] / 2 - want[0]) * res, at[1] - (size[1] / 2 - want[1]) * res], zoom, duration: 500 });
  };

  // Esc — 상세면 카드로, 카드면 패널을 닫는다. 지도를 재는 중이면 Esc 는 재기의 것이다(재기 그만두기 — useMapMeasure)
  useEffect(() => {
    if (!selId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || pop || document.querySelector(".is-measuring")) return;
      const a = document.activeElement;
      if (panelRef.current && a && a !== document.body && !panelRef.current.contains(a)) return;
      e.preventDefault();
      if (detail != null) setDetail(null);
      else closePanel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });
  // 패널을 열거나 장을 넘기면 — 제목에 초점, 맨 위부터
  useEffect(() => {
    if (!selId) return;
    headRef.current?.focus({ preventScroll: true });
    panelBody.current?.scrollTo?.(0, 0);
  }, [selId, detail]);

  const closePanel = () => {
    setSelId(null);
    setDetail(null);
    const back = backFocus.current;
    backFocus.current = null;
    if (back?.isConnected) back.focus();
  };
  const pick = (id: string) => {
    backFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setDetail(null);
    setSelId(id);
  };

  // 지도가 바뀌거나 사라지면 홍수위험지도 겹을 거둔다
  useEffect(
    () => () => {
      const layers = floodLayer.current;
      for (const k of FloodKindOrder) {
        const f = layers[k];
        if (f) f.map.removeLayer(f.layer);
        layers[k] = null;
      }
    },
    [map],
  );

  /*
    홍수위험지도 — 막대 머리 [하천범람지도]·[도시침수지도] 켜기·끄기(개발서버 사용자 지시 2026-12-19, 점 카드 ④에서 옮김).
    기준지역 시·군·구의 구역(T3Q-36)을 지도 구분(map_type)으로 나눠 도형(EXT-01)을 4개씩 그린다. 실패한 구역은 빼고 센다.
  */
  const regionSgg = regionKey.slice(0, 5);
  const showFlood = async (kind: FloodKind) => {
    clearFlood(kind);
    const sgg = regionSgg;
    if (!map || sgg.length < 5) return;
    const my = ++floodSeq.current[kind];
    const stale = () => my !== floodSeq.current[kind];
    setFlood((f) => ({ ...f, [kind]: { state: "loading", total: 0, shown: 0, grades: [] } }));
    try {
      const res = await loadFloodShapes(floodApi, sgg, { stale, types: FloodKinds[kind].types });
      if (!res) return;
      const fmt = new GeoJSON();
      const feats = res.shapes.flatMap((s) => {
        try {
          const f = new Feature({ geometry: fmt.readGeometry(s.geometry, { dataProjection: "EPSG:4326", featureProjection: "EPSG:3857" }) });
          f.set("grade", s.grade);
          return [f];
        } catch {
          return [];
        }
      });
      // 행정경계(5) 위 · 강우 점(오버레이) 아래 — 개발서버 bringToBack
      const layer = new VectorLayer({
        source: new VectorSource({ features: feats }),
        zIndex: 6,
        // 침수심 등급 색(D1 얕음 → D5 깊음)과 등급 경계 검은 선 — 지도의 침수지도 구역과 같은 표(lib/floodDepth)
        style: (f) => new Style({ fill: new Fill({ color: hexA(FloodMapDepthColor[f.get("grade") as string] ?? "#a9c7f7", 0.55) }), stroke: new Stroke({ color: DepthLineColor, width: DepthLineWeight }) }),
      });
      map.addLayer(layer);
      floodLayer.current[kind] = { map, layer };
      setFlood((f) => ({ ...f, [kind]: { state: "ok", total: res.total, shown: res.shapes.length, grades: res.grades } }));
    } catch {
      if (!stale()) setFlood((f) => ({ ...f, [kind]: { state: "error", total: 0, shown: 0, grades: [] } }));
    }
  };
  // 기준지역 시·군·구가 바뀌면 켜 둔 홍수위험지도를 끈다(다른 시·군·구의 구역이 남지 않게)
  useEffect(() => clearFlood(), [regionSgg, clearFlood]);

  const loading = phase === "loading";
  const button = (
    <button
      ref={btnRef}
      type="button"
      className={`rain-btn${loading ? " is-load" : ""}`}
      aria-pressed={open}
      aria-busy={loading}
      disabled={disabled}
      title={disabled ? "요약 보기를 끄면 쓸 수 있습니다." : undefined}
      onClick={onButton}
    >
      {loading && <i className="rain-spin" aria-hidden="true" />}
      {loading ? "불러오는 중" : "비가 이만큼 오면"}
      {open && (
        <span className="rain-btn-x" aria-hidden="true">
          ×
        </span>
      )}
    </button>
  );
  const popup = pop && (
    <div className="rain-pop" onKeyDown={(e) => e.key === "Escape" && closePop()}>
      <div className="rain-pop-b" role="alertdialog" aria-modal="true" aria-labelledby="rain-pop-m">
        <p className="rain-pop-m" id="rain-pop-m">
          {pop.m}
        </p>
        {pop.r && <p className="rain-pop-r">{pop.r}</p>}
        <button ref={popBtnRef} type="button" onClick={closePop}>
          확인
        </button>
      </div>
    </div>
  );

  if (!open || !sum || !data) {
    return (
      <>
        {button}
        {popup}
      </>
    );
  }

  const pct = (v: number) => Math.max(0, Math.min(1, v / max)) * 100;
  const band = bandWidth(win);
  const lo = Math.max(0, mm - band);
  const nowText = sum.over ? `${win.cap}mm 이상` : `${Math.round(mm)}mm`;
  const [adv, warn] = win.marks;
  const isBand = mode === "band";
  const stop = () => setPlaying(false);
  const ticks = isBand
    ? view.flatMap((p) =>
        p.nodata
          ? []
          : p.recs
              .filter((r) => r[win.key] != null)
              .map((r, i) => ({ k: `${p.id}-${i}`, p, v: r[win.key] as number, on: litRecs(p, win, mm, mode).includes(r) })),
      )
    : view.flatMap((p) => {
        const v = weakest(p.recs, win.key);
        return p.nodata || v == null ? [] : [{ k: p.id, p, v, on: onIds.has(p.id) }];
      });
  const floodOn = FloodKindOrder.filter((k) => flood[k]);

  return (
    <>
      {button}
      {popup}
      <section ref={barRef} className={`rain-bar${sel ? " has-panel" : ""}`} aria-label="비가 이만큼 오면 — 강우량에 맞춘 과거 피해·119 신고">
        <header className="rain-head">
          <strong>비가 이만큼 오면</strong>
          <span className="rain-basis">{win.basis}</span>
          <div className="rain-seg" role="group" aria-label="강우 기준 시간">
            {WinOrder.map((id) => {
              const w = RainWindows[id];
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={winId === id}
                  disabled={!w.ready}
                  onClick={() => {
                    stop();
                    setWinId(id);
                    setMm(0);
                  }}
                >
                  {w.short}
                  {!w.ready && <em className="rain-chip">준비 중</em>}
                </button>
              );
            })}
          </div>
          <div className="rain-fmt" role="group" aria-label="홍수위험지도 켜기·끄기">
            {FloodKindOrder.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={!!flood[k]}
                disabled={regionSgg.length < 5}
                title={`기준지역 시·군·구의 ${FloodKinds[k].name} ${flood[k] ? "끄기" : "켜기"}`}
                onClick={() => (flood[k] ? clearFlood(k) : void showFlood(k))}
              >
                <i className="rain-fmt-k" aria-hidden="true" />
                {FloodKinds[k].name}
              </button>
            ))}
          </div>
          <button type="button" className="rain-x" onClick={() => close(true)} aria-label="닫기">
            ×
          </button>
        </header>
        {/* 범례 — 막대 위에 한 줄로(개발서버 사용자 지시 2026-12-20). 수는 지금 막대 값 기준 */}
        <div className="rain-lg" role="group" aria-label="범례">
          <span>
            <i className="k-dot" style={{ background: KindColor.dmg }} />
            공공시설 피해
          </span>
          {showPrv && (
            <span>
              <i className="k-dot is-prv" style={{ background: KindColor.prv }} />
              사유재산 피해(리별)
            </span>
          )}
          <span>
            <i className="k-dot" style={{ background: KindColor["119"] }} />
            119 신고
          </span>
          <span>
            <i className="k-tag">119 1건</i>그때 그 자리 신고
          </span>
          <span title="산사태위험지도 1·2급 위험구역 안에 있다고 판정된 공공시설 피해">
            <i className="k-tag is-ls">산사태 1·2급 1건</i>1·2급 위험구역 안 피해
          </span>
          <span>
            <i className="k-nd" />
            강우 자료 없음 {sum.noData.length}곳
          </span>
          <span>
            <i className="k-over" />
            {win.cap}mm 넘는 비 · 피해 {sum.overCount}곳
          </span>
          <span>
            <i className="k-st">
              <StationMark />
            </i>
            기상관측소
          </span>
          {!win.marks.length && <span className="rain-m">{win.short}은 특보 기준 없음</span>}
          {floodOn.map((k) => (
            <span key={k} className="rain-fmk rain-lg-fm" title="피해 기록이 구역 안인지는 점 카드·과거 피해 상세의 판정을 따릅니다">
              <b>{FloodKinds[k].name}</b>
              <FloodKey fm={flood[k] as FloodState} />
            </span>
          ))}
        </div>

        <div className="rain-body">
          <div className="rain-main">
            <div className="rain-row">
              <div className="rain-seg rain-vm" role="group" aria-label="막대 보기 방식">
                <button
                  type="button"
                  aria-pressed={!isBand}
                  onClick={() => {
                    stop();
                    setMode("cum");
                    setMm(0);
                  }}
                >
                  누적 보기
                </button>
                <button
                  type="button"
                  aria-pressed={isBand}
                  onClick={() => {
                    stop();
                    setMode("band");
                    setMm(0);
                  }}
                >
                  강우량별 보기
                </button>
              </div>
              <button
                type="button"
                className="rain-prv"
                aria-pressed={showPrv}
                onClick={() => {
                  // 끄면 사유재산만 있던 점이 사라진다 — 그 점을 보고 있었으면 패널을 닫는다
                  if (showPrv && sel && !viewPoints(data.points, false, win).some((p) => p.id === sel.id)) closePanel();
                  setShowPrv((v) => !v);
                }}
              >
                사유재산 피해 함께 보기
              </button>
              <button
                type="button"
                className="rain-play"
                aria-pressed={playing}
                onClick={() => {
                  if (!playing && mm >= max) setMm(0);
                  setPlaying((v) => !v);
                }}
              >
                {playing ? "멈춤" : "▶ 재생"}
              </button>
              <button
                type="button"
                className="rain-reset"
                onClick={() => {
                  stop();
                  setMm(0);
                }}
              >
                처음으로
              </button>
              <output className="rain-now">
                {isBand && <span className="rain-band-l">{sum.over ? `${win.cap}mm 넘는 비` : `${Math.round(lo)}~${Math.round(mm)}mm 구간`}</span>}
                {win.label} <b>{sum.over ? win.cap : Math.round(mm)}</b>mm{sum.over && <strong>이상</strong>}
              </output>
            </div>

            <div className="rain-trk">
              <div className="rain-in" aria-hidden="true">
                {win.marks.map((m) => (
                  <span key={m.mm} className={`rain-mk is-${m.kind}`} style={{ left: `${pct(m.mm)}%` }}>
                    {m.text}
                  </span>
                ))}
                <div className="rain-rail">
                  {adv && warn && (
                    <>
                      <i className="is-adv" style={{ left: `${pct(adv.mm)}%`, width: `${pct(warn.mm) - pct(adv.mm)}%` }} />
                      <i className="is-warn" style={{ left: `${pct(warn.mm)}%`, right: 0 }} />
                    </>
                  )}
                  <i className="rain-fill" style={{ width: `${sum.over ? 100 : pct(mm)}%` }} />
                  <i className="rain-over" style={{ left: `${pct(win.cap)}%` }} />
                  {isBand && (
                    <i
                      className="rain-bandhi"
                      style={sum.over ? { left: `${pct(win.cap)}%`, right: 0 } : { left: `${pct(lo)}%`, width: `${pct(mm) - pct(lo)}%` }}
                    />
                  )}
                </div>
                {win.marks.map((m) => (
                  <span key={m.mm} className={`rain-mkl is-${m.kind}`} style={{ left: `${pct(m.mm)}%` }} />
                ))}
                <div className="rain-ticks">
                  {ticks.map((t) => (
                    <i key={t.k} style={{ left: `${t.v > win.cap ? pct((win.cap + max) / 2) : pct(t.v)}%`, background: t.on ? KindColor[t.p.kind] : undefined }} />
                  ))}
                </div>
                <div className="rain-scale">
                  {win.scale.map((s) => (
                    <span key={s} style={{ left: `${pct(s)}%` }}>
                      {s}
                    </span>
                  ))}
                  <span style={{ left: `${pct((win.cap + max) / 2)}%` }}>그 이상</span>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={max}
                step={0.5}
                value={mm}
                onChange={(e) => {
                  stop();
                  const v = Number(e.target.value);
                  setMm(v > win.cap ? max : v);
                }}
                aria-label={`${win.label} 강우량(mm)`}
                aria-valuetext={`${win.label} ${nowText}`}
              />
            </div>

            <p className="rain-sum" role="status">
              <span>
                {isBand ? "이 구간에서 " : ""}켜진 곳 <b>{sum.on.length}</b>곳
              </span>
              <span>
                공공시설 피해 <b>{sum.pub}</b>건
              </span>
              {showPrv && (
                <span>
                  사유재산 피해 <b>{sum.prv}</b>건
                </span>
              )}
              <span>
                119 신고 <b>{sum.reports}</b>건
              </span>
              <span className="rain-sum-ls" title="산사태위험지도 1·2급 위험구역 안 공공시설 피해">
                산사태 1·2급 <b>{sum.ls}</b>건
              </span>
              <span className="rain-m" title="정확한 좌표가 없어 위험지도 구역 안인지 판정하지 않은 공공시설 피해">
                위험지도 판정 불가 <b>{sum.undetermined}</b>건
              </span>
              {data.truncated && <span className="rain-m">기록이 많아 앞쪽 일부만 표시</span>}
            </p>
          </div>

          <div className="rain-side">
            <p className="rain-side-h">
              켜진 곳{" "}
              <small>
                {sum.on.length}곳 · 119 신고 {sum.reports}건
              </small>
            </p>
            <ol className="rain-list">
              {sum.on.length === 0 && <li className="rain-empty">아직 켜진 곳이 없습니다. 막대를 올려 보세요.</li>}
              {sum.on.map((p) => (
                <ListItem key={p.id} p={p} v={shownValue(p, win, mm, mode)} ls={sum.lsTags.get(p.id) ?? 0} isNew={sum.front.has(p.id)} isSel={selId === p.id} onPick={() => pick(p.id)} />
              ))}
              {sum.noData.length > 0 && <li className="rain-sub">강우 자료 없는 곳(늘 표시)</li>}
              {sum.noData.map((p) => (
                <ListItem key={p.id} p={p} v={null} isNew={false} isSel={selId === p.id} onPick={() => pick(p.id)} />
              ))}
            </ol>
          </div>
        </div>
      </section>

      {sel && (
        <aside ref={panelRef} className="rain-panel" aria-labelledby="rain-pn-t">
          <header className="rain-pn-h">
            {openRec && (
              <button type="button" className="rain-back" onClick={() => setDetail(null)} aria-label={`${sel.name} 카드로`}>
                ‹
              </button>
            )}
            <h3 id="rain-pn-t" ref={headRef} tabIndex={-1}>
              {openRec ? "과거 피해 상세" : sel.name}
            </h3>
            {!openRec && <span className={`rain-kind ${sel.nodata ? "is-nd" : `is-${sel.kind}`}`}>{sel.nodata ? "강우 자료 없음" : KindLabel[sel.kind]}</span>}
            <button type="button" className="rain-x" onClick={closePanel} aria-label="고른 곳 닫기">
              ×
            </button>
          </header>
          {openRec && (
            <p className="rain-pn-sub">
              {sel.name} · {openRec.event}
            </p>
          )}
          <div ref={panelBody} className="rain-pn-b">
            {openRec ? (
              <Detail r={openRec} pick={pickPub} onPick={showPub} />
            ) : (
              <Card p={sel} stations={data.stations} winId={winId} mm={mm} mode={mode} onDetail={setDetail} />
            )}
          </div>
        </aside>
      )}
    </>
  );
}

/** 패널이 보일 기록 — 지금 켜진 것 중 첫째, 없으면 가장 약한 비의 기록 */
function pickRec(p: ViewPoint, winId: WinId, mm: number, mode: ViewMode): RainRec | null {
  const win = RainWindows[winId];
  const w = weakest(p.recs, win.key);
  return litRecs(p, win, mm, mode)[0] ?? p.recs.find((r) => r[win.key] === w) ?? p.recs[0] ?? null;
}

function ListItem({ p, v, ls = 0, isNew, isSel, onPick }: { p: ViewPoint; v: number | null; ls?: number; isNew: boolean; isSel: boolean; onPick: () => void }) {
  const fires = p.recs.reduce((s, r) => s + n119(r), 0);
  return (
    <li>
      <button type="button" className={`rain-li${isNew ? " is-new" : ""}${isSel ? " is-sel" : ""}`} aria-current={isSel || undefined} onClick={onPick}>
        <i className={p.nodata ? "k-nd" : "k-dot"} style={p.nodata ? undefined : { background: KindColor[p.kind] }} />
        <span className="rain-li-n">{p.name}</span>
        <span className="rain-li-v">{p.nodata ? "자료 없음" : mmText(v)}</span>
        <span className="rain-li-ts">
          {fires > 0 && <span className="rain-li-t">119 {fires}</span>}
          {ls > 0 && (
            <span className="rain-li-t is-ls" title={`산사태위험지도 1·2급 위험구역 안 공공시설 피해 ${ls}건`}>
              1·2급 {ls}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

function FloodKey({ fm }: { fm: FloodState }) {
  if (fm.state === "loading") return <span>불러오는 중</span>;
  if (fm.state === "error") return <span>불러오지 못했습니다</span>;
  if (fm.total === 0) return <span>이 시·군·구 자료 없음</span>;
  return (
    <>
      {fm.grades.map((g) => (
        <span key={g.code}>
          <i className="rain-fm-k" style={{ background: FloodMapDepthColor[g.code] }} />
          {g.label}
        </span>
      ))}
      <span className="rain-fm-n">
        {fm.total}건 중 {fm.shown}건 표시
      </span>
    </>
  );
}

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

const kindKo = (k?: string | null) => (k === "ASOS" ? "종관" : k === "AWS" ? "방재" : (k ?? ""));

/** 점 카드(FUN-UFR-706004) — ① 지역 ② 관측소 ③ 관측소 강우 기록 ④ 취약지역 ⑤ 과거 피해·소방 신고 */
function Card({ p, stations, winId, mm, mode, onDetail }: {
  p: ViewPoint;
  stations: RainStation[];
  winId: WinId;
  mm: number;
  mode: ViewMode;
  onDetail: (i: number) => void;
}) {
  const win = RainWindows[winId];
  const lit = litRecs(p, win, mm, mode);
  const rec = pickRec(p, winId, mm, mode);
  const st = stations.find((s) => s.id === rec?.stationId);
  return (
    <>
      {p.nodata && <p className="rain-why">{p.nodata}</p>}
      <Step n="①" k="지역">
        <p>{p.fullName}</p>
        {p.precision === "dong_center" && <p className="rain-note">위치는 리·동 중심점입니다 — 정확한 피해 지점이 아닙니다.</p>}
      </Step>
      <Step n="②" k="모니터링할 관측소">
        <p>{st ? `${st.name} 관측소 · ${kindKo(st.kind)}` : rec?.station ? `${rec.station} 관측소` : "—"}</p>
      </Step>
      <Step n="③" k="그 관측소의 비 기록">
        <Extremes stationId={rec?.stationId ?? null} />
      </Step>
      <Step n="④" k="취약지역">
        <RiskAreas emd={p.id} />
      </Step>
      <Step n="⑤" k="과거 피해·소방 신고">
        {p.recs.map((r, i) => (
          <Rec key={`${r.eventId ?? r.event}-${i}`} r={r} winId={winId} isLit={lit.includes(r)} onDetail={() => onDetail(i)} />
        ))}
      </Step>
    </>
  );
}

const dayText = (s?: string | null) => {
  const m = s?.match(/^(\d{4})-(\d\d)-(\d\d)/);
  return m ? `${+m[1]}.${+m[2]}.${+m[3]}.` : "";
};

/** T3Q-38 관측소 강우 극값 한 줄 — 보유 자료 안의 최댓값(기상청 공식 극값 아님) */
interface RainExtreme {
  station_id: string;
  max_1h?: { value_mm?: number | null; on?: string | null } | null;
  max_day?: { value_mm?: number | null; on?: string | null } | null;
  max_24h?: { value_mm?: number | null; ended_at?: string | null } | null;
  data_period?: { from?: string | null; to?: string | null } | null;
}

/** ③ — T3Q-38. 기상청 공식 기후 극값이 아니라 T3Q 보유 자료 안의 최댓값이라 자료 기간과 함께 적는다. 같은 관측소는 다시 묻지 않는다(lib/t3qData) */
function Extremes({ stationId }: { stationId: string | null }) {
  const got = useT3qData<{ status?: string; result?: { items?: RainExtreme[] } | null }>(stationId ? { api: "T3Q-38", query: { station_ids: stationId } } : null);
  if (!stationId) return <p>—</p>;
  if (got.state === "loading") return <p className="rain-sub2">불러오는 중</p>;
  const e = got.state === "ok" && got.data.status === "SUCCESS" ? (got.data.result?.items?.find((x) => x.station_id === stationId) ?? null) : null;
  if (!e) return <p>—</p>;
  const one = (label: string, v?: number | null, on?: string | null) => `${label} ${mmText(v)}${on ? `(${dayText(on)})` : ""}`;
  return (
    <>
      <p>
        {one("최대 1시간", e.max_1h?.value_mm, e.max_1h?.on)} · {one("최대 일강수", e.max_day?.value_mm, e.max_day?.on)} ·{" "}
        {one("최대 24시간", e.max_24h?.value_mm, e.max_24h?.ended_at)}
      </p>
      <p className="rain-note">
        보유 자료
        {e.data_period?.from ? `(${dayText(e.data_period.from)}~${dayText(e.data_period.to)})` : ""} 안의 최댓값 — 기상청 공식 기후 극값이 아닙니다.
      </p>
    </>
  );
}

/** ④ 읍·면·동에 지정된 위험·취약지역 구분별 수(T3Q-05 RISK_AREA). 기록 위치가 그 안인지는 판단하지 않는다 */
function RiskAreas({ emd }: { emd: string }) {
  const code = emd.slice(0, 8);
  const got = useT3qData<{ status?: string; result?: { total_count?: number; items?: { category?: string | null }[] } | null }>({
    api: "T3Q-05",
    body: { data_group: "RISK_AREA", region: { admin_code: code.padEnd(10, "0"), level: "EMD" }, page: { page: 1, size: 100 } },
  });
  let text: string | null = null;
  if (got.state === "ok") {
    const env = got.data;
    if (env.status === "NO_RESULT") text = "—";
    else if (env.status === "SUCCESS") {
      const items = env.result?.items ?? [];
      const by = new Map<string, number>();
      for (const it of items) if (it.category) by.set(it.category, (by.get(it.category) ?? 0) + 1);
      const total = Number(env.result?.total_count ?? items.length);
      const list = [...by].map(([c, n]) => `${c} ${n}`).join(" · ");
      text = (list || "—") + (total > items.length ? ` 등 ${total.toLocaleString("ko-KR")}곳` : "");
    }
  }
  return (
    <p className="rain-rk">
      <span>위험·취약지역 지정(이 읍·면·동)</span>
      <b>{got.state === "loading" ? "불러오는 중" : (text ?? "—")}</b>
    </p>
  );
}

function Rec({ r, winId, isLit, onDetail }: { r: RainRec; winId: WinId; isLit: boolean; onDetail: () => void }) {
  const fires = n119(r);
  const noRain = r.v1 == null && r.v3 == null && r.v12 == null && r.v24 == null;
  const zl = zoneLine(r);
  return (
    <div className="rain-rec">
      <p className="rain-rec-h">
        <b>{r.event}</b>
        <span>{periodText(r)}</span>
        {isLit && <em>이 비에서 켜짐</em>}
      </p>
      {noRain ? (
        <p className="rain-why">{nullReasonText(r)}</p>
      ) : (
        <dl className="rain-nums">
          <div className={winId === "1h" ? "is-cur" : ""}>
            <dt>최대 1시간</dt>
            <dd>{mmText(r.v1)}</dd>
          </div>
          <div className={winId === "3h" ? "is-cur" : ""}>
            <dt>최대 3시간</dt>
            <dd>{mmText(r.v3)}</dd>
          </div>
          <div className={winId === "12h" ? "is-cur" : ""}>
            <dt>최대 12시간</dt>
            <dd>{mmText(r.v12)}</dd>
          </div>
          <div className={winId === "24h" ? "is-cur" : ""}>
            <dt>최대 24시간</dt>
            <dd>{mmText(r.v24)}</dd>
          </div>
        </dl>
      )}
      <p className="rain-rec-st">
        가까운 관측소 <b>{r.station ?? "—"}</b>
        {r.total != null && (
          <>
            {" "}
            · 재난 기간 합계 <b>{mmText(r.total)}</b>
          </>
        )}
        {fires > 0 && (
          <>
            {" "}
            · 119 신고 <b className="is-119">{fires}건</b>
          </>
        )}
      </p>
      {r.pub.length > 0 && (
        <p className="rain-rec-d">
          공공시설 피해 <b>{r.pub.length}건</b> — {r.pub.slice(0, 3).map((x) => x.name ?? x.id).join(" · ")}
          {r.pub.length > 3 && ` 외 ${r.pub.length - 3}건`}
        </p>
      )}
      {zl.length > 0 && <ZoneBadgeLine label="위험지도" items={zl} />}
      {r.prv && (
        <p className="rain-rec-d">
          사유재산 피해 <b>{r.prv.n}건</b> — {prvKindsText(r)}
        </p>
      )}
      <div className="rain-tags">
        <button type="button" className="is-pri" onClick={onDetail}>
          과거 피해 상세
        </button>
      </div>
    </div>
  );
}

function Kv({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="rain-kv">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd className={v === "—" ? "is-e" : ""}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 위험지도 판정 배지 줄(T3Q zone_overlap 그대로). 까닭(reason)은 배지 title 로 */
function ZoneBadgeLine({ label, items }: { label?: string; items: ZoneBadge[] }) {
  return (
    <p className="rain-zb" aria-label={label ? `${label} 판정` : "위험지도 판정"}>
      {label && <span className="rain-zb-l">{label}</span>}
      {items.map((b) => (
        <span key={b.text} className={`rain-zb-i is-${b.tone}`} title={b.why}>
          {b.text}
        </span>
      ))}
    </p>
  );
}

/** [과거 피해 상세](FUN-UFR-706005) — 값은 T3Q 응답 그대로, 없는 값은 「—」. 119 신고는 신고 시각·구조 유형만 */
function Detail({ r, pick, onPick }: { r: RainRec; pick: RainPub | null; onPick: (x: RainPub) => void }) {
  const period = periodText(r);
  return (
    <>
      <p className="rain-dh">공공시설 피해·복구{r.pub.length > 0 && <small>{r.pub.length}건</small>}</p>
      {period && <p className="rain-sub2">재난 기간 {period}</p>}
      {r.pub.length ? (
        r.pub.map((x, i) => (
          <div key={`${x.id}-${i}`} className={`rain-pub${pick === x ? " is-pick" : ""}${isLsInside(x) ? " is-ls" : ""}`}>
            <p className="rain-pub-h">
              <b>{x.name ?? "—"}</b>
              <span>{[x.type, x.damageClass].filter(Boolean).join(" · ")}</span>
            </p>
            {x.zone && <ZoneBadgeLine items={zoneBadges(x)} />}
            <Kv
              rows={[
                ["피해 위치", x.addr || "—"],
                ["위치 기준", precisionText(x.precision)],
                ["피해 내용", x.what || "—"],
                ["피해일", x.damagedOn ? dayText(x.damagedOn) : "—"],
                ["피해액", wonText(x.dmg)],
                ["복구액", wonText(x.fix)],
                ["근거 ID", x.id],
              ]}
            />
            {hasOwnPoint(x) && (
              <button type="button" className="rain-lnk" aria-pressed={pick === x} onClick={() => onPick(x)}>
                지도에서 이 시설 자리 보기
              </button>
            )}
          </div>
        ))
      ) : (
        <p className="rain-sub2">—</p>
      )}
      {r.prv && (
        <>
          <p className="rain-dh">
            사유재산 피해<small>{r.prv.n}건</small>
          </p>
          <p className="rain-sub2">{prvKindsText(r)}</p>
        </>
      )}
      <p className="rain-dh">119 신고{r.fire.length > 0 && <small>{r.fire.length}건</small>}</p>
      {r.fire.length === 0 ? (
        <p className="rain-sub2">—</p>
      ) : (
        r.fire.map((f) => (
          <p key={f.id} className="rain-fr">
            <b>{reportedText(f.reportedAt)}</b> · {f.rescueType ?? "—"}
          </p>
        ))
      )}
      <p className="rain-dh">그때 내린 비</p>
      <Kv
        rows={[
          ["관측소", r.station ? `${r.station} 관측소` : "—"],
          ["최대 1시간", mmText(r.v1)],
          ["최대 3시간", mmText(r.v3)],
          ["최대 12시간", mmText(r.v12)],
          ["최대 24시간", mmText(r.v24)],
          ["재난 기간 합계", mmText(r.total)],
        ]}
      />
      {r.v1 == null && r.v3 == null && r.v12 == null && r.v24 == null && <p className="rain-why">{nullReasonText(r)}</p>}
    </>
  );
}
