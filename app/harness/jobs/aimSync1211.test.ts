// 하네스 — 개발서버 따라잡기(12/11) 서버 쪽을 메모리 Postgres(PGlite)에서 돌린다.
//  · 특보별 안내 줄 — 질의가 성공한 특보는 답이 비어도 줄을 남긴다(개발서버 IAiModeAgent·AiModeGuideRows — f8956b7)
//  · 배경 지역 점검의 다음 점검 시각 = 그 회차 시작 + 10분(화면이 그 시각 + 3초에 묻는다 — 7f64a48)
//  · 30일 지난 점검 기록 삭제 — 지역·사람별 마지막 완료 점검 1건은 남긴다(개발서버 c0a56c1 FUN-UFR-909005)
//  · 대응절차 수정본 판 확인 — 판을 주면 그 판일 때만, 그 사이 지워졌으면 겹침(개발서버 c0a56c1 FUN-UFR-605008)
// npx vitest run harness/jobs/aimSync1211
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const wx = vi.hoisted(() => ({ advisories: [] as Record<string, unknown>[] }));
const body = () => ({ mode: "live" as const, status: { ok: true, fetchedAt: new Date().toISOString(), message: "흉내" }, advisories: wx.advisories, preliminary: [] });
vi.mock("@/lib/server/kma", () => ({ fetchLiveAdvisories: async () => ({ ok: true, message: "흉내", advisories: wx.advisories, preliminary: [] }) }));
vi.mock("@/lib/server/weather", async () => {
  const { scenarioWeather } = await import("@/lib/scenario");
  const { scenarioGet } = await import("@/lib/server/scenario");
  return { liveWeather: async () => body(), weatherFor: async (acc: { id: string }) => scenarioWeather(await scenarioGet(), acc.id) ?? body() };
});

process.env.DATABASE_URL = "pglite:memory://";
process.env.T3Q_MODE = "replay";
process.env.T3Q_MAX_GLOBAL = "8";

type Account = import("@/lib/config").Account;
let A: typeof import("@/lib/server/aiMode");
let K: typeof import("@/lib/server/kvStore");
let sql: { query: (t: string, p?: unknown[]) => Promise<Record<string, unknown>[]> };
let busan: Account;
let central: Account;

beforeAll(async () => {
  const db = await import("@/lib/server/db");
  await db.ensureSchema();
  sql = db.db() as never;
  A = await import("@/lib/server/aiMode");
  K = await import("@/lib/server/kvStore");
  const { ACCOUNTS } = await import("@/lib/config");
  busan = ACCOUNTS.find((a) => a.id === "busan")!;
  central = ACCOUNTS.find((a) => a.id === "hang")!;
  await A.aimPurge(true); // 점검 기록 표를 만든다(처음 읽힐 때 만드는 표)
});

const adv = (id: string, level: "경보" | "주의보", area: string) => ({ id, type: "호우", level, area, issuedAt: "2026-11-06T06:00:00+09:00", status: "발효" });
const GN = { code: "48", name: "경상남도", level: "SIDO" as const };
const BS = { code: "26", name: "부산광역시", level: "SIDO" as const };
const checks = async (code: string) => sql.query("select * from sa_aim_checks where admin_code = $1 order by requested_at", [code]);
const jobsOf = (c: Record<string, unknown>) => (c.jobs as { warningKey: string | null; jobId: string }[]) ?? [];
async function finish(c: Record<string, unknown>, answers: Record<string, string | null>) {
  for (const j of jobsOf(c)) {
    const a = answers[j.warningKey ?? ""];
    await sql.query(
      "update sa_agent_jobs set state = 'DONE', t3q_status = $2, http_status = 200, raw = $3::jsonb, finished_at = now() where id = $1",
      [j.jobId, a === null ? "FAILED" : "SUCCESS", JSON.stringify(a === null ? { status: "FAILED" } : { status: "SUCCESS", result: { answer: a, no_warning_message: null } })],
    );
  }
}
afterEach(async () => {
  vi.useRealTimers();
  await sql.query("delete from sa_aim_checks");
  wx.advisories = [];
});

