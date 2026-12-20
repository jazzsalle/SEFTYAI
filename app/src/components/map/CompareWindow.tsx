"use client";
/**
 * 위성영상 비교 태그 · 비교 창(FUN-UFR-802002 · 802004) — 개발서버 features/satellite/components/CompareWindow(1863c5d) 이식.
 * 태그: 재난 전·중 · 중·후 · 전·후 — 두 장이 갖춰지지 않은 태그는 회색으로 막는다. 한 장뿐인 묶음은 그 시점 하나.
 * 창: 두 장이면 겹쳐 놓고 손잡이로 비교, 한 장이면 한 장만. 아래에 T3Q 메타데이터를 그대로.
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { satImage } from "@/lib/satelliteData";
import { hasLabel, metaRows, phaseOf, phaseTable, sameView, setTags, shotText, sliderKey, viewImages, windowNo, type SatItem, type SatSet, type SatView, type SatWindow } from "@/lib/satSets";

const TAG_TIP = "영상이 없어 비교할 수 없습니다";

function Tags({ set, view, onView }: { set: SatSet; view: SatView | null; onView: (v: SatView) => void }) {
  return setTags(set).map((t) => (
    <button key={t.label} type="button" disabled={!t.enabled} aria-pressed={!!view && sameView(view, t.view)} title={t.enabled ? undefined : TAG_TIP} onClick={() => onView(t.view)}>
      {t.label}
    </button>
  ));
}

/** 고른 묶음의 비교 태그 띠 — 영상 범위 북서 모서리 위 */
export function TagBar({ set, wins, onView, onClose }: { set: SatSet; wins: readonly SatWindow[]; onView: (v: SatView) => void; onClose: () => void }) {
  const n = windowNo(wins, set.id);
  return (
    <div className="sat-tagbar" role="group" aria-label={`위성영상 묶음 ${set.group ?? ""} 비교 영상 고르기`}>
      {n > 0 && <b className="sat-no">{n}</b>}
      <Tags set={set} view={wins.find((w) => w.setId === set.id)?.view ?? null} onView={onView} />
      <button type="button" className="sat-tagbar-x" aria-label="영상 범위 닫기" onClick={onClose}>
        ×
      </button>
    </div>
  );
}

/** 영상 한 장 — 처음 보일 때 받는다 */
function useImage(eventId: string, imageId: string, layer: "sar" | "label", on: boolean) {
  const [got, setGot] = useState<{ key: string; url: string | null } | null>(null);
  const key = `${eventId}|${imageId}|${layer}`;
  useEffect(() => {
    if (!on) return;
    let live = true;
    void satImage(eventId, imageId, layer).then((url) => live && setGot({ key, url }));
    return () => {
      live = false;
    };
  }, [eventId, imageId, layer, on, key]);
  return got?.key === key ? got : null;
}

function Shot({ eventId, item, label }: { eventId: string; item: SatItem; label: boolean }) {
  const sar = useImage(eventId, item.image_id, "sar", true);
  const lab = useImage(eventId, item.image_id, "label", label && item.labels?.available === true);
  return (
    <>
      {sar?.url ? (
        // 로그인 쿠키로 받은 blob 주소라 next/image 를 거치지 않는다
        // eslint-disable-next-line @next/next/no-img-element
        <img src={sar.url} alt={`${phaseOf(item)} 위성영상 · ${shotText(item.captured_at)}`} draggable={false} />
      ) : (
        <span className="sat-img-msg">{sar ? "영상을 불러오지 못했습니다" : "불러오는 중…"}</span>
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {label && lab?.url && <img className="sat-lab" src={lab.url} alt="" draggable={false} />}
    </>
  );
}

export function CompareWindow({ n, eventId, eventName, set, view, onView, onClose, onLabel, maxBody }: {
  n: number;
  eventId: string;
  eventName: string;
  set: SatSet;
  view: SatView;
  onView: (v: SatView) => void;
  onClose: () => void;
  /** 라벨 영상 겹치기를 켜고 끔 — 지도 범례에 「평소 물」을 더한다(범례는 지도 한 곳) */
  onLabel: (on: boolean) => void;
  /** 창 몸통 최대 높이(px) — 넘치면 몸통만 굴린다(머리는 그대로) */
  maxBody: number;
}) {
  const [pos, setPos] = useState(50);
  const [label, setLabel] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef(false);
  const images = viewImages(set, view);
  const [a, b] = images;
  const table = phaseTable(images);

  const moveTo = (clientX: number) => {
    const r = box.current?.getBoundingClientRect();
    if (r?.width) setPos(Math.min(100, Math.max(0, ((clientX - r.left) / r.width) * 100)));
  };

  return (
    <section className="sat-win" aria-label={`비교 창 ${n} — ${eventName}`}>
      <header className="sat-win-h">
        <b className="sat-no">{n}</b>
        <span>위치 격자 {set.group ?? "—"}</span>
        <button type="button" className="sat-win-x" aria-label={`비교 창 ${n} 닫기`} onClick={onClose}>
          ×
        </button>
      </header>
      <div className="sat-win-b" style={{ maxHeight: maxBody }}>
        <div className="sat-tags" role="group" aria-label="비교 영상 고르기">
          <Tags set={set} view={view} onView={onView} />
        </div>

        {a && b ? (
          <div
            ref={box}
            className="sat-cmp"
            style={{ "--x": `${pos}%` } as CSSProperties}
            onPointerDown={(e) => {
              drag.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
              moveTo(e.clientX);
            }}
            onPointerMove={(e) => drag.current && moveTo(e.clientX)}
            onPointerUp={() => {
              drag.current = false;
            }}
            onPointerCancel={() => {
              drag.current = false;
            }}
          >
            <div className="sat-lay">
              <Shot eventId={eventId} item={b} label={label} />
            </div>
            <div className="sat-lay is-l">
              <Shot eventId={eventId} item={a} label={label} />
            </div>
            <span className="sat-side is-l">{phaseOf(a)}</span>
            <span className="sat-side is-r">{phaseOf(b)}</span>
            <button
              type="button"
              className="sat-handle"
              role="slider"
              aria-label={`${phaseOf(a)}·${phaseOf(b)} 비교 손잡이`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(pos)}
              aria-valuetext={`${phaseOf(a)} ${Math.round(pos)}% · ${phaseOf(b)} ${100 - Math.round(pos)}%`}
              onKeyDown={(e) => {
                const v = sliderKey(pos, e.key);
                if (v === null) return;
                e.preventDefault();
                setPos(v);
              }}
            />
          </div>
        ) : (
          a && (
            <div className="sat-one">
              <Shot eventId={eventId} item={a} label={label} />
              <span className="sat-side is-l">{phaseOf(a)}</span>
            </div>
          )
        )}

        {hasLabel(images) && (
          <label className="sat-sw">
            <input
              type="checkbox"
              role="switch"
              checked={label}
              onChange={(e) => {
                setLabel(e.target.checked);
                onLabel(e.target.checked);
              }}
            />
            라벨 영상 겹치기
          </label>
        )}
        <div className="sat-ph" style={{ gridTemplateColumns: `repeat(${table.head.length}, minmax(0, 1fr))` }}>
          {table.head.map((h, i) => (
            <p key={h}>
              <b>{h}</b>
              {table.rows.map(([k, vs]) => (
                <span key={k}>{k === "촬영 일시" ? vs[i] : `${k} ${vs[i]}`}</span>
              ))}
            </p>
          ))}
        </div>
        <dl className="sat-meta">
          {metaRows(images).map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        {a?.attribution && <p className="sat-attr">{a.attribution}</p>}
      </div>
    </section>
  );
}
