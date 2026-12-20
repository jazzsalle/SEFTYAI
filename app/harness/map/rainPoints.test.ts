// 강우막대 서버(FUN-UFR-706001 · 706003) — T3Q-37 기록을 지도 점으로 묶기 · 종류·쪽 넘기기 · 지역 단위 · 오류 구분.
// 개발서버 Dsai.T3q.Bll.Tests RainPointsTests · RainDamageServiceTests(C#)를 vitest 로 옮김(같은 경우·같은 기대값).
// npx vitest run harness/map/rainPoints
import { beforeEach, describe, expect, it } from "vitest";
import { Substituted, buildRainPoints, forgetRainPoints, getRainPoints, shortName, type RainCall } from "@/lib/server/rainPoints";
import type { RainRegion } from "@/lib/rainTypes";

const Yeongcheon: RainRegion = { code: "4723000000", name: "경상북도 영천시", level: "SIGUNGU" };

const Ev = (id = "T10107-20250716-0001", name = "2025년 7.16.~7.20. 호우") => ({ event_master_id: id, name, started_on: "2025-07-16", ended_on: "2025-07-20" });
const Loc = (code: string, name: string, lon = 128.93, lat = 36.01) => ({
  admin_code: code, admin_name: name, jibun: "392", point: { type: "Point", coordinates: [lon, lat] }, precision: "dong_center",
});
const Rain = (v3: number | null, v12: number | null, station = "281", stationName = "영천", substituted = false, nullReason: string | null = null) => ({
  station_id: station, station_name: stationName, substituted,
  max_1h_mm: v3 == null ? null : 35.1, max_3h_mm: v3, max_12h_mm: v12, total_mm: v3 == null ? null : 200.9, null_reason: nullReason,
});
const Near = (...s: [string, string][]) => s.map(([id, name]) => ({ station_id: id, name, kind: "AWS", lon: 128.9, lat: 36.0 }));
const Pub = (id: string, code: string, name: string, rain: object, ev: object = Ev()): Record<string, unknown> => ({
  record_type: "PUBLIC_FACILITY", event: ev, record_id: id,
  facility_name: "도림동 392", facility_type: "수리시설", damage_class: "붕괴", damage_text: "옹벽 붕괴", damaged_on: "2025-07-19",
  damage_amount_krw: 2756000, recovery_amount_krw: 0, amount_stage: "확정",
  location: Loc(code, name), rain, nearest_stations: Near(["281", "영천"], ["841", "화북"]),
});

