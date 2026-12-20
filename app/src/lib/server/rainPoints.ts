/**
 * 강우막대 「비가 이만큼 오면」 자료(FUN-UFR-706001 · 706003) — 기준지역으로 T3Q-37 을 불러 지도 점으로 묶는다.
 * 개발서버 Dsai.T3q.Bll.Rain.RainDamageService · RainPoints 를 우리 서버(Next.js)로 옮긴 것이다(규칙·문구 같음).
 *
 * - T3Q-37 은 한 번에 기록 종류 하나 · 100건까지만 준다. 영천시면 공공시설 2 · 사유재산 10 · 119 2쪽, 모두 14번이다
 *   (개발서버 2026-12-04 실측, 4개씩 동시에 약 20초). 그래서 종류·쪽을 서버가 넘기고, 묶은 결과를 10분 들고 있는다.
 *   T3Q-37 은 결정론 Data API 라 들고 있어도 답이 달라지지 않는다.
 * - 점 하나 = 법정동·리 하나(location.admin_code). 그 안에서 재난(event.event_master_id)마다 기록 하나로 묶는다 —
 *   공공시설·사유재산·119 가 같은 자리·같은 재난이면 한 기록이다. 값은 T3Q 응답 그대로 옮기고 계산하지 않는다.
 *   다만 한 기록 안에서 강우가 서로 다르면 가장 약한 비를 쓴다(점이 켜지는 규칙과 같다, 정의서 UFR-004-002-03 G열).
 * - 가장 가까운 관측소 대신 다른 관측소 값으로 채운 것(rain.substituted: true)은 쓰지 않는다 — 「강우 자료 없음」으로 둔다.
 * - 재난 유형은 호우만(정의서 수정안 No.428) — T3Q-37 은 태풍 기록도 함께 준다.
 *
 * 화면은 늘 HTTP 200 으로 받고 status 로 가른다: SUCCESS · NO_RESULT · NO_REGION(전국) · REGION_TOO_WIDE(시·도) · FAILED.
 */
import type { RainFire, RainPoint, RainPointsResult, RainPub, RainRec, RainRegion, RainStation, RainZone } from "@/lib/rainTypes";

/** T3Q-37 경로(우리 T3Q 주소는 /v1 까지 들어 있다 — lib/t3q/client) */
export const RainPath = "/rain-damage/search";
/** T3Q page.size 상한 */
export const PageSize = 100;
/** 종류마다 넘길 쪽 상한 — 시·군·구 하나가 이보다 많으면 앞쪽만 쓰고 truncated 를 세운다 */
export const MaxPages = 30;
/** 동시에 부를 수 — 더 올리면 T3Q 쪽 한 번이 느려졌다(개발서버 실측 — 4개일 때 3~8초) */
export const Parallel = 4;
/** 묶은 결과를 들고 있는 시간 */
export const KeepMs = 10 * 60_000;
export const RecordTypes = ["PUBLIC_FACILITY", "PRIVATE_PROPERTY", "FIRE_REPORT"] as const;
/** T3Q 가 substituted 값을 줬을 때 우리가 붙이는 까닭 */
export const Substituted = "SUBSTITUTED";

type Json = Record<string, unknown>;
const obj = (v: unknown): Json | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : null);
const arr = (v: unknown): unknown[] | null => (Array.isArray(v) ? v : null);
/** 빈 글자·공백뿐인 글자는 없는 것으로 */
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);
function num(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}
const long = (v: unknown): number | null => {
  const n = num(v);
  return n == null ? null : Math.round(n);
};
const minOf = (a: number | null, b: number | null) => (a == null ? b : b == null ? a : Math.min(a, b));

/** 호우 재난인가 — 사건 이름(「2025년 7.16.~7.20. 호우」)으로 가린다. 이름이 없으면 버리지 않는다. 사건 ID 는 해석하지 않는다 */
export function isHeavyRain(ev: unknown): boolean {
  const name = str(obj(ev)?.name);
  return name == null || name.includes("호우");
}

/**
 * 기준지역 이름을 뗀 짧은 이름. 「경상북도 영천시 청통면 대평리」 + 기준 「경상북도 영천시」 → 「청통면 대평리」.
 * 기준지역 자체(시·군·구 단위로만 적힌 기록)면 전체 이름을 쓴다.
 */
export function shortName(full: string, regionName: string | null | undefined): string {
  const base = regionName?.trim();
  if (base && full.startsWith(base + " ")) return full.slice(base.length + 1);
  // 읍·면·동 기준이면 그 위(시·군·구)까지 떼고 읍·면·동부터 적는다
  const parts = full.split(" ").filter(Boolean);
  return parts.length > 2 ? parts.slice(2).join(" ") : full;
}

