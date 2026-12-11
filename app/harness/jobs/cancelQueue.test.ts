// 하네스 — 통합 대기열(FUN-UFR-301008)·중단(301009)·응답 불일치 기록(302003)을 서버 작업 표에서(개발서버 7405094 · 7b124a7 · f8956b7 의 동작을 우리 구조로).
// 메모리 Postgres(PGlite) + T3Q 녹화 재생(replay — 처음 두 번 조회는 202, 녹화본에 없는 취소 요청은 503).
// npx vitest run harness/jobs/cancelQueue
import { beforeAll, describe, expect, it, vi } from "vitest";
import { cancelAccepted, cancelLate, cancelledByReply, cancelResultOf, emptySuccess, replyCancelled, replyHasAnswer } from "@/lib/cancelJudge";

vi.mock("@/lib/server/kma", () => ({
  fetchLiveAdvisories: async () => ({ ok: true, message: "발효 특보 없음", advisories: [], preliminary: [] }),
}));

process.env.DATABASE_URL = "pglite:memory://";
process.env.T3Q_MODE = "replay";
process.env.T3Q_MAX_GLOBAL = "8";

type Jobs = typeof import("@/lib/server/jobs");
type Account = import("@/lib/config").Account;
let J: Jobs;
let sql: { query: (t: string, p?: unknown[]) => Promise<Record<string, unknown>[]> };
let busan: Account;
let inje: Account;

beforeAll(async () => {
  const db = await import("@/lib/server/db");
  await db.ensureSchema();
  sql = db.db() as never;
  J = await import("@/lib/server/jobs");
  const { ACCOUNTS } = await import("@/lib/config");
  busan = ACCOUNTS.find((a) => a.id === "busan")!;
  inje = ACCOUNTS.find((a) => a.id === "inje")!;
});

const row = async (id: string) => (await sql.query("select * from sa_agent_jobs where id = $1", [id]))[0];
const BUSAN_QC = { region: { admin_code: "2600000000", level: "SIDO", name: "부산광역시" } };
const env = (result: Record<string, unknown>) => ({ schema_version: "2.0", status: "SUCCESS", result, data_gaps: [], warnings: [], meta: { source: "T3Q" } });

describe("중단 판정(개발서버 AgentJobs IsCancelAccepted · WasCancelled — lib/cancelJudge)", () => {
  it("취소 요청을 받아들였는가 — 2xx 이고 ALREADY_COMPLETED 가 아니면(칸이 없어도 2xx 면 받아들임). 칸은 맨 위 또는 result 안", () => {
    expect(cancelAccepted(200, { cancel_result: "CANCELLED" })).toBe(true);
    expect(cancelAccepted(202, { result: { cancel_result: "CANCEL_REQUESTED" } })).toBe(true);
    expect(cancelAccepted(200, null)).toBe(true);
    expect(cancelAccepted(200, { cancel_result: "ALREADY_COMPLETED" })).toBe(false);
    expect(cancelAccepted(503, null)).toBe(false);
    expect(cancelAccepted(0, null)).toBe(false);
    expect(cancelLate(200, { result: { cancel_result: "ALREADY_COMPLETED" } })).toBe(true);
    expect(cancelLate(404, { cancel_result: "ALREADY_COMPLETED" })).toBe(false);
    expect(cancelResultOf({ cancel_result: "A", result: { cancel_result: "B" } })).toBe("A");
  });

  it("중단으로 끝났는가 — job_status CANCELLED, 또는 취소를 받아들인 뒤 답이 빈 SUCCESS. 늦은 취소로 답이 왔으면 답을 그대로", () => {
    expect(replyCancelled(env({ job_status: "CANCELLED" }))).toBe(true);
    expect(emptySuccess(env({ answer: "  " }))).toBe(true);
    expect(emptySuccess(env({ answer: "답" }))).toBe(false);
    expect(replyHasAnswer(env({ answer: "답" }))).toBe(true);
    expect(cancelledByReply(env({ answer: "" }), true)).toBe(true);
    expect(cancelledByReply(env({ answer: "" }), false)).toBe(false);
    expect(cancelledByReply(env({ answer: "늦게 온 답" }), true)).toBe(false);
    expect(cancelledByReply(env({ job_status: "CANCELLED" }), false)).toBe(true);
  });
});

