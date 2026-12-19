"use client";
/**
 * 지도 위 범례 카드 — 종류마다 기호 · 이름 · 지도에 그린 곳 수, 누르면 그 종류만 보기(거르기).
 *
 * - 곳 수는 지도에 그린 대상(features)을 범례 항목별로 센 것 — 답의 값이 아니라 범례 표시다(「지도 표시 n곳」).
 * - 세부 종류(지하차도·캠핑장 …)는 T3Q 분류(category)로만 묶는다. 설명 문장은 두지 않는다.
 * - 좁은 지도(휴대폰)에서는 접힌 채로 시작 — 접으면 기호와 곳 수만 한 줄로.
 */
import "./map.css";
import { useMemo, useRef, useState, type CSSProperties } from "react";
import type { MapFeature } from "./MapView";
import {
  LEGEND, filterKey, isApproxPrecision, isRangePrecision, lookOf, markerRefOf, shade, splitFilter, targetTotal,
  type LegendEntry, type SubKind,
} from "./mapStyle";
import { iconUrl, markerUrl } from "./markerArt";
import type { DepthKey } from "@/lib/floodDepth";

type Kinds = { point: boolean; line: boolean; area: boolean };

function collectKinds(g: unknown, k: Kinds): void {
  if (!g || typeof g !== "object") return;
  const t = (g as { type?: unknown }).type;
  if (typeof t !== "string") return;
  if (t === "GeometryCollection") {
    const parts = (g as { geometries?: unknown }).geometries;
    if (Array.isArray(parts)) parts.forEach((x) => collectKinds(x, k));
  } else if (t.endsWith("Point")) k.point = true;
  else if (t.endsWith("LineString")) k.line = true;
  else if (t.endsWith("Polygon")) k.area = true;
}

/** 질의 위치를 보이는 표식 — 답의 대상이 아니다(mapStyle targetTotal 과 같은 것) */
const PLACE_MARKS: ReadonlySet<string> = new Set(["region", "point"]);

interface Group {
  entry: LegendEntry;
  n: number;
  kinds: Kinds;
  /** 세부 종류별 곳 수 — 키 `_` 는 세부 종류를 고르지 못한 것 */
  subs: Map<string, { sub: SubKind | null; n: number }>;
}

export interface MapLegendPanelProps {
  /** 범례에 셀 대상 (보통 지금 답변의 대상) */
  features: MapFeature[];
  filter: string | null;
  onFilter: (key: string | null) => void;
  /** 행정경계를 켜 두었으면 true */
  boundary?: boolean;
  /** 다른 답변의 흐린 표식이 지도에 있으면 true */
  dimOthers?: boolean;
  /** 지도에 칠한 침수심 칸(침수지도 등급 · 침수흔적 단계, 얕은 차례) — lib/floodDepth depthKeys */
  depths?: DepthKey[];
}

