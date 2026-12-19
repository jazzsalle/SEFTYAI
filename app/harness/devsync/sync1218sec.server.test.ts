// 개발서버 b624f4d 로그인·보안·보관기간·추적로그 — 실제 라우트와 SQL 을 메모리 Postgres(PGlite)에서 돌린다. 운영 DB 는 쓰지 않는다
// npx vitest run harness/devsync/sync1218sec.server
import { readFileSync, readdirSync, statSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

process.env.DATABASE_URL = "pglite:memory://";
process.env.SESSION_SECRET = "test-secret";

type Auth = typeof import("@/lib/server/auth");
let A: Auth;
let sql: { query: (t: string, p?: unknown[]) => Promise<Record<string, unknown>[]> };
const PW = "Test!pass123";
const cookies: Record<string, string> = {};
const req = (path: string, who?: string, init: RequestInit = {}) =>
  new Request(`http://x${path}`, { ...init, headers: { ...(who ? { cookie: cookies[who] } : {}), ...(init.headers as Record<string, string>) } });
const enter = async (id: string, mustChange = false) => {
  await A.upsertAccount(id, PW, mustChange);
  const r = await A.login(id, PW, "ua", { force: true });
  if (!r.ok) throw new Error(r.error);
  cookies[id] = r.cookie.split(";")[0];
};

beforeAll(async () => {
  const db = await import("@/lib/server/db");
  await db.ensureSchema();
  sql = db.db() as never;
  A = await import("@/lib/server/auth");
  const { ACCOUNTS } = await import("@/lib/config");
  const op = ACCOUNTS.find((a) => a.role === "운영자")!.id;
  await enter(op);
  cookies.op = cookies[op];
  await enter("busan");
  await enter("inje", true);
});

describe("로그인", () => {
  const post = async (body: unknown, ip?: string) =>
    (await import("@/app/api/auth/login/route")).POST(req("/api/auth/login", undefined, { method: "POST", body: JSON.stringify(body), headers: ip ? { "x-real-ip": ip } : {} }));

  it("없는 아이디와 틀린 비밀번호의 답이 글자까지 같다", async () => {
    await A.upsertAccount("hang", PW, false);
    const [a, b] = [await post({ id: "no-such-id", password: "x" }), await post({ id: "hang", password: "x" })];
    expect([a.status, await a.text()]).toEqual([b.status, await b.text()]);
    expect(a.status).toBe(401);
    await A.unlock("hang");
  });
  it("글자가 아닌 값은 400(서버 오류로 새지 않는다)", async () => {
    for (const b of [{ id: 1, password: "x" }, { id: "busan", password: { a: 1 } }, { id: ["busan"], password: "x" }, null]) expect((await post(b)).status).toBe(400);
  });
  it("같은 IP 는 1분에 20번까지, 넘으면 429 RATE_LIMITED + Retry-After. 다른 IP 는 막지 않고 IP 는 그대로 남지 않는다", async () => {
    const codes: number[] = [];
    for (let i = 0; i < 20; i++) codes.push((await post({}, "203.0.113.7")).status);
    expect(new Set(codes)).toEqual(new Set([400]));
    const over = await post({}, "203.0.113.7");
    expect(over.status).toBe(429);
    expect(Number(over.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await over.json()).toMatchObject({ code: "RATE_LIMITED", error: "요청이 너무 많습니다. 잠시 후 다시 시도해 주십시오." });
    expect((await post({}, "203.0.113.8")).status).toBe(400);
    expect(JSON.stringify(await sql.query("select key from sa_rate"))).not.toContain("203.0.113");
    // 1분이 지나면 다시 센다
    await sql.query("update sa_rate set started_at = now() - interval '61 seconds'");
    expect((await post({}, "203.0.113.7")).status).toBe(400);
  });
  it("0 이하로 두면 제한을 끈다", async () => {
    const { overLimit } = await import("@/lib/server/rateLimit");
    process.env.RATE_QUERY_PER_MINUTE = "1";
    expect(await overLimit("query", "u")).toBeNull();
    expect((await overLimit("query", "u"))?.status).toBe(429);
    process.env.RATE_QUERY_PER_MINUTE = "0";
    expect(await overLimit("query", "u")).toBeNull();
    delete process.env.RATE_QUERY_PER_MINUTE;
  });
});

describe("초기 비밀번호를 바꾸기 전", () => {
  it("업무 API 는 403 AUTH_PASSWORD_CHANGE_REQUIRED, 인증 API 는 열려 있다", async () => {
    const conv = await (await import("@/app/api/conversations/route")).GET(req("/api/conversations", "inje"));
    expect(conv.status).toBe(403);
    expect(await conv.json()).toMatchObject({ code: "AUTH_PASSWORD_CHANGE_REQUIRED", error: "초기 비밀번호를 변경한 뒤 이용할 수 있습니다." });
    expect((await (await import("@/app/api/auth/me/route")).GET(req("/api/auth/me", "inje"))).status).toBe(200);
    expect((await (await import("@/app/api/conversations/route")).GET(req("/api/conversations", "busan"))).status).toBe(200);
  });
  it("세션을 확인하는 라우트는 빠짐없이 관문을 둔다(새 라우트가 빠뜨리면 여기서 걸린다)", () => {
    const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(`${d}/${n}`).isDirectory() ? walk(`${d}/${n}`) : [`${d}/${n}`]));
    const missing = walk("src/app/api").filter((f) => f.endsWith("route.ts") && !f.includes("/api/auth/")).filter((f) => {
      const s = readFileSync(f, "utf8");
      return (s.match(/await whoami\(req\)/g) ?? []).length !== (s.match(/needPwChange\(\)/g) ?? []).length;
    });
    expect(missing).toEqual([]);
  });
});