interface Acc {
  eventId: string | null;
  event: string;
  from: string | null;
  to: string | null;
  stationId: string | null;
  station: string | null;
  hasRain: boolean;
  v1: number | null;
  v3: number | null;
  v12: number | null;
  v24: number | null;
  v24Gaps: number | null;
  total: number | null;
  nullReason: string | null;
  pub: RainPub[];
  hasPrv: boolean;
  prvN: number;
  prvKinds: Map<string, number>;
  fire: RainFire[];
}
interface Place {
  code: string;
  name: string;
  fullName: string;
  lon: number;
  lat: number;
  precision: string | null;
  recs: Map<string, Acc>;
}

function addRain(rec: Acc, item: Json, stations: Map<string, RainStation>) {
  for (const s0 of arr(item.nearest_stations) ?? []) {
    const s = obj(s0);
    const id = str(s?.station_id);
    const lon = num(s?.lon);
    const lat = num(s?.lat);
    if (id == null || lon == null || lat == null || stations.has(id)) continue;
    stations.set(id, { id, name: str(s?.name) ?? id, kind: str(s?.kind), lon, lat });
  }

  const rain = obj(item.rain);
  const stationId = str(rain?.station_id);

  if (rain?.substituted === true) {
    // 대신 쓴 관측소가 아니라 가장 가까운 관측소를 적는다 — 「가까운 ○○ 관측소의 그 기간 강우 자료 없음」
    const nearest = obj(arr(item.nearest_stations)?.find((x) => obj(x)));
    rec.stationId ??= str(nearest?.station_id) ?? stationId;
    rec.station ??= str(nearest?.name) ?? str(rain?.station_name);
    rec.nullReason ??= Substituted;
    return;
  }

  rec.stationId ??= stationId;
  rec.station ??= str(rain?.station_name);

  const v3 = num(rain?.max_3h_mm);
  const v12 = num(rain?.max_12h_mm);
  const v24 = num(rain?.max_24h_mm);
  if (v3 == null && v12 == null && v24 == null) {
    rec.nullReason ??= str(rain?.null_reason) ?? "NO_OBSERVATION";
    return;
  }

  // 강우를 가진 기록이 생기면 그 관측소로 맞춘다(앞서 값 없는 기록이 관측소를 먼저 잡았을 수 있다)
  if (!rec.hasRain) {
    rec.stationId = stationId ?? rec.stationId;
    rec.station = str(rain?.station_name) ?? rec.station;
  }
  rec.hasRain = true;
  rec.v1 = minOf(rec.v1, num(rain?.max_1h_mm));
  rec.v3 = minOf(rec.v3, v3);
  rec.v12 = minOf(rec.v12, v12);
  // 빈 시간 수는 고른 24시간 값의 것을 함께 둔다 — 다른 기록의 것을 붙이지 않는다
  if (v24 != null && (rec.v24 == null || v24 < rec.v24)) {
    rec.v24 = v24;
    rec.v24Gaps = long(rain?.max_24h_missing_hours);
  }
  rec.total = minOf(rec.total, num(rain?.total_mm));
}

function address(loc: Json | null): string | null {
  const name = str(loc?.admin_name);
  const jibun = str(loc?.jibun);
  return name == null ? jibun : jibun == null ? name : `${name} ${jibun}`;
}

/**
 * T3Q zone_overlap 을 그대로 옮긴다(FUN-UFR-706003) — 겹침을 계산하거나 등급을 추정하지 않는다.
 * 층 이름(layer)이 빈 줄만 버리고, inside 는 true 일 때만 참이다.
 */
export function zoneOf(v: unknown): RainZone | null {
  const zo = obj(v);
  const status = str(zo?.status);
  if (!zo || status == null) return null;
  const layers = (arr(zo.layers) ?? []).flatMap((l0) => {
    const l = obj(l0);
    const layer = str(l?.layer);
    if (!l || layer == null) return [];
    const grade = num(l.grade);
    return [{ layer, label: str(l.label), inside: l.inside === true, grade: grade == null ? null : Math.trunc(grade) }];
  });
  return { status, reason: str(zo.reason), layers };
}

/** 서수 비교(개발서버 StringComparer.Ordinal) — null 이 앞 */
const ordinal = (a: string | null | undefined, b: string | null | undefined) => (a == null ? (b == null ? 0 : -1) : b == null ? 1 : a < b ? -1 : a > b ? 1 : 0);