export default function MapLegendPanel({ features, filter, onFilter, boundary, dimOthers, depths }: MapLegendPanelProps) {
  const box = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(true);
  // 지도 위 가로 띠라 좁아도 펼친 채로 시작한다(개발서버와 같음). 접기는 사람이 고른다.

  const { groups, marks, total, approx, range } = useMemo(() => {
    const byId = new Map<string, Group>();
    const seen = new Set<string>();
    let approx = false;
    let range = false;
    for (const f of features) {
      if (seen.has(f.key)) continue;
      seen.add(f.key);
      const look = lookOf(f.entityType, f.category, f.t3qRef ? markerRefOf(f.t3qRef) : null);
      let g = byId.get(look.entry.id);
      if (!g) {
        g = { entry: look.entry, n: 0, kinds: { point: false, line: false, area: false }, subs: new Map() };
        byId.set(look.entry.id, g);
      }
      g.n += 1;
      collectKinds(f.geometry, g.kinds);
      const sk = look.sub?.id ?? "_";
      const s = g.subs.get(sk);
      if (s) s.n += 1;
      else g.subs.set(sk, { sub: look.sub, n: 1 });
      approx ||= isApproxPrecision(f.precision);
      range ||= isRangePrecision(f.precision);
    }
    const all = LEGEND.map((e) => byId.get(e.id)).filter((g): g is Group => !!g);
    // 질의 위치 표식(행정구역 중심 · 위경도 지점)은 답의 대상이 아니라 대상 목록과 합계에서 빼고 아래 표식 설명에 둔다
    const groups = all.filter((g) => !PLACE_MARKS.has(g.entry.id));
    const marks = all.filter((g) => PLACE_MARKS.has(g.entry.id));
    const total = targetTotal(groups.map((g) => ({ id: g.entry.id, n: g.n })));
    return { groups, marks, total, approx, range };
  }, [features]);

  if (!groups.length && !marks.length) return null;
  const max = Math.max(1, ...groups.map((g) => g.n));
  const activeId = filter ? splitFilter(filter)[0] : null;
  const filterLabel = (() => {
    if (!filter) return null;
    const [eid, sid] = splitFilter(filter);
    const g = groups.find((x) => x.entry.id === eid);
    if (!g) return null;
    if (sid === undefined) return g.entry.label;
    return sid === "_" ? "기타" : (g.subs.get(sid)?.sub?.label ?? g.entry.label);
  })();
  const pick = (k: string) => onFilter(filter === k ? null : k);
  /** 지도에 갈래가 하나뿐인가 — 그러면 갈래 거르기는 할 일이 없다(세부 종류 칩은 그대로 둔다 · 개발서버 e9f6fd2) */
  const single = groups.length <= 1;

  return (
    <section ref={box} className={`mlp${open ? "" : " folded"}`} aria-label="지도 범례">
      <header className="mlp-hd">
        {/* 개발서버처럼 제목 앞 꺾쇠로 접기·펼치기(따로 떠 있던 단추가 글자를 가렸다) */}
        <button type="button" className="mlp-ttl mlp-toggle" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          <svg className="mlp-chev" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 5.5l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
          지도 범례
        </button>
        {total > 0 && <span className="mlp-total">지도 표시 <b>{total}</b>곳</span>}
      </header>

      {/* 접었을 때 — 기호와 곳 수만 한 줄 (눌러도 거르기) */}
      {!open && (
        <div className="mlp-strip" role="group" aria-label="종류별 지도 표시">
          {groups.map((g) => {
            const k = filterKey(g.entry.id);
            const on = activeId === g.entry.id;
            return (
              <button key={g.entry.id} type="button" className={`mlp-chip${on ? " on" : ""}${activeId && !on ? " off" : ""}`}
                style={{ "--c": g.entry.pin } as CSSProperties} aria-pressed={single ? undefined : on} disabled={single} onClick={() => pick(k)}
                aria-label={`${g.entry.label} 지도 표시 ${g.n}곳${on ? " · 이 종류만 보는 중" : ""}`}>
                <i style={{ backgroundImage: `url("${markerUrl(g.entry.icon, "default")}")` }} aria-hidden="true" />
                <b>{g.n}</b>
              </button>
            );
          })}
        </div>
      )}

      {open && (
        <>
          {filterLabel && (
            <div className="mlp-filter" role="status">
              <span><b>{filterLabel}</b>만 보는 중</span>
              <button type="button" onClick={() => onFilter(null)}>모두 보기</button>
            </div>
          )}
          <ul className="mlp-list">
            {groups.map((g) => {
              const e = g.entry;
              const k = filterKey(e.id);
              const on = filter === k;
              const inGroup = activeId === e.id;
              const named = [...g.subs.values()].filter((s) => s.sub);
              const style = { "--c": e.pin, "--c2": shade(e.pin, 0.3), "--s": e.stroke, "--f": e.fill, "--w": `${Math.max(8, (g.n / max) * 100)}%` } as CSSProperties;
              return (
                <li key={e.id} className={`mlp-item${inGroup ? " on" : ""}${activeId && !inGroup ? " off" : ""}`} style={style}>
                  {/* 갈래가 하나뿐이면 거를 것이 없다 — 눌러도 변화가 없어 고장처럼 보였다(개발서버 e9f6fd2). 표시만 한다 */}
                  <button type="button" className={`mlp-row${single ? " mlp-row--static" : ""}`} aria-pressed={single ? undefined : on}
                    disabled={single} onClick={() => pick(k)}
                    title={single ? undefined : on ? "다시 누르면 모두 보기" : "이 종류만 보기"}>
                    <span className="mlp-badge" aria-hidden="true">
                      <i style={{ backgroundImage: `url("${iconUrl(e.icon)}")` }} />
                    </span>
                    <span className="mlp-txt">
                      <span className="mlp-lab">{e.label}</span>
                      <span className="mlp-sw" aria-hidden="true">
                        {g.kinds.point && <i className="sw-pin" style={{ backgroundImage: `url("${markerUrl(e.icon, "default")}")` }} />}
                        {g.kinds.line && <i className="sw-line" />}
                        {g.kinds.area && <i className={`sw-area p-${e.pattern ?? "soft"}`} />}
                      </span>
                    </span>
                    <span className="mlp-cnt"><b>{g.n}</b>곳</span>
                    <span className="mlp-bar" aria-hidden="true"><i /></span>
                  </button>
                  {named.length > 0 && (
                    <div className="mlp-subs" role="group" aria-label={`${e.label} 세부 종류`}>
                      {[...g.subs.entries()].map(([sid, s]) => {
                        const sk = filterKey(e.id, sid === "_" ? null : sid);
                        const son = filter === sk;
                        return (
                          <button key={sid} type="button" className={`mlp-sub${son ? " on" : ""}`} aria-pressed={son} onClick={() => pick(sk)}>
                            {s.sub ? <i style={{ backgroundImage: `url("${iconUrl(s.sub.icon)}")` }} aria-hidden="true" /> : <i className="etc" aria-hidden="true" />}
                            {s.sub ? s.sub.label : "기타"}
                            <b>{s.n}</b>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {(marks.length > 0 || approx || range || boundary || dimOthers || !!depths?.length) && (
            <footer className="mlp-keys">
              {marks.map((g) => (
                <span key={g.entry.id}><i className="k-mark" style={{ backgroundImage: `url("${markerUrl(g.entry.icon, "default")}")` }} aria-hidden="true" />{g.entry.label}(질의 위치)</span>
              ))}
              {depths?.map((d) => (
                <span key={d.key}><i className="k-depth" style={{ background: d.color }} aria-hidden="true" />{d.text}</span>
              ))}
              {approx && <span><i className="k-ring" aria-hidden="true" />근사 위치</span>}
              {range && <span><i className="k-box" aria-hidden="true" />범위 사각형</span>}
              {boundary && <span><i className="k-bnd" aria-hidden="true" />행정경계</span>}
              {dimOthers && <span><i className="k-dim" aria-hidden="true" />흐린 표식 = 다른 답변</span>}
            </footer>
          )}
        </>
      )}
    </section>
  );
}
