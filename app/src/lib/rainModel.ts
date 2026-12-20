import type { RainPoint, RainPub, RainRec } from "./rainTypes";

/**
 * 강우막대의 규칙(FUN-UFR-706002 · 706003 — 개발서버 features/rain/lib/rainModel.ts 그대로, PM 시연 강우막대_시연.html 과 같은 셈).
 *
 * 화면은 값을 고치지 않고 견주기만 한다. 한 곳에 기록이 여럿이면 그중 가장 약한 비에서
 * 켜진다(정의서 UFR-004-002-03 G열). 강우 값이 없는 곳은 0 으로 바꾸지 않고 무채색으로 늘 보인다.
 */

export type WinId = "1h" | "3h" | "12h" | "24h";
export type ViewMode = "cum" | "band";
export type RainKind = "dmg" | "prv" | "119";
export type RecKey = "v1" | "v3" | "v12" | "v24";

export interface RainWindow {
  id: WinId;
  label: string;
  short: string;
  key: RecKey;
  /** 이 값을 넘는 비는 끝 칸 「그 이상」에 모은다. */
  cap: number;
  scale: number[];
  basis: string;
  marks: { mm: number; text: string; kind: "adv" | "warn" }[];
  /** 값이 오는가 — 거짓이면 탭을 비워 둔다. */
  ready: boolean;
}

export const RainWindows: Record<WinId, RainWindow> = {
  "1h": {
    id: "1h",
    label: "1시간 누적",
    short: "1시간",
    key: "v1",
    cap: 80,
    scale: [0, 20, 40, 60, 80],
    basis: "가장 가까운 관측소의 1시간 누적 강우 기준",
    // 기상청 호우특보 기준은 3시간·12시간뿐이라 1시간에는 특보 눈금이 없다(개발서버 2026-12-20).
    marks: [],
    ready: true,
  },
  "3h": {
    id: "3h",
    label: "3시간 누적",
    short: "3시간",
    key: "v3",
    cap: 120,
    scale: [0, 30, 60, 90, 120],
    basis: "가장 가까운 관측소의 3시간 누적 강우 기준",
    marks: [
      { mm: 60, text: "호우주의보 60mm", kind: "adv" },
      { mm: 90, text: "호우경보 90mm", kind: "warn" },
    ],
    ready: true,
  },
  "12h": {
    id: "12h",
    label: "12시간 누적",
    short: "12시간",
    key: "v12",
    cap: 200,
    scale: [0, 50, 100, 150, 200],
    basis: "가장 가까운 관측소의 12시간 누적 강우 기준",
    marks: [
      { mm: 110, text: "호우주의보 110mm", kind: "adv" },
      { mm: 180, text: "호우경보 180mm", kind: "warn" },
    ],
    ready: true,
  },
  "24h": {
    id: "24h",
    label: "24시간 누적",
    short: "24시간",
    key: "v24",
    cap: 300,
    scale: [0, 75, 150, 225, 300],
    basis: "가장 가까운 관측소의 24시간 누적 강우 기준",
    // 기상청 호우특보 기준은 3시간·12시간뿐이라 24시간에는 특보 눈금이 없다.
    marks: [],
    ready: true,
  },
};

export const WinOrder: WinId[] = ["1h", "3h", "12h", "24h"];

/** 막대 끝 — 「그 이상」 칸까지. cap 이 막대의 88% 자리에 오게 한다. */
export const barMax = (w: RainWindow) => Math.round((w.cap / 0.88) * 2) / 2;

/** 강우량별 보기의 구간 폭 — 막대 끝 값의 10%. */
export const bandWidth = (w: RainWindow) => w.cap * 0.1;

/** 화면에 그릴 점 — 사유재산을 켜고 끄는 데 따라 기록이 달라진다. */
export interface ViewPoint extends RainPoint {
  kind: RainKind;
  /** 강우 자료가 없어 무채색으로 그릴 까닭. 있으면 막대와 견주지 않는다. */
  nodata?: string;
}