describe("RainPoints — T3Q-37 기록을 지도 점으로", () => {
  it("같은 자리 같은 재난의 공공시설·사유재산·119는 한 기록으로 묶는다", () => {
    const items = [
      Pub("FD-1", "4723012200", "경상북도 영천시 도림동", Rain(45.1, 78.6)),
      {
        record_type: "PRIVATE_PROPERTY", event: Ev(), record_id: "PD-1", count: 3,
        by_kind: [{ kind: "주택", count: 2 }, { kind: "농경지", count: 1 }],
        location: Loc("4723012200", "경상북도 영천시 도림동"), rain: Rain(45.1, 78.6),
      },
      {
        record_type: "FIRE_REPORT", event: Ev(), record_id: "FR-1", reported_at: "2025-07-19T16:48:55", rescue_type: "자연재해",
        location: Loc("4723012200", "경상북도 영천시 도림동"), rain: Rain(45.1, 78.6),
      },
    ];
    const result = buildRainPoints(items, Yeongcheon, false);
    expect(result.status).toBe("SUCCESS");
    expect(result.points).toHaveLength(1);
    const point = result.points[0];
    expect(point.id).toBe("4723012200");
    expect(point.name).toBe("도림동");
    expect(point.recs).toHaveLength(1);
    const rec = point.recs[0];
    expect(rec.pub.map((x) => x.id)).toEqual(["FD-1"]);
    expect(rec.pub[0].addr).toBe("경상북도 영천시 도림동 392");
    expect(rec.prv!.n).toBe(3);
    expect(rec.prv!.kinds[0].kind).toBe("주택");
    expect(rec.fire.map((x) => x.id)).toEqual(["FR-1"]);
    expect(rec.v3).toBe(45.1);
    expect(rec.v12).toBe(78.6);
    expect(rec.v24).toBeNull(); // 24시간 값이 오지 않은 줄 — 비워 둔다
    expect(rec.nullReason).toBeNull();
  });

  it("최대 24시간 값을 그대로 담는다(T3Q v1.1 max_24h_mm)", () => {
    const rain = Rain(45.1, 78.6);
    const items = [Pub("FD-1", "4723012200", "경상북도 영천시 도림동", { ...rain, max_24h_mm: 98.5 })];
    expect(buildRainPoints(items, Yeongcheon, false).points[0].recs[0].v24).toBe(98.5);
  });

  it("재난이 다르면 기록을 나눈다", () => {
    const items = [
      Pub("FD-1", "4723012200", "경상북도 영천시 도림동", Rain(45.1, 78.6)),
      Pub("FD-2", "4723012200", "경상북도 영천시 도림동", Rain(99, 131.7), Ev("T10107-20240708-0001", "2024년 7월 호우")),
    ];
    const { points } = buildRainPoints(items, Yeongcheon, false);
    expect(points).toHaveLength(1);
    expect(points[0].recs.map((r) => r.pub[0].id)).toEqual(["FD-1", "FD-2"]);
  });

  it("호우가 아닌 재난 기록은 뺀다", () => {
    const items = [
      Pub("FD-1", "4723010100", "경상북도 영천시 조교동", Rain(37.3, 83.2), Ev("T10105-20220903-0001", "2022년 09.03.~09.07. 태풍")),
      Pub("FD-2", "4723012200", "경상북도 영천시 도림동", Rain(45.1, 78.6)),
    ];
    const { points } = buildRainPoints(items, Yeongcheon, false);
    expect(points.map((p) => p.id)).toEqual(["4723012200"]);
  });

  it("한 기록 안에서 강우가 다르면 가장 약한 비를 쓴다", () => {
    const items = [
      Pub("FD-1", "4723012200", "경상북도 영천시 도림동", Rain(56.5, 83)),
      Pub("FD-2", "4723012200", "경상북도 영천시 도림동", Rain(45.1, 78.6)),
    ];
    const rec = buildRainPoints(items, Yeongcheon, false).points[0].recs[0];
    expect(rec.v3).toBe(45.1);
    expect(rec.v12).toBe(78.6);
  });

  it("대체 관측소 값은 쓰지 않고 가장 가까운 관측소의 강우 자료 없음으로 둔다", () => {
    const item = Pub("FD-1", "4723034030", "경상북도 영천시 화북면 횡계리", Rain(40, 74.5, "281", "영천", true));
    item.nearest_stations = Near(["841", "화북"], ["281", "영천"]);
    const rec = buildRainPoints([item], Yeongcheon, false).points[0].recs[0];
    expect(rec.v3).toBeNull();
    expect(rec.v12).toBeNull();
    expect(rec.nullReason).toBe(Substituted);
    expect(rec.station).toBe("화북");
  });

  it("강우가 없으면 0이 아니라 null 과 까닭을 준다", () => {
    const item = Pub("FD-1", "4723032021", "경상북도 영천시 신녕면 치산리", Rain(null, null, "826", "신녕", false, "NO_OBSERVATION"));
    const rec = buildRainPoints([item], Yeongcheon, false).points[0].recs[0];
    expect(rec.v3).toBeNull();
    expect(rec.total).toBeNull();
    expect(rec.nullReason).toBe("NO_OBSERVATION");
    expect(rec.station).toBe("신녕");
  });

  it("위치가 없는 기록은 점으로 찍지 않고 센다", () => {
    const item = {
      record_type: "PRIVATE_PROPERTY", event: Ev(), record_id: "PD-x", count: 1,
      location: { admin_code: "4723000000", admin_name: "경상북도 영천시", point: null },
      rain: Rain(null, null, "281", "영천", false, "NO_LOCATION"),
    };
    const result = buildRainPoints([item], Yeongcheon, false);
    expect(result.status).toBe("NO_RESULT");
    expect(result.points).toEqual([]);
    expect(result.unplaced).toBe(1);
  });

  /** 2026-12-20 괴산군 실조회 모양(개발서버 시험) — 판정된 공공시설 기록(jibun)의 zone_overlap */
  const JudgedZone = (lsInside: boolean, grade: number | null) => ({
    status: "JUDGED", reason: null,
    layers: [
      { layer: "RIVER_FLOOD_MAP", label: "하천범람지도(100년 빈도)", inside: true, object_ids: ["FM-1"] },
      { layer: "URBAN_FLOOD_MAP", label: "도시침수지도(100년 빈도)", inside: false, object_ids: [] },
      { layer: "LANDSLIDE_RISK_MAP", label: "산사태위험지도 1·2급 위험구역(2025)", inside: lsInside, object_ids: [], grade },
      { layer: null, inside: true },
    ],
  });
  const firstPub = (item: object) => buildRainPoints([item], Yeongcheon, false).points[0].recs[0].pub[0];

  it("공공시설 판정이 있으면 층마다 그대로 옮긴다 — 기록 좌표·정밀도 포함", () => {
    const item = Pub("FD-1", "4376031021", "충청북도 괴산군 청천면 사담리", Rain(45.1, 78.6));
    item.location = { ...Loc("4376031021", "충청북도 괴산군 청천면 사담리", 127.86, 36.69), precision: "jibun" };
    item.zone_overlap = JudgedZone(true, 2);
    const pub = firstPub(item);
    expect([pub.lon, pub.lat, pub.precision]).toEqual([127.86, 36.69, "jibun"]);
    expect(pub.zone).toEqual({
      status: "JUDGED", reason: null,
      layers: [
        { layer: "RIVER_FLOOD_MAP", label: "하천범람지도(100년 빈도)", inside: true, grade: null },
        { layer: "URBAN_FLOOD_MAP", label: "도시침수지도(100년 빈도)", inside: false, grade: null },
        { layer: "LANDSLIDE_RISK_MAP", label: "산사태위험지도 1·2급 위험구역(2025)", inside: true, grade: 2 },
      ], // 층 이름이 빈 줄은 버린다
    });
  });

  it("3등급 이하는 등급만 두고 구역 안이라고 바꾸지 않는다", () => {
    const ls = firstPub({ ...Pub("FD-1", "4376031021", "충청북도 괴산군 청천면 사담리", Rain(45.1, 78.6)), zone_overlap: JudgedZone(false, 3) }).zone!.layers.find((l) => l.layer === "LANDSLIDE_RISK_MAP")!;
    expect([ls.inside, ls.grade]).toEqual([false, 3]);
  });

  it("판정하지 않은 기록은 까닭과 빈 층으로 · 판정 칸이 없으면 비운다", () => {
    const base = Pub("FD-1", "4723012200", "경상북도 영천시 도림동", Rain(45.1, 78.6));
    const reason = "기록의 정확한 좌표를 찾지 못해(리·동 중심점 또는 위치 없음) 영역 안인지 판정하지 않음";
    const pub = firstPub({ ...base, zone_overlap: { status: "UNDETERMINED", reason, layers: [] } });
    expect(pub.precision).toBe("dong_center");
    expect(pub.zone).toEqual({ status: "UNDETERMINED", reason, layers: [] });
    expect(firstPub(base).zone).toBeNull();
  });

  it("관측소는 점이 쓴 곳만 준다", () => {
    const result = buildRainPoints([Pub("FD-1", "4723012200", "경상북도 영천시 도림동", Rain(45.1, 78.6))], Yeongcheon, false);
    expect(result.stations).toHaveLength(1);
    expect(result.stations[0].id).toBe("281");
    expect(result.stations[0].name).toBe("영천");
  });

  it.each([
    ["경상북도 영천시 청통면 대평리", "경상북도 영천시", "청통면 대평리"],
    ["경상북도 영천시 임고면 삼매리", "경상북도 영천시 임고면", "삼매리"],
    ["경상북도 영천시 도림동", null, "도림동"],
    ["경상북도 영천시", "경상북도 영천시", "경상북도 영천시"],
  ])("짧은 이름은 기준지역 이름을 뗀다 — %s", (full, region, expected) => {
    expect(shortName(full, region)).toBe(expected);
  });
});