function toRec(a: Acc): RainRec {
  return {
    eventId: a.eventId,
    event: a.event,
    from: a.from,
    to: a.to,
    stationId: a.stationId,
    station: a.station,
    v1: a.hasRain ? a.v1 : null,
    v3: a.hasRain ? a.v3 : null,
    v12: a.hasRain ? a.v12 : null,
    v24: a.hasRain ? a.v24 : null,
    v24Gaps: a.hasRain ? a.v24Gaps : null,
    total: a.hasRain ? a.total : null,
    // 값이 하나라도 있으면 까닭을 비운다 — 「강우 자료 없음」이 아니다
    nullReason: a.hasRain ? null : a.nullReason,
    pub: a.pub,
    prv: a.hasPrv ? { n: a.prvN, kinds: [...a.prvKinds].sort((x, y) => y[1] - x[1]).map(([kind, count]) => ({ kind, count })) } : null,
    fire: [...a.fire].sort((x, y) => ordinal(x.reportedAt, y.reportedAt)),
  };
}

/** T3Q-37 기록(result.items[]) → 지도 점(개발서버 RainPoints.Build) */
export function buildRainPoints(items: readonly unknown[], region: RainRegion, truncated: boolean): RainPointsResult {
  const places = new Map<string, Place>();
  const stations = new Map<string, RainStation>();
  let unplaced = 0;

  for (const it of items) {
    const item = obj(it);
    if (!item || !isHeavyRain(item.event)) continue;

    const loc = obj(item.location);
    const code = str(loc?.admin_code);
    const coords = arr(obj(loc?.point)?.coordinates);
    if (code == null || !coords || coords.length < 2) {
      unplaced++;
      continue;
    }

    let place = places.get(code);
    if (!place) {
      const full = str(loc?.admin_name) ?? code;
      place = { code, name: shortName(full, region.name), fullName: full, lon: num(coords[0]) ?? 0, lat: num(coords[1]) ?? 0, precision: str(loc?.precision), recs: new Map() };
      places.set(code, place);
    }

    const ev = obj(item.event);
    const eventId = str(ev?.event_master_id);
    const key = eventId ?? str(ev?.name) ?? "";
    let rec = place.recs.get(key);
    if (!rec) {
      rec = {
        eventId, event: str(ev?.name) ?? "재난 이름 없음", from: str(ev?.started_on), to: str(ev?.ended_on),
        stationId: null, station: null, hasRain: false, v1: null, v3: null, v12: null, v24: null, v24Gaps: null, total: null, nullReason: null,
        pub: [], hasPrv: false, prvN: 0, prvKinds: new Map(), fire: [],
      };
      place.recs.set(key, rec);
    }

    addRain(rec, item, stations);

    switch (str(item.record_type)) {
      case "PUBLIC_FACILITY":
        rec.pub.push({
          id: str(item.record_id) ?? "",
          name: str(item.facility_name),
          type: str(item.facility_type),
          damageClass: str(item.damage_class),
          what: str(item.damage_text),
          damagedOn: str(item.damaged_on),
          addr: address(loc),
          dmg: long(item.damage_amount_krw),
          fix: long(item.recovery_amount_krw),
          amountStage: str(item.amount_stage),
          lon: num(coords[0]),
          lat: num(coords[1]),
          precision: str(loc?.precision),
          zone: zoneOf(item.zone_overlap),
        });
        break;
      case "PRIVATE_PROPERTY":
        rec.prvN += long(item.count) ?? 0;
        for (const k0 of arr(item.by_kind) ?? []) {
          const k = obj(k0);
          if (!k) continue;
          const name = str(k.kind) ?? "기타";
          rec.prvKinds.set(name, (rec.prvKinds.get(name) ?? 0) + (long(k.count) ?? 0));
        }
        rec.hasPrv = true;
        break;
      case "FIRE_REPORT":
        rec.fire.push({ id: str(item.record_id) ?? "", reportedAt: str(item.reported_at), rescueType: str(item.rescue_type) });
        break;
    }
  }

  const points: RainPoint[] = [...places.values()]
    .map((p) => ({ id: p.code, name: p.name, fullName: p.fullName, lon: p.lon, lat: p.lat, precision: p.precision, recs: [...p.recs.values()].map(toRec) }))
    .sort((a, b) => ordinal(a.id, b.id));

  // 점이 쓴 관측소만 — 가까운 3곳 가운데 강우를 잰 곳
  const used = new Set(points.flatMap((p) => p.recs.map((r) => r.stationId)).filter((x): x is string => !!x));
  return {
    status: points.length > 0 ? "SUCCESS" : "NO_RESULT",
    region,
    points,
    stations: [...stations.values()].filter((s) => used.has(s.id)).sort((a, b) => ordinal(a.id, b.id)),
    unplaced,
    truncated,
  };
}