const hasRain = (r: RainRec) => r.v1 != null || r.v3 != null || r.v12 != null || r.v24 != null;

export const n119 = (r: RainRec) => r.fire.length;

export const kindOf = (recs: RainRec[]): RainKind =>
  recs.some((r) => r.pub.length > 0) ? "dmg" : recs.some((r) => r.prv) ? "prv" : "119";

const eventShort = (r: RainRec) => r.event.replace(/ 호우$/, "");

/** 「가까운 영천 관측소의 그 기간(2025년 7.16.~7.20.) 강우 자료 없음」 */
export function noDataText(r: RainRec, win?: RainWindow): string {
  const st = r.station ?? "—";
  const what = win ? `${win.short} 강우` : "강우";
  return `가까운 ${st} 관측소의 그 기간(${eventShort(r)}) ${what} 자료 없음`;
}

/**
 * 사유재산을 켜고 끄는 데 맞춰 점을 만든다. 끄면 사유재산만 있던 기록·점은 빠진다.
 * 탭 값이 없는 점은 그 탭에서만 무채색이다.
 */
export function viewPoints(points: RainPoint[], showPrv: boolean, win: RainWindow): ViewPoint[] {
  const out: ViewPoint[] = [];
  for (const p of points) {
    const recs = showPrv ? p.recs : p.recs.flatMap((r) => (r.pub.length || r.fire.length ? [{ ...r, prv: null }] : []));
    if (!recs.length) continue;
    let nodata: string | undefined;
    if (!recs.some(hasRain)) {
      nodata = noDataText(recs[0]);
    } else if (weakest(recs, win.key) == null) {
      const r = recs.find(hasRain) ?? recs[0];
      nodata = noDataText(r, win);
    }
    out.push({ ...p, recs, kind: kindOf(recs), nodata });
  }
  return out;
}

/** 그 탭에서 가장 약한 비(없으면 null). */
export function weakest(recs: RainRec[], key: RecKey): number | null {
  const v = recs.map((r) => r[key]).filter((x): x is number => x != null);
  return v.length ? Math.min(...v) : null;
}

/** 막대 값에서 켜지는 기록들 — 누적 보기는 값 이하 모두, 강우량별 보기는 바로 아래 구간만. */
export function litRecs(p: ViewPoint, win: RainWindow, mm: number, mode: ViewMode): RainRec[] {
  if (p.nodata) return [];
  const over = mm > win.cap;
  const band = bandWidth(win);
  return p.recs.filter((r) => {
    const v = r[win.key];
    if (v == null) return false;
    if (mode === "band") return over ? v > win.cap : v <= mm && v > mm - band;
    return over || v <= mm;
  });
}

/** 목록·패널에 적는 그 점의 값. */
export function shownValue(p: ViewPoint, win: RainWindow, mm: number, mode: ViewMode): number | null {
  if (mode === "band") {
    const v = litRecs(p, win, mm, mode).map((r) => r[win.key] as number);
    if (v.length) return Math.max(...v);
  }
  return weakest(p.recs, win.key);
}

export interface RainSummary {
  over: boolean;
  /** 켜진 점(약한 비 순). */
  on: ViewPoint[];
  /** 방금 켜진 점 — 이름을 보이고 목록에서 굵게. */
  front: Set<string>;
  reports: number;
  pub: number;
  prv: number;
  /** 점별 그때 119 신고 수. */
  tags: Map<string, number>;
  /** 켜진 기록 중 산사태위험지도 1·2급 위험구역 안 공공시설 피해 수(T3Q 판정). */
  ls: number;
  /** 점별 산사태위험지도 1·2급 위험구역 안 공공시설 피해 수 — 119 이름표와 같은 자리에 함께 보인다. */
  lsTags: Map<string, number>;
  /** 켜진 기록 중 위험지도 판정을 하지 않은(UNDETERMINED) 공공시설 피해 수. */
  undetermined: number;
  noData: ViewPoint[];
  /** cap 을 넘는 비에서 피해가 난 곳. */
  overCount: number;
}