/* ── 서버 조회(개발서버 RainDamageService) — 종류·쪽 넘기기, 지역 단위, 오류 구분 ── */
type Body = { region: { admin_code: string; level: string }; record_type: string; page: { page: number; size: number } };

function fake(reply: (b: Body) => { http: number; body: unknown }) {
  const bodies: Body[] = [];
  const call: RainCall = async (body) => {
    const b = body as unknown as Body;
    bodies.push(b);
    const r = reply(b);
    return { http: r.http, envelope: r.http >= 200 && r.http < 300, body: r.body };
  };
  return { bodies, call };
}

const page = (type: string, p: number, total: number, count: number) => ({
  schema_version: "2.0",
  status: "SUCCESS",
  result: {
    record_type: type, total_count: total, page: p, size: 100,
    items: Array.from({ length: count }, (_, i) => ({
      record_type: type,
      record_id: `${type}-${p}-${i}`,
      event: { event_master_id: "E1", name: "호우" },
      count: 1,
      location: {
        admin_code: `47230${String((p * 100 + i) % 1000).padStart(3, "0")}00`, admin_name: `경상북도 영천시 리${p}-${i}`,
        point: { coordinates: [128.9, 36.0] },
      },
      rain: { station_id: "281", station_name: "영천", max_3h_mm: 45.1, max_12h_mm: 78.6 },
    })),
  },
});