describe("통합 대기열 · 중단(서버 작업 표)", () => {
  it("계정 동시 한도(4)를 넘긴 질문은 줄에서 기다린다(slot_wait_at — 화면 「대기 중입니다.」) · 자리가 나면 보낸 순서대로(먼저 기다린 것부터)", async () => {
    const first = [];
    for (let i = 0; i < 4; i++) first.push(await J.submitJob(busan, { question: `대기열 시험 ${i}`, source: "USER", noCache: true, queryContext: BUSAN_QC }));
    for (const j of first) expect(["SUBMITTED", "RUNNING"]).toContain((await row(j.id)).state);
    expect(first.every((j) => j.slot_wait_at == null)).toBe(true);
    const fifth = await J.submitJob(busan, { question: "대기열 시험 5", source: "USER", noCache: true, queryContext: BUSAN_QC });
    const sixth = await J.submitJob(busan, { question: "대기열 시험 6", source: "USER", noCache: true, queryContext: BUSAN_QC });
    expect((await row(fifth.id)).state).toBe("QUEUED");
    expect((await row(fifth.id)).slot_wait_at).not.toBeNull();
    expect((await row(sixth.id)).slot_wait_at).not.toBeNull();
    // 한 자리가 났다 — 늦게 온 여섯째가 먼저 읽혀도 다섯째를 앞지르지 않는다
    await sql.query("update sa_agent_jobs set state = 'DONE', finished_at = now() where id = $1", [first[0].id]);
    await J.getJob(busan, sixth.id);
    expect((await row(sixth.id)).state).toBe("QUEUED");
    await J.getJob(busan, fifth.id);
    expect(["SUBMITTED", "RUNNING"]).toContain((await row(fifth.id)).state);
    // 줄에서 기다리던 질문의 [중단] — 보내지 않고 바로 중단(경과 0)
    const c = await J.cancelJob(busan, sixth.id);
    expect(c?.state).toBe("CANCELLED");
    const r6 = await row(sixth.id);
    expect(r6.error_code).toBe("USER_CANCELLED");
    expect(Number(r6.elapsed_ms)).toBe(0);
    expect(r6.submitted_at).toBeNull();
    await sql.query("update sa_agent_jobs set state = 'DONE', finished_at = now() where account_id = 'busan' and state in ('SUBMITTED','RUNNING')");
  });

  it("보낸 질문의 [중단] — 표시를 먼저 남기고 상류에 취소를 건다. 상류가 받지 못하면(닿지 않음) 바로 중단으로 닫는다", async () => {
    const j = await J.submitJob(inje, { question: "중단 시험", source: "USER", noCache: true });
    expect((await row(j.id)).t3q_request_id).toBeTruthy();
    const c = await J.cancelJob(inje, j.id);
    expect(c?.state).toBe("CANCELLED");
    const r = await row(j.id);
    expect(r.error_code).toBe("USER_CANCELLED");
    expect(r.cancel_requested_at).not.toBeNull();
  });

  it("스트림 final — 표시가 있고 답이 빈 SUCCESS 는 중단, 표시가 없거나 답이 있으면(늦은 취소) 답을 그대로 · job_status CANCELLED 는 중단", async () => {
    const make = async (mark: boolean) => {
      const j = await J.submitJob(inje, { question: `final 시험 ${Math.random()}`, source: "USER", noCache: true });
      await sql.query(`update sa_agent_jobs set state = 'RUNNING', cancel_requested_at = ${mark ? "now()" : "null"} where id = $1`, [j.id]);
      return j.id;
    };
    const a = await make(true);
    await J.streamFinal(a, env({ answer: "" }));
    expect((await row(a)).state).toBe("CANCELLED");
    expect((await row(a)).wx_seen).toBeNull();
    const b = await make(false);
    await J.streamFinal(b, env({ answer: "" }));
    expect((await row(b)).state).toBe("DONE");
    const c = await make(true);
    await J.streamFinal(c, env({ answer: "늦게 온 답" }));
    expect((await row(c)).state).toBe("DONE");
    const d = await make(false);
    await J.streamFinal(d, env({ job_status: "CANCELLED" }));
    expect((await row(d)).state).toBe("CANCELLED");
  });

  it("응답 불일치 기록(302003 — 개발서버 ResponseConsistency) — 끝난(DONE) 답만, 보낸 지역 밖 객체를 남긴다 · 중단·실패는 남기지 않는다", async () => {
    const j = await J.submitJob(busan, { question: "불일치 시험", source: "USER", noCache: true, queryContext: BUSAN_QC });
    await sql.query("update sa_agent_jobs set state = 'RUNNING' where id = $1", [j.id]);
    const refs = [
      { ref: "r1", entity_id: "E-OUT", entity_type: "RISK_AREA", region: { admin_code: "5180000000" } },
      { ref: "r2", entity_id: "E-IN", entity_type: "RISK_AREA", region: { admin_code: "2635000000" } },
    ];
    await J.streamFinal(j.id, env({ answer: "답", refs }));
    const issues = await sql.query("select * from sa_t3q_issues where job_id = $1", [j.id]);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ issue_code: "REGION_MISMATCH", object_id: "E-OUT", object_type: "RISK_AREA", expected: "2600000000", actual: "5180000000", account_id: "busan" });
    // 중단으로 끝난 답은 남기지 않는다
    const k = await J.submitJob(busan, { question: "불일치 시험 중단", source: "USER", noCache: true, queryContext: BUSAN_QC });
    await sql.query("update sa_agent_jobs set state = 'RUNNING' where id = $1", [k.id]);
    await J.streamFinal(k.id, env({ job_status: "CANCELLED", answer: "", refs }));
    expect(await sql.query("select * from sa_t3q_issues where job_id = $1", [k.id])).toHaveLength(0);
  });
});