describe("남의 질의(개발서버 RequestOwnership)", () => {
  it("읽기·중단·다시 질의 모두 404 — 있는지 없는지 구별되지 않는다", async () => {
    await A.upsertAccount("hang", PW, false);
    await enter("hang");
    await sql.query("insert into sa_agent_jobs (id, account_id, source, question_user, question_sent, request, cache_key, state) values ('own-1', 'busan', 'USER', 'q', 'q', '{}', 'k', 'DONE')");
    const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
    const get = (await import("@/app/api/agent/jobs/[id]/route")).GET;
    const cancel = (await import("@/app/api/agent/jobs/[id]/cancel/route")).POST;
    const retry = (await import("@/app/api/agent/jobs/[id]/retry/route")).POST;
    for (const call of [get, cancel, retry] as ((r: Request, c: ReturnType<typeof ctx>) => Promise<Response>)[]) {
      const mine = await call(req("/api/agent/jobs/own-1", "hang", call === get ? {} : { method: "POST" }), ctx("own-1"));
      const none = await call(req("/api/agent/jobs/none", "hang", call === get ? {} : { method: "POST" }), ctx("none"));
      expect([mine.status, await mine.text()]).toEqual([404, await none.text()]);
    }
    expect((await get(req("/api/agent/jobs/own-1", "busan"), ctx("own-1"))).status).toBe(200);
  });
});

describe("보관기간 90일", () => {
  const old = "now() - interval '91 days'", fresh = "now() - interval '89 days'";
  beforeEach(async () => {
    for (const t of ["sa_trace", "sa_t3q_issues", "sa_conversations", "sa_agent_jobs"]) await sql.query(`delete from ${t}`);
    for (const [n, at] of [["old", old], ["new", fresh]]) {
      await sql.query(`insert into sa_trace (at, account_id, api, request_id) values (${at}, 'busan', 'a', $1)`, [n]);
      await sql.query(`insert into sa_t3q_issues (job_id, account_id, issue_code, object_id, created_at) values ($1, 'busan', 'REGION_MISMATCH', 'o', ${at})`, [n]);
      await sql.query(`insert into sa_conversations (account_id, id, title, created_at, updated_at, data) values ('busan', $1, 't', ${old}, ${at}, '{}')`, [n]);
      await sql.query(`insert into sa_agent_jobs (id, account_id, source, question_user, question_sent, request, cache_key, state, created_at) values ($1, 'busan', 'USER', 'q', 'q', '{}', 'k', 'DONE', ${at})`, [n]);
    }
  });
  it("호출 기록·응답 이상·대화(마지막으로 바뀐 때)만 지우고, 받아 둔 답이 있는 질의 작업은 남긴다", async () => {
    const { purgeExpired } = await import("@/lib/server/retention");
    expect(await purgeExpired()).toEqual({ traces: 1, issues: 1, conversations: 1 });
    expect(await sql.query("select request_id from sa_trace")).toEqual([{ request_id: "new" }]);
    expect(await sql.query("select id from sa_conversations")).toEqual([{ id: "new" }]);
    expect((await sql.query("select id from sa_agent_jobs")).length).toBe(2);
    expect(await purgeExpired()).toEqual({ traces: 0, issues: 0, conversations: 0 });
  });
  it("0 이하면 지우지 않는다", async () => {
    const { purgeExpired } = await import("@/lib/server/retention");
    process.env.RETENTION_DAYS = "0";
    expect(await purgeExpired()).toEqual({ traces: 0, issues: 0, conversations: 0 });
    delete process.env.RETENTION_DAYS;
    expect((await sql.query("select 1 from sa_trace")).length).toBe(2);
  });
});