export function summarize(points: ViewPoint[], win: RainWindow, mm: number, mode: ViewMode): RainSummary {
  const over = mm > win.cap;
  const band = bandWidth(win);
  const on: ViewPoint[] = [];
  const front = new Set<string>();
  const tags = new Map<string, number>();
  const lsTags = new Map<string, number>();
  let ls = 0;
  let undetermined = 0;
  let reports = 0;
  let pub = 0;
  let prv = 0;
  let overCount = 0;
  for (const p of points) {
    if (p.nodata) continue;
    const w = weakest(p.recs, win.key);
    if (w == null) continue;
    if (w > win.cap) overCount += 1;
    const lit = litRecs(p, win, mm, mode);
    if (!lit.length) continue;
    on.push(p);
    let fires = 0;
    let lsN = 0;
    for (const r of lit) {
      fires += n119(r);
      lsN += nLs(r);
      undetermined += r.pub.filter((x) => x.zone?.status === ZoneUndetermined).length;
      pub += r.pub.length;
      prv += r.prv?.n ?? 0;
    }
    reports += fires;
    ls += lsN;
    if (fires) tags.set(p.id, fires);
    if (lsN) lsTags.set(p.id, lsN);
    if (mode === "band" || (!over && w > mm - band)) front.add(p.id);
  }
  on.sort((a, b) => (shownValue(a, win, mm, mode) ?? 0) - (shownValue(b, win, mm, mode) ?? 0) || a.name.localeCompare(b.name, "ko"));
  return { over, on, front, reports, pub, prv, tags, ls, lsTags, undetermined, noData: points.filter((p) => p.nodata), overCount };
}

/*
  위험지도 영역 판정(T3Q-37 zone_overlap, FUN-UFR-706003 · 706005 · 사용자 지시 2026-12-20).
  판정은 T3Q 가 공공시설 피해 기록마다 하고(지번 좌표를 찾은 기록만), 화면은 층마다 같은 방식으로 그대로 보인다 —
  겹침을 계산하거나 등급을 추정하지 않는다. 사유재산·119 신고에는 판정이 없다.
*/
export const LandslideLayer = "LANDSLIDE_RISK_MAP";
export const ZoneUndetermined = "UNDETERMINED";
export const ZoneApprox = "JUDGED_APPROX";

/** 산사태위험지도 1·2급 위험구역 안인가(T3Q inside 그대로). */
export const isLsInside = (x: RainPub) => !!x.zone?.layers.some((l) => l.layer === LandslideLayer && l.inside);

/** 한 기록의 산사태위험지도 1·2급 위험구역 안 공공시설 피해 수. */
export const nLs = (r: RainRec) => r.pub.filter(isLsInside).length;

/** 판정된 기록이고 제 좌표가 있는가 — 시설 자리 표식을 그릴 수 있다. */
export const hasOwnPoint = (x: RainPub) =>
  !!x.zone && x.zone.status !== ZoneUndetermined && x.lat != null && x.lon != null;

export type ZoneTone = "ls" | "in" | "mute";
export interface ZoneBadge {
  text: string;
  tone: ZoneTone;
  /** 판정 불가·참고용의 까닭(T3Q reason). */
  why?: string;
}

const layerName = (l: { layer: string; label?: string | null }) => l.label || l.layer;

/**
 * [과거 피해 상세] 공공시설 피해 한 건의 판정 배지. 판정 칸이 없으면 빈 목록(옛 응답).
 * 「산사태위험지도 2등급 · 1·2급 위험구역 안」 · 「산사태위험지도 등급 —」(등급 값이 없음) · 「하천범람지도(100년 빈도) 안」 ·
 * 「위험지도 판정 불가」 · 「참고용 판정」.
 */
