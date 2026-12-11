/**
 * 지도 거리·면적·반경 재기의 셈(FUN-UFR-705001, UFR-004-001-03 — 개발서버 features/map/lib/measure.ts 그대로).
 * 사용자가 찍은 점만 재고, 잰 값은 저장·전송하지 않는다. 지구 반지름은 개발서버(Leaflet CRS.Earth)와 같은 값을 써
 * 같은 두 점이면 개발서버와 같은 값이 나온다. 화면·지도에 묶이지 않는 순수 함수만 둔다(components/map/useMapMeasure 가 쓴다).
 */

/** 위도·경도(도) */
export interface LatLngLike {
  lat: number;
  lng: number;
}

/** 지구 반지름(m) — 개발서버 Leaflet CRS.Earth.R 과 같다 */
export const EarthRadius = 6371000;
const Rad = Math.PI / 180;

/** 두 점 사이의 대원거리(m). */
export function distanceBetween(a: LatLngLike, b: LatLngLike): number {
  const sinDLat = Math.sin(((b.lat - a.lat) * Rad) / 2);
  const sinDLng = Math.sin(((b.lng - a.lng) * Rad) / 2);
  const h = sinDLat * sinDLat + Math.cos(a.lat * Rad) * Math.cos(b.lat * Rad) * sinDLng * sinDLng;
  return 2 * EarthRadius * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** 점을 차례로 이은 꺾은선의 길이(m). 점이 둘보다 적으면 0. */
export function pathLength(points: readonly LatLngLike[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distanceBetween(points[i - 1], points[i]);
  return total;
}

/**
 * 점으로 둘러싼 다각형의 넓이(m²). 점이 셋보다 적으면 0. 구면 다각형 식(개발서버 Leaflet.draw geodesicArea 와 같음)이며
 * 마지막 점→첫 점 변은 저절로 닫고, 찍은 방향과 관계없이 양수다.
 */
export function ringArea(points: readonly LatLngLike[]): number {
  const n = points.length;
  if (n < 3) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    sum += (p2.lng - p1.lng) * Rad * (2 + Math.sin(p1.lat * Rad) + Math.sin(p2.lat * Rad));
  }
  return Math.abs((sum * EarthRadius * EarthRadius) / 2);
}

const OneDecimal = new Intl.NumberFormat("ko-KR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const TwoDecimals = new Intl.NumberFormat("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 1 km 아래는 m(소수 한 자리), 그 위는 km(소수 두 자리). 올림해 「1,000.0 m」가 되는 값도 km 로 적는다. */
export function formatDistance(meters: number): string {
  const m = Math.max(0, meters);
  if (Math.round(m * 10) / 10 < 1000) return `${OneDecimal.format(m)} m`;
  return `${TwoDecimals.format(m / 1000)} km`;
}

/** 1 km² 아래는 m²(소수 한 자리), 그 위는 km²(소수 두 자리). */
export function formatArea(squareMeters: number): string {
  const a = Math.max(0, squareMeters);
  if (Math.round(a * 10) / 10 < 1_000_000) return `${OneDecimal.format(a)} m²`;
  return `${TwoDecimals.format(a / 1_000_000)} km²`;
}

/** 무엇을 재는가 — 거리(꺾은선) · 면적(다각형) · 반경(원). */
export type MeasureKind = "distance" | "area" | "radius";

/** 끝낼 수 있는 점 수. */
const MinPoints: Record<MeasureKind, number> = { distance: 2, area: 3, radius: 2 };

/** 찍은 점들의 값 글자. 끝낼 수 없으면(거리 2곳·면적 3곳 미만, 반경 길이 0) null. */
export function measureValue(kind: MeasureKind, pts: readonly LatLngLike[]): string | null {
  if (pts.length < MinPoints[kind]) return null;
  if (kind === "distance") return formatDistance(pathLength(pts));
  if (kind === "area") return formatArea(ringArea(pts));
  const radius = distanceBetween(pts[0], pts[1]);
  return radius > 0 ? formatDistance(radius) : null;
}

/** 지도 누름 판정 — 마지막 점을 다시 누르면 끝낸다(반경은 가운데를 다시 누른 것을 흘려보내고, 가장자리를 찍으면 끝낸다). */
export function clickAction(kind: MeasureKind, pointCount: number, onLastPoint: boolean): "add" | "add-finish" | "finish" | "ignore" {
  if (pointCount > 0 && onLastPoint) return kind === "radius" ? "ignore" : "finish";
  return kind === "radius" && pointCount === 1 ? "add-finish" : "add";
}

/** 재는 동안 누른 키의 뜻. 대화상자가 열려 있거나 글을 쓰는 중이면 가로채지 않고, 단추·링크 위의 Enter 도 그쪽 일로 둔다. */
export function keyAction(
  key: string,
  pointCount: number,
  where: { typing: boolean; onButton: boolean; modalOpen: boolean },
): "cancel" | "finish" | null {
  if (where.typing || where.modalOpen) return null;
  if (key === "Escape") return "cancel";
  if (key === "Enter" && pointCount > 0 && !where.onButton) return "finish";
  return null;
}

/** 재기 단추를 눌렀을 때 다음 상태 — 켜진 단추면 끄고, 다른 단추면 그것으로 바꾼다(지금 것은 먼저 끝낸다). */
export function nextKind(current: MeasureKind | null, pressed: MeasureKind): MeasureKind | null {
  return current === pressed ? null : pressed;
}

/** 마우스를 따라다니는 안내의 다음 동작. */
export function measureHint(kind: MeasureKind, pointCount: number): string {
  if (kind === "radius") return pointCount === 0 ? "가운데를 누르세요 · Esc 취소" : "가장자리를 누르면 끝 · Esc 취소";
  if (pointCount === 0) return "시작 지점을 누르세요 · Esc 취소";
  if (kind === "area" && pointCount < 3) return "꼭짓점을 3곳 이상 찍으세요 · Esc 취소";
  return "마지막 점을 한 번 더 누르면 끝 · Esc 취소";
}

/** 지도에 남긴 잰 결과 하나 — remove 로 지도에서 뗀다. */
export interface Removable {
  remove(): unknown;
}

/** 지도에 남겨 둔 잰 결과들. */
export interface KeptMeasures<T extends Removable> {
  readonly size: number;
  add(item: T): void;
  /** 하나를 지도에서 떼고 뺀다. 없던 것이면 false. */
  drop(item: T): boolean;
  /** 모두 떼고 비운다. 지운 개수를 돌려준다. */
  clear(): number;
  /** 지도가 이미 사라졌을 때 — 떼지 않고 비운다. */
  forget(): void;
}

/** 잰 결과 목록. 개수가 바뀌면 onChange 로 알린다([전체 지우기] 단추 표시). */
export function keptMeasures<T extends Removable>(onChange: (count: number) => void): KeptMeasures<T> {
  const items = new Set<T>();
  return {
    get size() {
      return items.size;
    },
    add(item) {
      if (items.has(item)) return;
      items.add(item);
      onChange(items.size);
    },
    drop(item) {
      if (!items.delete(item)) return false;
      item.remove();
      onChange(items.size);
      return true;
    },
    clear() {
      const n = items.size;
      items.forEach((item) => item.remove());
      items.clear();
      if (n > 0) onChange(0);
      return n;
    },
    forget() {
      if (items.size === 0) return;
      items.clear();
      onChange(0);
    },
  };
}

/** 잰 결과를 모두 지울 때를 가리는 열쇠 — 새 대화 횟수·기준지역·고른 응답 본문 중 하나라도 바뀌면 달라진다. */
export function measureResetKey(round: number, adminCode: string | null | undefined, answerId: string | null | undefined): string {
  return `${round}|${adminCode ?? ""}|${answerId ?? ""}`;
}
