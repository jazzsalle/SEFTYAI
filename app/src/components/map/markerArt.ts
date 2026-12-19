/**
 * 지도 표식 그림 주소 — 개발서버 화면설계(지도 표식 map_marker)의 SVG 를 public/map-marker 에 둔다.
 *
 * - marker/{기호}_{상태}.svg — 표식 한 칸 48×56(배지 · 흰 테두리 · 선택 링 · 바닥 그림자까지). 캔버스에 또렷하게 그리려고 두 배(96×112)로 적어 두었다.
 * - icon/{기호}.svg — 배지 없이 흰 기호만(18×18). 범례·말풍선의 색 칸 위에 얹는다.
 *
 * 어느 기호·상태를 쓸지는 mapStyle.ts 가 정하고, 이 파일은 주소만 준다.
 */
import type { MarkerIcon, MarkerState } from "./mapStyle";

/** 그림 파일 크기 ÷ 화면 크기 */
export const MARKER_ART_SCALE = 2;

export const markerUrl = (icon: MarkerIcon, state: MarkerState): string => `/map-marker/marker/${icon}_${state}.svg`;
export const iconUrl = (icon: MarkerIcon): string => `/map-marker/icon/${icon}.svg`;