/* ── 조회(개발서버 RainDamageService) ── */

/** T3Q 한 번 부르기 — 라우트가 lib/server/demoMode t3qData 로 채운다(시험은 가짜로) */
export type RainCall = (body: Json) => Promise<{ http: number; envelope: boolean; body: unknown }>;

class RainUpstreamError extends Error {
  constructor(public type: string, public page: number, public status: string, public http: number) {
    super(`T3Q-37 ${type} p${page}: ${status} ${http}`);
  }
}

const cache = new Map<string, { at: number; result: RainPointsResult }>();
/** 시험용 — 들고 있던 결과를 비운다 */
export const forgetRainPoints = () => cache.clear();

/** 한 번에 n 개만 돌리는 문 */
function gate(n: number) {
  let running = 0;
  const queue: (() => void)[] = [];
  return async <T>(job: () => Promise<T>): Promise<T> => {
    if (running >= n) await new Promise<void>((r) => queue.push(r));
    running++;
    try {
      return await job();
    } finally {
      running--;
      queue.shift()?.();
    }
  };
}

/** 기준지역의 과거 호우 피해 기록과 그때 내린 비 — 지도 점 단위 */
export async function getRainPoints(region: RainRegion, call: RainCall, now = Date.now()): Promise<RainPointsResult> {
  const level = (region.level ?? "").trim().toUpperCase();
  const digits = (region.code ?? "").replace(/\D/g, "");
  const empty = (status: RainPointsResult["status"]): RainPointsResult => ({ status, region, points: [], stations: [], unplaced: 0, truncated: false });
  if (!digits || level === "" || level === "NATION") return empty("NO_REGION");
  if (level === "SIDO" || digits.replace(/0+$/, "").length <= 2) return empty("REGION_TOO_WIDE");

  const code = digits.length >= 10 ? digits.slice(0, 10) : digits.padEnd(10, "0");
  const upLevel = level === "EMD" ? "EMD" : "SIGUNGU";
  const key = `rain-points:${code}:${upLevel}`;
  const hit = cache.get(key);
  // 이름은 이번에 고른 것으로 — 같은 코드라도 화면에 적힌 이름이 다를 수 있다
  if (hit && now - hit.at < KeepMs) return { ...hit.result, region };

  const run = gate(Parallel);
  const page = (type: string, p: number) =>
    run(async () => {
      const res = await call({ region: { admin_code: code, level: upLevel }, record_type: type, page: { page: p, size: PageSize } });
      const root = obj(res.body);
      if (res.http < 200 || res.http >= 300 || !res.envelope || !root) throw new RainUpstreamError(type, p, str(root?.status) ?? "BAD_RESPONSE", res.http);
      const status = str(root.status) ?? "";
      if (status === "NO_RESULT" || status === "DATA_NOT_AVAILABLE") return { type, total: 0, items: [] as unknown[] };
      if (status !== "SUCCESS" && status !== "PARTIAL_SUCCESS") throw new RainUpstreamError(type, p, status, res.http);
      const result = obj(root.result);
      const total = num(result?.total_count);
      return { type, total: total == null ? 0 : Math.trunc(total), items: arr(result?.items)?.filter((x) => obj(x)) ?? [] };
    });

  const items: unknown[] = [];
  let truncated = false;
  try {
    const firsts = await Promise.all(RecordTypes.map((t) => page(t, 1)));
    const rest: Promise<{ items: unknown[] }>[] = [];
    for (const first of firsts) {
      items.push(...first.items);
      let pages = Math.ceil(first.total / PageSize);
      if (pages > MaxPages) {
        truncated = true;
        pages = MaxPages;
      }
      for (let p = 2; p <= pages; p++) rest.push(page(first.type, p));
    }
    for (const r of await Promise.all(rest)) items.push(...r.items);
  } catch (e) {
    if (!(e instanceof RainUpstreamError)) throw e;
    console.warn("[rain] T3Q-37 실패", code, e.type, `p${e.page}`, e.status, e.http);
    return empty("FAILED");
  }

  const result = buildRainPoints(items, region, truncated);
  cache.set(key, { at: now, result });
  return result;
}
