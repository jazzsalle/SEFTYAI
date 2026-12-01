"use client";
/**
 * 「비가 이만큼 오면」 — 지도 위 강우 막대(김인건 서기관 제안 2026-11-25, 11-30 재기획 · 샘플).
 *
 * 누적 강우 막대를 올리면 그 비보다 적게 왔을 때도 피해·119 신고가 났던 곳이 지도에서 물방울처럼 번지며 켜진다.
 * 3시간·12시간·호우 기간 누적 탭, 막대 위 호우주의보·경보 눈금, 끝 「그 이상」 칸. 한 곳에 기록이 여럿이면 가장 약한 비에서 켜진다.
 * 강우 자료가 없는 곳은 막대와 상관없이 무채색으로 늘 보이고, 그때 119 신고는 그 자리에 「119 신고 n건」 태그로 붙는다.
 * 데이터는 lib/rainMatch 샘플(영천) — T3Q 지점 목록 API 회신 뒤 바꾼다.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type OlMap from "ol/Map";
import Overlay from "ol/Overlay";
import Feature from "ol/Feature";
import Point from "ol/geom/Point";
import LineString from "ol/geom/LineString";
import VectorLayer from "ol/layer/Vector";
import VectorSource from "ol/source/Vector";
import { fromLonLat } from "ol/proj";
import { boundingExtent } from "ol/extent";
import { Fill, RegularShape, Stroke, Style, Text } from "ol/style";
import { scaledPx } from "@/lib/fontScale";
import { WINS, WIN_ORDER, litAt, rainSampleFor, reportsOf, weakest, winMax, type RainPoint, type RainWin } from "@/lib/rainMatch";

/** 119 신고 = 파랑, 피해 = 갈색, 자료 없음 = 무채색(그래프 빨강 금지 — 경보 눈금만 빨강) */
const REPORT = "#256ef4";
const DAMAGE = "#8a5a2b";
const STEP_MS = 50;
const STEPS = 220;

type Dot = { el: HTMLDivElement; tag: HTMLSpanElement | null; ov: Overlay; p: RainPoint };

const fmt = (v: number | null) => (v == null ? "—" : `${v}mm`);