describe("추적로그 /api/trace-logs", () => {
  const list = async (who?: string) => (await import("@/app/api/trace-logs/route")).GET(req("/api/trace-logs", who));
  const read = async (date: string, who = "op") => (await import("@/app/api/trace-logs/[date]/route")).GET(req(`/api/trace-logs/${date}`, who), { params: Promise.resolve({ date }) });
  beforeAll(async () => {
    await sql.query("delete from sa_trace");
    await sql.query("delete from sa_t3q_issues");
    // 한국 시각 어제 00:00:05 (세계시로는 그제 15:00:05) — 날짜를 한국 시각으로 가르는지 본다
    const y = "((date_trunc('day', now() at time zone 'Asia/Seoul') - interval '1 day') at time zone 'Asia/Seoul')";
    await sql.query(`insert into sa_trace (at, account_id, api, intent, status, ms, q, request_id) values (${y} + interval '5 seconds', 'busan', '에이전트 질의(ASYNC)', 'USER', 'SUCCESS', 12300, '비밀스러운 질문', 'r-1')`);
    await sql.query(`insert into sa_t3q_issues (job_id, request_id, account_id, issue_code, object_id, expected, actual, created_at) values ('j', 'r-1', 'busan', 'REGION_MISMATCH', 'OBJ-1', '26', '47', ${y} + interval '9 seconds')`);
    await sql.query("insert into sa_trace (at, account_id, api, request_id) values (now() - interval '40 days', 'busan', 'a', 'too-old')");
  });
  it("운영자만 본다", async () => {
    expect((await list()).status).toBe(401);
    expect((await list("busan")).status).toBe(403);
    expect((await read("20261217", "busan")).status).toBe(403);
  });
  it("한국 시각 날짜로 묶고, 질문 글 없이 시간 차례로 적는다. 30일보다 오래된 날은 없다", async () => {
    const days = (await (await list("op")).json()) as { date: string; count: number }[];
    const [{ d }] = (await sql.query("select to_char((now() at time zone 'Asia/Seoul')::date - 1, 'YYYYMMDD') as d")) as { d: string }[];
    expect(days).toEqual([{ date: d, count: 2 }]);
    const log = (await (await read(d)).json()) as { truncated: boolean; content: string };
    expect(log.truncated).toBe(false);
    expect(log.content.split("\n")).toEqual([
      "00:00:05 · 에이전트 질의 · 계정 busan · 출처 직접 질문 · 상태 정상 · 걸린 시간 12.3초 · 요청번호 r-1",
      "00:00:09 · 응답 이상 · 계정 busan · 내용 지역 어긋남 · 대상 OBJ-1 · 보낸 조건 26 · 받은 값 47 · 요청번호 r-1",
    ]);
    expect(log.content).not.toContain("비밀스러운");
  });
  it("날짜 꼴이 아니거나 기록 없는 날은 404", async () => {
    for (const d of ["../etc", "2026121", "20200101", "20261345"]) expect((await read(d)).status).toBe(404);
  });
});
