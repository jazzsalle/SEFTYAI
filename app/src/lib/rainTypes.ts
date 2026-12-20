/**
 * 강우막대 「비가 이만큼 오면」 — 우리 서버(/api/rain/points)가 주고 화면이 받는 꼴(개발서버 features/rain/types.ts 그대로).
 * 값은 T3Q-37 응답 그대로 옮긴 것이다(lib/server/rainPoints). 화면·서버가 함께 쓴다.
 */

/** 강우막대가 서버에 보내는 기준지역 — 화면의 공통 기준지역 그대로(lib/baseRegion baseWire). */
export interface RainRegion {
  code: string | null;
  name: string;
  level: string;
}

/** 서버 응답 상태 — 늘 HTTP 200 으로 주고 이것으로 가른다(정보 없음 · 불러오지 못함을 다른 문구로). */
export type RainStatus = "SUCCESS" | "NO_RESULT" | "NO_REGION" | "REGION_TOO_WIDE" | "FAILED";

export interface RainPub {
  id: string;
  name?: string | null;
  type?: string | null;
  damageClass?: string | null;
  what?: string | null;
  damagedOn?: string | null;
  addr?: string | null;
  dmg?: number | null;
  fix?: number | null;
  amountStage?: string | null;
  /** 이 기록 자체의 좌표(T3Q location.point) — 점은 리·동 첫 기록 좌표라 판정된 시설 자리는 이것으로 그린다. */
  lon?: number | null;
  lat?: number | null;
  /** 위치 정밀도(T3Q location.precision: jibun · jibun_main · dong_center …). */
  precision?: string | null;
  /** 위험지도 영역 판정(T3Q zone_overlap) — 판정은 T3Q 가 하고 화면은 그대로 보인다. */
  zone?: RainZone | null;
}

/** T3Q-37 zone_overlap(FUN-UFR-706003 · 706005). */
export interface RainZone {
  /** JUDGED(판정) · JUDGED_APPROX(같은 본번 필지 평균 점, 참고용) · UNDETERMINED(판정하지 않음). */
  status: string;
  reason?: string | null;
  layers: RainZoneLayer[];
}

export interface RainZoneLayer {
  /** LANDSLIDE_RISK_MAP · RIVER_FLOOD_MAP · URBAN_FLOOD_MAP · COLLAPSE_RISK_ZONE · FLOOD_TRACE … */
  layer: string;
  /** T3Q 화면 이름 그대로(예: 산사태위험지도 1·2급 위험구역(2025)). */
  label?: string | null;
  inside: boolean;
  /** 산사태위험지도만 — 그 자리 등급 1~5(T3Q 가 null 이면 「—」). 3~5등급은 inside false. */
  grade?: number | null;
}

export interface RainFire {
  id: string;
  reportedAt?: string | null;
  rescueType?: string | null;
}

/** 한 자리 · 한 재난의 기록과 그때 내린 비(T3Q-37 그대로). */
export interface RainRec {
  eventId?: string | null;
  event: string;
  from?: string | null;
  to?: string | null;
  stationId?: string | null;
  station?: string | null;
  v1?: number | null;
  v3?: number | null;
  v12?: number | null;
  /** 최대 연속 24시간(T3Q-37 v1.1). */
  v24?: number | null;
  /** 그 24시간 안에 관측이 빈 시간 수. */
  v24Gaps?: number | null;
  total?: number | null;
  nullReason?: string | null;
  pub: RainPub[];
  prv?: { n: number; kinds: { kind: string; count: number }[] } | null;
  fire: RainFire[];
}

/** 지도 점 하나 = 법정동·리 하나. */
export interface RainPoint {
  id: string;
  name: string;
  fullName: string;
  lon: number;
  lat: number;
  precision?: string | null;
  recs: RainRec[];
}

export interface RainStation {
  id: string;
  name: string;
  kind?: string | null;
  lon: number;
  lat: number;
}

export interface RainPointsResult {
  status: RainStatus;
  region?: RainRegion | null;
  points: RainPoint[];
  stations: RainStation[];
  unplaced: number;
  truncated: boolean;
}