export default function RainSlider({ map, region }: { map: OlMap | null; region: string }) {
  const sample = rainSampleFor(region);
  const [open, setOpen] = useState(false);
  const [win, setWin] = useState<RainWin>("3h");
  const [mm, setMm] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const w = WINS[win];
  const M = winMax(w);
  const lit = useMemo(() => (sample ? litAt(sample.points, win, mm) : null), [sample, win, mm]);
  const onIds = useMemo(() => new Set(lit?.on.map((p) => p.id) ?? []), [lit]);
  const selP = sample?.points.find((p) => p.id === sel) ?? null;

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
  const [vec, setVec] = useState<VectorSource | null>(null);
  useEffect(() => {
    if (!map || !open || !sample) return;
    const made = dots.current;
    prevOn.current = new Set();
    for (const p of sample.points) {
      const el = document.createElement("div");
      el.className = `rp${p.nodata ? " is-nd" : ""}${p.level === "읍면" ? " is-area" : ""}`;
      el.style.setProperty("--k", p.kind === "119" ? REPORT : DAMAGE);
      el.innerHTML = '<i class="rp-blob"></i><i class="rp-rip"></i><i class="rp-rip r2"></i>';
      const core = document.createElement("button");
      core.type = "button";
      core.className = "rp-core";
      core.setAttribute("aria-label", `${p.name}${p.nodata ? " — 강우 자료 없음" : p.kind === "119" ? " — 119 신고" : " — 피해"}`);
      core.addEventListener("click", () => setSel((s) => (s === p.id ? null : p.id)));
      const lab = document.createElement("span");
      lab.className = "rp-lab";
      lab.textContent = p.name;
      el.append(core, lab);
      let tag: HTMLSpanElement | null = null;
      const n = reportsOf(p);
      if (n) {
        tag = document.createElement("span");
        tag.className = "rp-tag";
        tag.textContent = `119 신고 ${n}건`;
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
    for (const s of sample.stations) {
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
  }, [map, open, sample]);

  // 켜기 — 새로 켜진 곳은 물결을 한 번
  useEffect(() => {
    if (!lit) return;
    for (const d of dots.current.values()) {
      const on = onIds.has(d.p.id);
      const front = lit.front.has(d.p.id);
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
    if (!map || !vec || !sample) return;
    const layout = () => {
      const placed: { x: number; y: number; w: number }[] = sample.stations.flatMap((s) => {
        const px = map.getPixelFromCoordinate(fromLonLat([s.lon, s.lat]));
        return px ? [{ x: px[0] - 10, y: px[1] - 10, w: 90 }] : [];
      });
      const items = [...dots.current.values()]
        .filter((d) => d.tag && (onIds.has(d.p.id) || d.p.nodata))
        .map((d) => ({ d, px: map.getPixelFromCoordinate(d.ov.getPosition()!) }))
        .filter((o) => o.px)
        .sort((a, b) => a.px[1] - b.px[1] || a.px[0] - b.px[0]);
      for (const { d, px } of items) {
        const tw = d.tag!.offsetWidth || 80;
        const x = px[0] - tw / 2;
        const base = px[1] - 36;
        let y = base;
        while (placed.some((r) => x < r.x + r.w + 4 && r.x < x + tw + 4 && y < r.y + 24 && r.y < y + 24)) y -= 24;
        placed.push({ x, y, w: tw });
        d.tag!.style.setProperty("--dy", `${y - base}px`);
      }
    };
    layout();
    map.on("moveend", layout);
    return () => map.un("moveend", layout);
  }, [map, vec, sample, onIds]);

  // 고른 곳 ↔ 그 비의 관측소 점선
  useEffect(() => {
    if (!vec || !sample) return;
    const old = vec.getFeatureById("link");
    if (old) vec.removeFeature(old);
    if (!selP || selP.nodata || !onIds.has(selP.id)) return;
    const cur = weakest(selP, w.key);
    const rec = selP.recs.find((r) => r[w.key] === cur) ?? selP.recs[0];
    const st = sample.stations.find((s) => s.name === rec.st);
    if (!st) return;
    const ft = new Feature({ geometry: new LineString([fromLonLat([selP.lon, selP.lat]), fromLonLat([st.lon, st.lat])]) });
    ft.setId("link");
    ft.setStyle(new Style({ stroke: new Stroke({ color: "#464c53", width: 1.6, lineDash: [6, 5] }) }));
    vec.addFeature(ft);
  }, [vec, sample, selP, onIds, w.key]);

  // 처음 열 때 점 전체가 보이게 — 막대가 아래를 가리니 아래 여백은 막대 높이만큼
  const bar = useRef<HTMLElement>(null);
  const fitted = useRef(false);
  useEffect(() => {
    if (!open) {
      fitted.current = false;
      return;
    }
    if (!map || !sample || fitted.current) return;
    fitted.current = true;
    const ext = boundingExtent(sample.points.map((p) => fromLonLat([p.lon, p.lat])));
    const h = bar.current?.offsetHeight ?? 260;
    map.getView().fit(ext, { padding: [60, 70, h + 30, 70], maxZoom: 13, duration: 300 });
  }, [map, open, sample]);

  if (!sample || !lit) return null;
  if (!open)
    return (
      <button type="button" className="rain-open" onClick={() => setOpen(true)}>
        비가 이만큼 오면
      </button>
    );

  const pct = (v: number) => Math.max(0, Math.min(1, v / M)) * 100;
  const shown = lit.over ? `${w.cap}mm 이상` : `${Math.round(mm)}mm`;
  const [adv, warn] = w.marks;
  const stop = () => setPlaying(false);
  const changeWin = (k: RainWin) => {
    stop();
    setWin(k);
    setMm(0);
  };

  return (
    <section ref={bar} className="rain-bar" aria-label="비가 이만큼 오면 — 강우량에 맞춘 과거 피해·119 신고">
      <header className="rain-head">
        <strong>비가 이만큼 오면</strong>
        <em className="rain-tag">샘플</em>
        <span className="rain-basis">{w.basis}</span>
        <div className="rain-seg" role="group" aria-label="강우 기준 시간">
          {WIN_ORDER.map((k) => (
            <button key={k} type="button" aria-pressed={win === k} onClick={() => changeWin(k)}>
              {k === "tot" ? "호우 기간 누적" : WINS[k].label.replace(" 누적", "")}
            </button>
          ))}
        </div>
        <button type="button" className="rain-x" onClick={() => { setOpen(false); stop(); setSel(null); }} aria-label="닫기">×</button>
      </header>
      <div className="rain-body">
        <div className="rain-main">
          <div className="rain-row">
            <button
              type="button" className="rain-play" aria-pressed={playing}
              onClick={() => { if (!playing && mm >= M) setMm(0); setPlaying((v) => !v); }}
            >
              {playing ? "멈춤" : "▶ 비 올리기"}
            </button>
            <button type="button" className="rain-reset" onClick={() => { stop(); setMm(0); }}>처음으로</button>
            <output className="rain-now">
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
              </div>
              {w.marks.map((m) => (
                <span key={m.mm} className={`rain-mkl is-${m.kind}`} style={{ left: `${pct(m.mm)}%` }} />
              ))}
              <div className="rain-ticks">
                {sample.points.map((p) => {
                  const v = weakest(p, w.key);
                  if (p.nodata || v == null) return null;
                  const on = onIds.has(p.id);
                  return <i key={p.id} style={{ left: `${v > w.cap ? pct((w.cap + M) / 2) : pct(v)}%`, background: on ? (p.kind === "119" ? REPORT : DAMAGE) : undefined }} />;
                })}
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
            <span>켜진 곳 <b>{lit.on.length}</b>곳</span>
            <span>그때 119 신고 <b>{lit.reports}</b>건</span>
            <span className="rain-m">강우 자료 없는 곳 <b>{lit.noData.length}</b>곳(무채색, 늘 표시)</span>
            <span className="rain-m">빗금 = {w.label.replace(" 누적", "")} {w.cap}mm 넘는 비 · 그 비에서 피해 {lit.overCount}곳</span>
          </p>
          <p className="rain-foot">
            {w.marks.length
              ? `노랑 = 호우주의보 기준부터 · 빨강 = 호우경보 기준부터(기상청 ${w.label.replace(" 누적", "")} 기준, 특보는 3시간·12시간 중 하나만 넘어도 발표)`
              : "호우 기간 누적에는 특보 기준 눈금이 없습니다(기상청 특보는 3시간·12시간 기준)"}
          </p>
          <p className="rain-key" aria-label="범례">
            <span><i className="k-dot" style={{ background: DAMAGE }} />피해</span>
            <span><i className="k-dot" style={{ background: REPORT }} />119 신고</span>
            <span><i className="k-nd" />강우 자료 없음</span>
            <span><i className="k-tag">119 1건</i>그때 그 자리 신고</span>
            <span><i className="k-st" />기상관측소</span>
          </p>
        </div>
        <div className="rain-side">
          {selP ? <Picked p={selP} win={win} onBack={() => setSel(null)} /> : (
            <>
              <p className="rain-side-h">켜진 곳 <small>{lit.on.length}곳 · 119 신고 {lit.reports}건</small></p>
              <ol className="rain-list">
                {lit.on.length === 0 && <li className="rain-empty">아직 켜진 곳이 없습니다. 막대를 올려 보세요.</li>}
                {lit.on.map((p) => (
                  <Row key={p.id} p={p} v={weakest(p, w.key)} isNew={lit.front.has(p.id)} onPick={() => setSel(p.id)} />
                ))}
                <li className="rain-sub">강우 자료 없는 곳(늘 표시)</li>
                {lit.noData.map((p) => (
                  <Row key={p.id} p={p} v={null} isNew={false} onPick={() => setSel(p.id)} />
                ))}
              </ol>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function Row({ p, v, isNew, onPick }: { p: RainPoint; v: number | null; isNew: boolean; onPick: () => void }) {
  const n = reportsOf(p);
  return (
    <li>
      <button type="button" className={`rain-li${isNew ? " is-new" : ""}`} onClick={onPick}>
        <i className={p.nodata ? "k-nd" : "k-dot"} style={p.nodata ? undefined : { background: p.kind === "119" ? REPORT : DAMAGE }} />
        <span className="rain-li-n">{p.name}</span>
        <span className="rain-li-v">{p.nodata ? "자료 없음" : fmt(v)}</span>
        {n > 0 ? <span className="rain-li-t">119 {n}</span> : <span />}
      </button>
    </li>
  );
}

function Picked({ p, win, onBack }: { p: RainPoint; win: RainWin; onBack: () => void }) {
  const key = WINS[win].key;
  const cur = weakest(p, key);
  return (
    <div className="rain-pick">
      <p className="rain-pick-h">
        <button type="button" className="rain-back" onClick={onBack} aria-label="켜진 곳 목록으로">‹</button>
        <b>{p.name}</b>
        <span className={`rain-kind ${p.nodata ? "is-nd" : p.kind === "119" ? "is-119" : "is-dmg"}`}>{p.nodata ? "강우 자료 없음" : p.kind === "119" ? "119 신고" : "피해"}</span>
      </p>
      {p.nodata && <p className="rain-why">{p.nodata}</p>}
      {p.recs.map((r, i) => {
        const isLit = !p.nodata && r[key] != null && r[key] === cur;
        return (
          <div key={i} className="rain-rec">
            <p className="rain-rec-h">
              <b>{r.ev}</b>
              <span>{r.dates.join("·")}</span>
              {isLit && <em>이 비에서 켜짐</em>}
            </p>
            {r.v3 == null && r.v12 == null ? (
              <p className="rain-why">관측소 {r.st} — 그 기간 강우 자료 없음</p>
            ) : (
              <>
                <dl className="rain-nums">
                  <div className={win === "3h" ? "is-cur" : ""}><dt>최대 3시간</dt><dd>{fmt(r.v3)}</dd></div>
                  <div className={win === "12h" ? "is-cur" : ""}><dt>최대 12시간</dt><dd>{fmt(r.v12)}</dd></div>
                  <div className={win === "tot" ? "is-cur" : ""}><dt>호우 기간 누적</dt><dd>{fmt(r.vt)}</dd></div>
                </dl>
                <p className="rain-rec-st">
                  가까운 관측소 <b>{r.st}</b>
                  {r.n119 > 0 && <> · 119 신고 <b className="is-119">{r.n119}건</b></>}
                </p>
                {r.st !== "영천" && <p className="rain-note">{r.st} 관측소 값은 두 질의 답이 달라 확인 필요</p>}
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
