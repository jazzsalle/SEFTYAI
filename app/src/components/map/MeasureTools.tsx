"use client";
import { useRef, type ComponentType, type ReactNode } from "react";
import type { MeasureKind } from "@/lib/measure";

export interface MeasureToolsProps {
  /** 지금 재고 있는 것 */
  kind: MeasureKind | null;
  /** 요약 보기 중에는 재지 않는다 — 단추를 막는다 */
  disabled: boolean;
  onToggle: (kind: MeasureKind) => void;
  /** 지도에 남은 잰 결과 수 — 있을 때만 [전체 지우기]를 보인다 */
  count: number;
  onClearAll: () => void;
}

const Tools: { kind: MeasureKind; name: string; Icon: ComponentType }[] = [
  { kind: "radius", name: "반경 재기", Icon: RadiusIcon },
  { kind: "area", name: "면적 재기", Icon: AreaIcon },
  { kind: "distance", name: "거리 재기", Icon: DistanceIcon },
];

/**
 * 지도 거리·면적·반경 재기 단추(FUN-UFR-705001 — 개발서버 MeasureTools 그대로) — 위성지도 단추 위. 누르면 켜지고(aria-pressed)
 * 다시 누르면 끝낸다. 잰 결과가 있으면 맨 위에 [전체 지우기](지우개)가 생긴다 — 묶음이 아래에 붙어 있어 위에 생겨야 세 단추가
 * 움직이지 않는다. 지우면 그 단추가 사라지므로 초점을 첫 재기 단추로 옮긴다. 마우스를 올리면 data-tip 글이 뜬다(map.css).
 */
export function MeasureTools({ kind, disabled, onToggle, count, onClearAll }: MeasureToolsProps) {
  const firstTool = useRef<HTMLButtonElement>(null);
  return (
    <div className="map-measure" role="group" aria-label="지도 재기">
      {count > 0 && (
        <button
          type="button"
          className="map-measure-btn map-measure-clear-all"
          aria-label={`잰 결과 ${count}개 모두 지우기`}
          data-tip="잰 결과 모두 지우기"
          onClick={() => {
            onClearAll();
            firstTool.current?.focus();
          }}
        >
          <EraserIcon />
        </button>
      )}
      {Tools.map(({ kind: k, name, Icon }, i) => (
        <button
          key={k}
          ref={i === 0 ? firstTool : undefined}
          type="button"
          className={`map-measure-btn${kind === k ? " is-on" : ""}`}
          aria-pressed={kind === k}
          aria-label={name}
          data-tip={disabled ? `${name} — 요약 보기 중에는 쓸 수 없습니다` : kind === k ? `${name} 끝내기` : name}
          disabled={disabled}
          onClick={() => onToggle(k)}
        >
          <Icon />
        </button>
      ))}
    </div>
  );
}

/* 아이콘 — 개발서버와 같은 그림. 위성지도 단추(SatIcon)와 같은 24 칸 · 선 1.8 · currentColor */
const Stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;

const Glyph = ({ children }: { children: ReactNode }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    {children}
  </svg>
);

const dots = (at: number[][], r: number) => at.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="currentColor" />);

/** 전체 지우기 — 비스듬히 누운 지우개(닿는 쪽은 옅게 채움)와 바닥 줄 */
function EraserIcon() {
  return (
    <Glyph>
      <path d="M3.5 14.5 7.6 10.4l6 6-4.1 4.1Z" fill="currentColor" fillOpacity="0.3" />
      <path d="M3.5 14.5 12.5 5.5l6 6-9 9ZM7.6 10.4l6 6M9.5 20.5H20" {...Stroke} />
    </Glyph>
  );
}

/** 반경 — 원과 가운데에서 가장자리로 뻗은 반지름 선 */
function RadiusIcon() {
  return (
    <Glyph>
      <circle cx="12" cy="12" r="8.5" {...Stroke} />
      <path d="M12 12 18.4 6.4" {...Stroke} />
      {dots([[12, 12]], 1.9)}
    </Glyph>
  );
}

/** 면적 — 꼭짓점 점이 찍힌 비스듬한 오각형, 안은 옅게 채움 */
function AreaIcon() {
  return (
    <Glyph>
      <path d="M4.5 9.5 11 4l8.5 3.5-1.5 10L7 19.5Z" {...Stroke} fill="currentColor" fillOpacity="0.16" />
      {dots([[4.5, 9.5], [11, 4], [19.5, 7.5], [18, 17.5], [7, 19.5]], 1.7)}
    </Glyph>
  );
}

/** 거리 — 마디 점을 이은 꺾은선 */
function DistanceIcon() {
  return (
    <Glyph>
      <path d="M4 18.5 9.5 9l5 6L20 5" {...Stroke} />
      {dots([[4, 18.5], [9.5, 9], [14.5, 15], [20, 5]], 1.9)}
    </Glyph>
  );
}