describe("AI 모드 점검 — 안내 줄 · 다음 점검 시각(개발서버 f8956b7 · 7f64a48)", () => {
  it("질의가 성공한 특보는 답이 비어도 줄을 남긴다(글 「」) — 실패한 특보는 줄이 없다", async () => {
    wx.advisories = [adv("W-1", "경보", "경남"), adv("W-2", "주의보", "경남"), adv("W-3", "주의보", "경남")];
    await A.aimCheck(busan, GN);
    const [c] = await checks("4800000000");
    await finish(c, { "W-1": "  하천 주변 통제를 먼저 확인하십시오.  ", "W-2": "   ", "W-3": null });
    const v = (await A.aimLatest(busan, GN)).view!;
    expect(v.status).toBe("DONE");
    expect(v.guides.map((g) => [g.warningKey, g.message])).toEqual([["W-1", "하천 주변 통제를 먼저 확인하십시오."], ["W-2", ""]]);
  });

  it("사람별 점검의 다음 점검 시각 = 답을 받은 때 + 10분 · 배경 지역은 그 회차 시작 + 10분", async () => {
    await A.aimCheck(busan, GN);
    await finish((await checks("4800000000"))[0], { "": "없음" });
    const v = (await A.aimLatest(busan, GN)).view!;
    expect(Date.parse(v.nextCheckDe!) - Date.parse(v.checkedDe!)).toBe(10 * 60_000);

    await A.aimLatest(central, BS);
    const [b] = await checks("2600000000");
    await finish(b, { "": "없음" });
    const bv = (await A.aimLatest(central, BS)).view!;
    expect(new Date(bv.nextCheckDe!).getTime()).toBe(new Date(b.slot as string).getTime() + 10 * 60_000);
  });
});

describe("점검 기록 30일 삭제 — 지역·사람별 마지막 완료 1건은 남긴다(개발서버 c0a56c1 · FUN-UFR-909005)", () => {
  it("오래된 기록은 지우되 지역(배경)·사람별 마지막 완료 점검과 진행 중인 점검은 남긴다", async () => {
    const put = (id: string, code: string, acc: string | null, status: string, daysAgo: number) =>
      sql.query(
        `insert into sa_aim_checks (id, check_id, admin_code, region_name, account_id, trigger, status, requested_at, checked_at, jobs, warnings, guides, sig)
         values ($1, $1, $2, '지역', $3, 'SCHEDULED', $4, now() - make_interval(days => $5), now() - make_interval(days => $5), '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 's')`,
        [id, code, acc, status, daysAgo],
      );
    await put("old-1", "2600000000", null, "DONE", 50);
    await put("old-2", "2600000000", null, "DONE", 40); // 배경 지역 마지막 완료 — 남는다
    await put("old-3", "2600000000", null, "FAILED", 35); // 실패는 남기지 않는다
    await put("me-1", "4800000000", busan.id, "DONE", 45);
    await put("me-2", "4800000000", busan.id, "DONE", 31); // 부산 담당자의 경남 마지막 완료 — 남는다
    await put("you-1", "4800000000", central.id, "DONE", 60); // 다른 사람의 경남 마지막 완료 — 남는다
    await put("run-1", "4800000000", central.id, "RUNNING", 70); // 진행 중 — 남는다
    await put("new-1", "1100000000", null, "DONE", 1);
    await put("new-2", "1100000000", null, "DONE", 0);
    const gone = await A.aimPurge(true);
    expect(gone).toBe(3);
    const left = (await sql.query("select id from sa_aim_checks order by id")).map((r) => r.id);
    expect(left).toEqual(["me-2", "new-1", "new-2", "old-2", "run-1", "you-1"]);
  });
});

describe("서버 저장 판 확인(kvPut — 개발서버 c0a56c1 회차 비교)", () => {
  const scope = "org:test-1211";
  afterEach(async () => {
    await sql.query("delete from sa_kv where scope = $1", [scope]);
  });

  it("판 0 = 아직 없어야 한다 · 판 n = 그 판일 때만 · 판 없음 = 덮어쓴다", async () => {
    expect((await K.kvPut(scope, "k", { n: 1 }, busan, 0))!.rev).toBe(1);
    await expect(K.kvPut(scope, "k", { n: 2 }, busan, 0)).rejects.toBeInstanceOf(K.KvConflict);
    expect((await K.kvPut(scope, "k", { n: 2 }, busan, 1))!.rev).toBe(2);
    const stale = await K.kvPut(scope, "k", { n: 3 }, busan, 1).catch((e: unknown) => e);
    expect(stale).toBeInstanceOf(K.KvConflict);
    expect((stale as InstanceType<typeof K.KvConflict>).latest).toMatchObject({ value: { n: 2 }, rev: 2 });
    expect((await K.kvPut(scope, "k", { n: 4 }, busan))!.rev).toBe(3);
  });

  it("그 사이 누가 지웠으면(행 없음) 판을 준 저장은 겹침(latest null) — 지운 것을 말없이 되살리지 않는다", async () => {
    await K.kvPut(scope, "k", { n: 1 }, busan, 0);
    await K.kvPut(scope, "k", null, busan);
    const e = await K.kvPut(scope, "k", { n: 2 }, busan, 1).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(K.KvConflict);
    expect((e as InstanceType<typeof K.KvConflict>).latest).toBeNull();
    expect(await K.kvGet(scope)).toEqual({});
  });
});