export function zoneBadges(x: RainPub): ZoneBadge[] {
  const z = x.zone;
  if (!z) return [];
  if (z.status === ZoneUndetermined) return [{ text: "위험지도 판정 불가", tone: "mute", why: z.reason ?? undefined }];
  const out: ZoneBadge[] = [];
  const ls = z.layers.find((l) => l.layer === LandslideLayer);
  if (ls) {
    if (ls.grade != null) out.push({ text: `산사태위험지도 ${ls.grade}등급${ls.inside ? " · 1·2급 위험구역 안" : ""}`, tone: ls.inside ? "ls" : "mute" });
    else if (ls.inside) out.push({ text: `${layerName(ls)} 안`, tone: "ls" });
    else out.push({ text: "산사태위험지도 등급 —", tone: "mute" });
  }
  for (const l of z.layers) if (l.layer !== LandslideLayer && l.inside) out.push({ text: `${layerName(l)} 안`, tone: "in" });
  if (!z.layers.some((l) => l.inside) && !(ls && ls.grade != null)) out.push({ text: "위험지도 구역 안 없음", tone: "mute" });
  if (z.status === ZoneApprox) out.push({ text: "참고용 판정", tone: "mute", why: z.reason ?? undefined });
  return out;
}

/**
 * 점 카드 ⑤ 한 기록의 판정 요약 — 층마다 구역 안 건수, 판정 불가 건수. 판정 칸이 하나도 없으면 빈 목록.
 */
export function zoneLine(r: RainRec): ZoneBadge[] {
  const zs = r.pub.flatMap((x) => (x.zone ? [x.zone] : []));
  if (!zs.length) return [];
  const out: ZoneBadge[] = [];
  const counts = new Map<string, { name: string; n: number }>();
  for (const z of zs) {
    if (z.status === ZoneUndetermined) continue;
    for (const l of z.layers) {
      if (!l.inside) continue;
      const c = counts.get(l.layer) ?? { name: layerName(l), n: 0 };
      c.n += 1;
      counts.set(l.layer, c);
    }
  }
  const ls = counts.get(LandslideLayer);
  if (ls) out.push({ text: `${ls.name} 안 ${ls.n}건`, tone: "ls" });
  for (const [k, c] of counts) if (k !== LandslideLayer) out.push({ text: `${c.name} 안 ${c.n}건`, tone: "in" });
  const un = zs.filter((z) => z.status === ZoneUndetermined).length;
  const judged = zs.length - un;
  if (judged && !counts.size) out.push({ text: `판정 ${judged}건 — 위험지도 구역 안 없음`, tone: "mute" });
  if (un) out.push({ text: `판정 불가 ${un}건`, tone: "mute", why: zs.find((z) => z.status === ZoneUndetermined)?.reason ?? undefined });
  return out;
}

/** 시설 자리 표식 글자 — 산사태 등급과 구역 안인 다른 층(T3Q 이름 그대로). */
export function ownMarkText(x: RainPub): string {
  const z = x.zone;
  if (!z) return "";
  const ls = z.layers.find((l) => l.layer === LandslideLayer);
  const parts: string[] = [];
  if (ls?.grade != null) parts.push(`산사태 ${ls.grade}등급`);
  for (const l of z.layers) if (l.layer !== LandslideLayer && l.inside) parts.push(layerName(l));
  return parts.length ? parts.join(" · ") : "위험지도 구역 안 없음";
}

/** 위치 정밀도(T3Q precision) — 사람 말로. 모르는 값은 그대로. */
export function precisionText(v: string | null | undefined): string {
  if (!v) return "—";
  if (v === "jibun") return "지번 좌표";
  if (v === "jibun_main") return "같은 본번 필지 평균 점(참고용)";
  if (v === "dong_center") return "리·동 중심점";
  return v;
}

/** 지도를 맞출 범위 — [[남, 서], [북, 동]](위도·경도). OpenLayers 에서는 경위도를 지도 좌표로 바꿔 범위로 쓴다. */
export type Box = [[number, number], [number, number]];

