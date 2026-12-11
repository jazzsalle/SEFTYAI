/**
 * 행정구역 이름 겹침 거르기(FUN-UFR-701003 · 개발서버 features/map/lib/regionLabels.ts 그대로, 사용자 지시 2026-12-07).
 *
 * 영천 시내처럼 읍·면·동이 작게 촘촘한 곳에서 구역 이름이 서로 겹쳐 덩어리로 보였다.
 * 화면 좌표(px)로 받은 이름 상자를 큰 구역부터 놓고, 이름이 구역보다 크거나 먼저 놓은 이름과
 * 겹치면 숨긴다. 확대해 구역이 커지면 다시 보인다. 바탕지도가 같은 이름을 찍는 배율부터는 숨긴다(ownNameShown).
 */
export interface LabelBox {
  key: string;
  /** 이름 상자 가운데(px). */
  x: number;
  y: number;
  /** 이름 상자 폭·높이(px). */
  w: number;
  h: number;
  /** 구역 경계 상자 폭·높이(px). */
  areaW: number;
  areaH: number;
}

/**
 * VWorld 바탕지도(일반 Base · 위성 이름 겹 Hybrid)가 그 단계 행정구역 이름을 스스로 찍기 시작하는 배율.
 * 2026-12-07 타일 실측(영천·부산, 개발서버): 시·군 9 · 구·읍·면 12 · 동 14(바탕지도는 행정동 이름).
 * 이 배율부터는 우리 이름을 숨겨 같은 이름이 두 번 보이지 않게 한다.
 *
 * 숨기지 않는 것(개발서버 PR #128 확인 뒤 사용자 지시 2026-12-07):
 * - 동·리 — 바탕지도는 행정동(중앙동·동부동)을 찍고 우리 경계·이름은 법정동(녹전동·오미동)이라 이름이 다르다.
 *   숨기면 경계에 맞는 이름이 사라졌다. 법정동과 행정동 이름이 같은 곳(완산동 등)은 두 번 보인다.
 * - 위성지도의 구·읍·면 — 위성 이름 겹도 같은 배율에 찍지만 글자가 거의 투명해 안 보였다.
 *   시·군·도 이름은 위성에서도 또렷해 그대로 숨긴다.
 */
export function baseMapNameZoom(name: string, satellite = false): number {
  const n = name.trim();
  if (/도$/.test(n)) return 7;
  if (/[시군]$/.test(n)) return 9;
  if (/[구읍면]$/.test(n)) return satellite ? Number.POSITIVE_INFINITY : 12;
  return Number.POSITIVE_INFINITY;
}

/** 이 배율(타일 배율, 정수)에서 우리 이름을 보이는가 — 바탕지도가 아직 그 이름을 (읽히게) 찍지 않을 때만. */
export function ownNameShown(name: string, zoom: number, satellite = false): boolean {
  return zoom < baseMapNameZoom(name, satellite);
}

/** 이름 사이에 남길 틈(px). */
const GapPx = 4;

/** 보여 줄 이름의 key. */
export function visibleLabels(boxes: readonly LabelBox[], gap = GapPx): Set<string> {
  const order = [...boxes].sort((a, b) => b.areaW * b.areaH - a.areaW * a.areaH);
  const placed: LabelBox[] = [];
  const shown = new Set<string>();
  for (const box of order) {
    if (box.w <= 0 || box.h <= 0) continue;
    if (box.w > box.areaW || box.h > box.areaH) continue;
    if (placed.some((p) => overlaps(p, box, gap))) continue;
    placed.push(box);
    shown.add(box.key);
  }
  return shown;
}

function overlaps(a: LabelBox, b: LabelBox, gap: number): boolean {
  return Math.abs(a.x - b.x) * 2 < a.w + b.w + gap * 2 && Math.abs(a.y - b.y) * 2 < a.h + b.h + gap * 2;
}