describe("RainDamageService — /api/rain/points 조회", () => {
  beforeEach(() => forgetRainPoints());

  it("종류마다 total_count 만큼 쪽을 넘겨 모두 받는다", async () => {
    const totals: Record<string, number> = { PUBLIC_FACILITY: 176, PRIVATE_PROPERTY: 35, FIRE_REPORT: 0 };
    const t = fake((b) => {
      const total = totals[b.record_type];
      const count = Math.min(100, Math.max(0, total - (b.page.page - 1) * 100));
      return { http: 200, body: page(b.record_type, b.page.page, total, count) };
    });
    const result = await getRainPoints({ code: "4723000000", name: "경상북도 영천시", level: "SIGUNGU" }, t.call);
    expect(result.status).toBe("SUCCESS");
    // 공공시설 2쪽 + 사유재산 1쪽 + 119 1쪽
    expect(t.bodies).toHaveLength(4);
    expect(t.bodies.every((b) => b.region.admin_code === "4723000000")).toBe(true);
    expect(t.bodies.every((b) => b.page.size === 100)).toBe(true);
    expect(result.points.reduce((s, p) => s + p.recs.reduce((a, r) => a + r.pub.length + (r.prv?.n ?? 0), 0), 0)).toBe(176 + 35);
    expect(result.truncated).toBe(false);
  });

  it("같은 지역을 다시 열면 상류를 다시 부르지 않는다", async () => {
    const t = fake((b) => ({ http: 200, body: page(b.record_type, 1, 1, 1) }));
    const region: RainRegion = { code: "47230", name: "경상북도 영천시", level: "SIGUNGU" };
    await getRainPoints(region, t.call);
    const calls = t.bodies.length;
    const again = await getRainPoints(region, t.call);
    expect(calls).toBe(3);
    expect(t.bodies).toHaveLength(calls);
    expect(again.status).toBe("SUCCESS");
  });

  it("읍·면·동은 EMD 로 10자리 코드를 보낸다", async () => {
    const t = fake((b) => ({ http: 200, body: page(b.record_type, 1, 0, 0) }));
    const result = await getRainPoints({ code: "47230370", name: "경상북도 영천시 임고면", level: "EMD" }, t.call);
    expect(result.status).toBe("NO_RESULT");
    expect(t.bodies.length).toBeGreaterThan(0);
    for (const b of t.bodies) expect(b.region).toEqual({ admin_code: "4723037000", level: "EMD" });
  });

  it.each([
    ["4700000000", "SIDO", "REGION_TOO_WIDE"],
    ["47", "SIDO", "REGION_TOO_WIDE"],
    [null, "NATION", "NO_REGION"],
    ["", "SIGUNGU", "NO_REGION"],
  ])("전국과 시·도는 부르지 않는다 — %s %s", async (code, level, expected) => {
    const t = fake(() => ({ http: 200, body: {} }));
    const result = await getRainPoints({ code, name: "x", level }, t.call);
    expect(result.status).toBe(expected);
    expect(t.bodies).toEqual([]);
  });

  it("한 쪽이라도 실패하면 정보 없음이 아니라 실패로 준다", async () => {
    const t = fake((b) => (b.record_type === "FIRE_REPORT" ? { http: 502, body: { status: "UPSTREAM_ERROR" } } : { http: 200, body: page(b.record_type, 1, 1, 1) }));
    const result = await getRainPoints({ code: "4723000000", name: "경상북도 영천시", level: "SIGUNGU" }, t.call);
    expect(result.status).toBe("FAILED");
    expect(result.points).toEqual([]);
  });

  /* 아래는 우리 쪽에 더한 확인(개발서버 RainDamageService 규칙 그대로) */
  it("NO_RESULT · DATA_NOT_AVAILABLE 은 0건, 쪽이 30을 넘으면 앞쪽만 받고 truncated", async () => {
    const t = fake((b) =>
      b.record_type === "PUBLIC_FACILITY"
        ? { http: 200, body: page(b.record_type, b.page.page, 3500, b.page.page === 1 ? 1 : 0) }
        : { http: 200, body: { status: b.record_type === "FIRE_REPORT" ? "NO_RESULT" : "DATA_NOT_AVAILABLE", result: null } },
    );
    const result = await getRainPoints({ code: "47230", name: "경상북도 영천시", level: "SIGUNGU" }, t.call);
    expect(result.status).toBe("SUCCESS");
    expect(result.truncated).toBe(true);
    expect(t.bodies.filter((b) => b.record_type === "PUBLIC_FACILITY")).toHaveLength(30);
  });

  it("한 번에 4개까지만 동시에 부른다", async () => {
    let running = 0;
    let peak = 0;
    const call: RainCall = async (body) => {
      const b = body as unknown as Body;
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 2));
      running--;
      return { http: 200, envelope: true, body: page(b.record_type, b.page.page, 1000, 1) };
    };
    await getRainPoints({ code: "47230", name: "경상북도 영천시", level: "SIGUNGU" }, call);
    expect(peak).toBe(4);
  });
});
