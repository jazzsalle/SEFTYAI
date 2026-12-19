import "server-only";
import type { JobSource, JobState } from "../jobTypes";
import { STATE_LABEL, sourceLabel } from "../jobTypes";
import { statusKo } from "../labels";
import type { TraceLogContent, TraceLogDay } from "../traceLog";
import { db, ensureSchema } from "./db";

/**
 * 날짜별 추적로그(FUN-UFR-907003) — 개발서버 TraceLogStore 는 서버 디스크의 날짜별 파일을 읽는다.
 * Vercel 은 디스크에 쓴 파일이 남지 않으므로, 이미 쌓고 있는 연계 호출 기록(sa_trace)과 응답 이상 기록(sa_t3q_issues)을 한국 시각 날짜로 묶어 보여 준다.
 * 개발서버와 같이 최근 30일, 질문·답변 글은 싣지 않는다.
 */
export const TRACE_LOG_DAYS = 30;
export const TRACE_LOG_MAX = 2000;

const KST = "at time zone 'Asia/Seoul'";
const FIRST = `((now() ${KST})::date - ${TRACE_LOG_DAYS - 1})`;

export async function traceLogDays(): Promise<TraceLogDay[]> {
  await ensureSchema();
  return (await db().query(
    `select to_char(d, 'YYYYMMDD') as date, count(*)::int as count from (
       select (at ${KST})::date as d from sa_trace union all select (created_at ${KST})::date from sa_t3q_issues) x
     where d >= ${FIRST} group by d order by d desc`,
  )) as TraceLogDay[];
}

interface Line { hms: string; kind: "call" | "issue"; account: string | null; request_id: string | null; intent: string | null; status: string | null; ms: number | null; a: string | null; b: string | null; c: string | null }

const ISSUE_KO: Record<string, string> = { REGION_MISMATCH: "지역 어긋남", DISASTER_TYPE_MISMATCH: "재난유형 어긋남" };
const lineOf = (r: Line) =>
  [
    r.hms,
    r.kind === "call" ? "에이전트 질의" : "응답 이상",
    `계정 ${r.account ?? "-"}`,
    ...(r.kind === "call"
      ? [`출처 ${sourceLabel(r.intent as JobSource)}`, `상태 ${STATE_LABEL[r.status as JobState] ?? statusKo(r.status)}`, `걸린 시간 ${((r.ms ?? 0) / 1000).toFixed(1)}초`]
      : [`내용 ${ISSUE_KO[r.status ?? ""] ?? r.status}`, `대상 ${r.a}`, `보낸 조건 ${r.b ?? "-"}`, `받은 값 ${r.c ?? "-"}`]),
    `요청번호 ${r.request_id ?? "-"}`,
  ].join(" · ");

/** 하루치. 날짜 모양이 아니거나 보관 범위 밖·기록 없는 날이면 null */
export async function traceLogRead(date: string): Promise<TraceLogContent | null> {
  if (!/^\d{8}$/.test(date)) return null;
  const day = (await traceLogDays()).find((d) => d.date === date);
  if (!day) return null;
  // 날짜 → 시각 범위로 바꿔 찾는다(색인 sa_trace_at 을 쓰게)
  const from = `(to_timestamp($1, 'YYYYMMDD')::timestamp ${KST})`;
  const rows = (await db().query(
    `select to_char(t ${KST}, 'HH24:MI:SS') as hms, kind, account, request_id, intent, status, ms, a, b, c from (
       select at as t, id, 'call' as kind, account_id as account, request_id, intent, status, ms, null as a, null as b, null as c
         from sa_trace where at >= ${from} and at < ${from} + interval '1 day'
       union all
       select created_at, id, 'issue', account_id, request_id, null, issue_code, null, object_id, expected, actual
         from sa_t3q_issues where created_at >= ${from} and created_at < ${from} + interval '1 day') x
     order by t desc, kind, id desc limit ${TRACE_LOG_MAX}`,
    [date],
  )) as Line[];
  return { ...day, truncated: day.count > rows.length, content: rows.reverse().map(lineOf).join("\n") };
}
