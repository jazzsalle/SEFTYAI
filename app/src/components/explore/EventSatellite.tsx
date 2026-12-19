"use client";
import { useRef, useState } from "react";
import { useT3qData, type T3qEnvelope } from "@/lib/t3qData";
import { capturedText, handleKey, imageAlt, imageMetaLine, PHASE_KO, satelliteView, type ImageSlot, type SatelliteResult } from "@/lib/satelliteImages";

/**
 * 사건 상세 「위성영상」 영역(FUN-UFR-802001·802002·802004, 화면설계서 SCR-UNE-204002 14번 · 아코디언 7·10번) — 개발서버 EventSatellite(3b72720).
 * 영상 이미지 자체는 T3Q 가 영상을 전달한 뒤에 붙인다 — 지금은 영상 자리(틀)와 메타·안내·비교 손잡이까지다(개발서버도 같다).
 * 이미지를 받을 길(/api/t3q/satellite/{사건}/{영상}/image)은 열어 두었다. 촬영 범위 지도 표출(FUN-UFR-802003)과 침수 영역 겹침은 영상·라벨이 오면 잇는다.
 */
type Tab = "compare" | "event";

export default function EventSatellite({ id, name }: { id: string; name: string }) {
  const q = useT3qData<T3qEnvelope<SatelliteResult>>({ api: "T3Q-32", id });
  const [tab, setTab] = useState<Tab>("compare");
  const [flood, setFlood] = useState(false);
  if (q.state === "loading") return <p className="evp-note">불러오는 중…</p>;
  if (q.state === "error") return <p className="evp-note">위성영상을 불러오지 못했습니다.</p>;
  const v = satelliteView(q.data.result);
  if (v.kind === "empty") return <p className="evp-note">{v.message}</p>;
  const showTabs = v.event !== null; // 영상 묶음이 하나뿐이면 보기 탭을 숨긴다
  const active: Tab = showTabs ? tab : "compare";
  return (
    <div className="sat">
      {showTabs && (
        <div className="sat-tabs" role="tablist" aria-label="영상 보기">
          {(["compare", "event"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={active === t}
              className={`sat-tab${active === t ? " is-on" : ""}`}
              onClick={() => setTab(t)}
            >
              {t === "compare" ? "재난 전·후 비교" : "재난 시점"}
            </button>
          ))}
        </div>
      )}
      {v.hasFloodLabel && (
        <label className="sat-switch">
          <input type="checkbox" role="switch" checked={flood} onChange={(e) => setFlood(e.target.checked)} />
          침수 영역 표시
        </label>
      )}
      {active === "compare" && v.compare ? (
        <Compare name={name} before={v.compare.before} after={v.compare.after} />
      ) : (
        v.event && <Single name={name} slot={v.event} />
      )}
    </div>
  );
}

/** 영상 한 장의 자리 — 이미지는 T3Q 영상 연동 뒤에 이 틀 안에 넣는다. */
function Stage({ slot, name }: { slot: ImageSlot; name: string }) {
  const label = slot.item ? imageAlt(name, slot.item) : `${name} ${PHASE_KO[slot.phase]} 위성영상 없음`;
  return (
    <div className="sat-ph" role="img" aria-label={label}>
      <span>{slot.notice ?? PHASE_KO[slot.phase]}</span>
    </div>
  );
}

function Caption({ slot, right }: { slot: ImageSlot; right?: boolean }) {
  return (
    <p className={`sat-cap${right ? " is-right" : ""}`}>
      <strong>
        {PHASE_KO[slot.phase]}
        {slot.item && ` · ${capturedText(slot.item)}`}
      </strong>
      {slot.item && <span>{imageMetaLine(slot.item)}</span>}
    </p>
  );
}

function Single({ slot, name }: { slot: ImageSlot; name: string }) {
  return (
    <figure className="sat-fig">
      <Stage slot={slot} name={name} />
      <Caption slot={slot} />
    </figure>
  );
}

/** 재난 전·후 — 둘 다 있으면 겹쳐 놓고 손잡이로 경계를 옮긴다. 하나뿐이면 한 장씩 나란히(손잡이 숨김). */
function Compare({ name, before, after }: { name: string; before: ImageSlot; after: ImageSlot }) {
  const [pos, setPos] = useState(50);
  const box = useRef<HTMLDivElement>(null);
  const paired = !!before.item && !!after.item && !before.notice && !after.notice;
  if (!paired) {
    return (
      <div className="sat-pair">
        <Single slot={before} name={name} />
        <Single slot={after} name={name} />
      </div>
    );
  }
  const move = (clientX: number) => {
    const r = box.current?.getBoundingClientRect();
    if (!r || r.width === 0) return;
    setPos(Math.min(100, Math.max(0, ((clientX - r.left) / r.width) * 100)));
  };
  return (
    <figure className="sat-fig">
      <div
        ref={box}
        className="sat-stage"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          move(e.clientX);
        }}
        onPointerMove={(e) => e.buttons === 1 && move(e.clientX)}
      >
        <Stage slot={before} name={name} />
        <div className="sat-over" style={{ clipPath: `inset(0 0 0 ${pos}%)` }}>
          <Stage slot={after} name={name} />
        </div>
        <div
          className="sat-handle"
          style={{ left: `${pos}%` }}
          role="slider"
          tabIndex={0}
          aria-label="재난 전·후 경계"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(pos)}
          aria-valuetext={`재난 전 ${Math.round(pos)}%`}
          onKeyDown={(e) => {
            const n = handleKey(pos, e.key);
            if (n === null) return;
            e.preventDefault();
            setPos(n);
          }}
        />
      </div>
      <div className="sat-caps">
        <Caption slot={before} />
        <Caption slot={after} right />
      </div>
    </figure>
  );
}
