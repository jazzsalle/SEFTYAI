import "server-only";
import { db, ensureSchema, hasDb } from "./db";

/**
 * 보관기간(기본 90일)을 넘긴 자료 지우기 — 개발서버 RetentionPurger. 환경변수 RETENTION_DAYS 로 바꾸고 0 이하면 지우지 않는다.
 *  · 연계 호출 기록(sa_trace) — 적은 때 · 응답 이상 기록(sa_t3q_issues) — 적은 때 · 대화 이력(sa_conversations) — 마지막으로 바뀐 때
 * 지우지 않는 것: 질의 작업과 답 원문(sa_agent_jobs — 시연에 받아 둔 답·응답 검증 근거가 여기 있다), 운영 기록(sa_audit), 연락망·발송 이력, 설정.
 * 개발서버는 매일 03:30 에 돌지만 우리는 늘 떠 있는 서버가 없어 요청이 올 때 한 시간에 한 번 돈다(aiMode aimPurge 와 같은 방식).
 */
export interface RetentionResult { traces: number; issues: number; conversations: number }
const NONE: RetentionResult = { traces: 0, issues: 0, conversations: 0 };

export function retentionDays(): number {
  const v = process.env.RETENTION_DAYS?.trim();
  return v && Number.isInteger(Number(v)) ? Number(v) : 90;
}

export async function purgeExpired(): Promise<RetentionResult> {
  const days = retentionDays();
  if (days <= 0) return NONE;
  await ensureSchema();
  const del = async (table: string, col: string) =>
    ((await db().query(
      `with d as (delete from ${table} where ${col} < now() - make_interval(days => $1) returning 1) select count(*)::int as n from d`, [days],
    )) as { n: number }[])[0]?.n ?? 0;
  const out = {
    traces: await del("sa_trace", "at"),
    issues: await del("sa_t3q_issues", "created_at"),
    conversations: await del("sa_conversations", "updated_at"),
  };
  // 횟수 제한을 센 행(rateLimit.ts) — 하루 지난 것은 쓸모가 없다
  await db().query("delete from sa_rate where started_at < now() - interval '1 day'");
  if (out.traces + out.issues + out.conversations > 0) console.info(`[retention] ${days}일 지난 자료 삭제 — 호출 기록 ${out.traces} · 응답 이상 ${out.issues} · 대화 ${out.conversations}`);
  return out;
}

let ranAt = 0;
/** 한 시간에 한 번만. 실패해도 부른 쪽을 막지 않는다 */
export async function purgeHourly(): Promise<void> {
  if (!hasDb() || Date.now() - ranAt < 3_600_000) return;
  ranAt = Date.now();
  await purgeExpired().catch((e) => console.error("[retention]", (e as Error).message));
}