/** GeoJSON 도형 묶음의 범위. 좌표가 하나도 없으면 null. 좌표는 [경도, 위도] 차례다. */
export function geoBox(fc: { features: { geometry: { coordinates: unknown } | null }[] } | null | undefined): Box | null {
  let s = Infinity;
  let w = Infinity;
  let n = -Infinity;
  let e = -Infinity;
  const walk = (c: unknown) => {
    if (!Array.isArray(c)) return;
    if (c.length >= 2 && typeof c[0] === "number" && typeof c[1] === "number") {
      const [lon, lat] = c as number[];
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) return;
      s = Math.min(s, lat);
      n = Math.max(n, lat);
      w = Math.min(w, lon);
      e = Math.max(e, lon);
      return;
    }
    for (const x of c) walk(x);
  };
  for (const f of fc?.features ?? []) walk(f.geometry?.coordinates);
  return Number.isFinite(s) ? [[s, w], [n, e]] : null;
}

/**
 * 막대를 연 뒤 지도를 맞출 범위(FUN-UFR-706001 「받은 뒤 지도를 기준지역 행정경계로 맞춘다」).
 * 기준지역 행정경계가 있으면 그 범위, 경계를 받지 못했으면(실패·볼 수 없음) 점들의 범위로 대신한다.
 */
export function fitBox(
  boundary: Parameters<typeof geoBox>[0],
  points: { lat: number; lon: number }[],
): { box: Box; by: "region" | "points" } | null {
  const region = geoBox(boundary);
  if (region) return { box: region, by: "region" };
  const pts = points.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));
  if (!pts.length) return null;
  const lats = pts.map((p) => p.lat);
  const lons = pts.map((p) => p.lon);
  return {
    box: [
      [Math.min(...lats), Math.min(...lons)],
      [Math.max(...lats), Math.max(...lons)],
    ],
    by: "points",
  };
}

/** 119 신고 = 파랑, 공공시설 피해 = 갈색, 사유재산 피해 = 옅은 갈색, 자료 없음 = 무채색 */
export const KindColor: Record<RainKind, string> = { dmg: "#8a5a2b", prv: "#c4904f", "119": "#256ef4" };
export const KindLabel: Record<RainKind, string> = { dmg: "공공시설 피해", prv: "사유재산 피해", "119": "119 신고" };

export const mmText = (v: number | null | undefined) => (v == null ? "—" : `${v}mm`);
export const wonText = (v: number | null | undefined) => (v == null ? "—" : `${v.toLocaleString("ko-KR")}원`);

/** 「2025.7.19. 16:48:55」 */
export function reportedText(v: string | null | undefined): string {
  const m = v?.match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d:\d\d:\d\d)/);
  return m ? `${+m[1]}.${+m[2]}.${+m[3]}. ${m[4]}` : (v ?? "—");
}

/** 「2025.7.16.~7.20.」 */
export function periodText(r: RainRec): string {
  const d = (s?: string | null) => {
    const m = s?.match(/^(\d{4})-(\d\d)-(\d\d)/);
    return m ? { y: +m[1], md: `${+m[2]}.${+m[3]}.` } : null;
  };
  const a = d(r.from);
  const b = d(r.to);
  if (!a) return "";
  if (!b) return `${a.y}.${a.md}`;
  return a.y === b.y ? `${a.y}.${a.md}~${b.md}` : `${a.y}.${a.md}~${b.y}.${b.md}`;
}

export const prvKindsText = (r: RainRec) => r.prv?.kinds.map((k) => `${k.kind} ${k.count}`).join(" · ") ?? "";

/** 강우 값이 없는 기록의 까닭 — 서버 nullReason 을 사람 말로. */
export function nullReasonText(r: RainRec): string {
  if (r.nullReason === "SUBSTITUTED") return `가장 가까운 ${r.station ?? ""} 관측소에 그 기간 자료가 없음`.replace("  ", " ");
  if (r.nullReason === "NO_LOCATION") return "기록 위치를 정하지 못함";
  return `관측소 ${r.station ?? "—"} — 그 기간 강우 자료 없음`;
}
