import "server-only";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { localDb } from "./dbLocal";

/**
 * 서버 DB — Vercel에 붙인 Neon Postgres (DATABASE_URL). 연락망·상황전파 이력(D37)·대화 이력(D38)·설정·대응절차·응답검증·추적로그(D39) 저장
 * 표는 처음 쓸 때 만든다 (create if not exists) — 배포 후 별도 마이그레이션 없이 동작
 */
let client: NeonQueryFunction<false, false> | null = null;
let ready: Promise<void> | null = null;

export const hasDb = () => !!process.env.DATABASE_URL;

export function db() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("서버 DB가 연결되지 않았습니다 (DATABASE_URL 없음)");
  // 로컬 개발·하네스: pglite:<폴더> — 운영 DB 와 분리 (dbLocal.ts)
  if (url.startsWith("pglite:")) client ??= localDb(url) as unknown as NeonQueryFunction<false, false>;
  client ??= neon(url);
  return client;
}

const SCHEMA = [
  `create table if not exists sa_contact_orgs (
     org_id text primary key, rev int not null default 0, seeded_at timestamptz, updated_at timestamptz, updated_by text)`,
  `create table if not exists sa_contact_units (
     id text not null, org_id text not null, parent_id text, name text not null, kind text not null, sort int not null default 0,
     primary key (org_id, id))`,
  `create table if not exists sa_contacts (
     id text not null, org_id text not null, unit_id text not null, name text not null, title text not null default '', duty text not null default '',
     phone text not null default '', email text not null default '', office text not null default '', sort int not null default 0,
     primary key (org_id, id))`,
  `create table if not exists sa_contact_groups (
     id text not null, org_id text not null, name text not null, member_ids jsonb not null default '[]', sort int not null default 0,
     primary key (org_id, id))`,
  `create table if not exists sa_dispatches (
     id text primary key, org_id text not null, at timestamptz not null default now(), by_name text not null, by_id text not null,
     channels jsonb not null, message text not null, context text, sel jsonb not null, resend_of text,
     idem_key text not null unique, fingerprint text not null, provider text not null)`,
  `create index if not exists sa_dispatches_org_at on sa_dispatches (org_id, at desc)`,
  `create index if not exists sa_dispatches_fp on sa_dispatches (fingerprint, at desc)`,
  `create table if not exists sa_dispatch_to (
     dispatch_id text not null, contact_id text not null, channel text not null, ord int not null default 0,
     name text not null, title text not null default '', unit text not null default '', phone text not null default '', email text not null default '',
     status text not null, reason text, provider_msg_id text, requested_at timestamptz, result_at timestamptz,
     primary key (dispatch_id, contact_id, channel))`,
  `create index if not exists sa_dispatch_to_msg on sa_dispatch_to (provider_msg_id)`,
  // 대화 이력 (UFR-006-001-06) — 계정별, 대화 하나 = 한 행(질문·답변·당시 조건·참조대상 전체를 data 에)
  `create table if not exists sa_conversations (
     account_id text not null, id text not null, title text not null, region text, disaster_type text,
     created_at timestamptz not null, updated_at timestamptz not null, data jsonb not null,
     primary key (account_id, id))`,
  `create index if not exists sa_conversations_acc_upd on sa_conversations (account_id, updated_at desc)`,
  // (sa_conv_accounts — 옛 판 시연 대화 채움 표시. 2026-10-28 삭제, 배포 때 운영 DB 에서 표째 지움)
  // 설정·수정본 (D39) — 범위(scope) = acct:계정 / org:기관, 판 rev 로 충돌 확인
  `create table if not exists sa_kv (
     scope text not null, key text not null, value jsonb not null, rev int not null default 1,
     updated_at timestamptz not null default now(), updated_by text, primary key (scope, key))`,
  // 대응절차 체크 (D39) — 기관 공용, 행이 있으면 완료 (누가·언제)
  `create table if not exists sa_checks (
     scope text not null, key text not null, by_id text not null, by_name text not null, at timestamptz not null default now(),
     primary key (scope, key))`,
  // 지난 상황 (D40) — [새 상황으로 시작] 때 비우기 전 체크를 상황 하나로 보관 (items = [{key, label, step, by, at}])
  `create table if not exists sa_check_history (
     id bigserial primary key, scope text not null, prefix text, title text not null default '', note text not null default '',
     started_at timestamptz, ended_at timestamptz not null default now(), by_id text not null, by_name text not null, items jsonb not null)`,
  `create index if not exists sa_check_history_scope on sa_check_history (scope, ended_at desc)`,
  // 연계 추적로그 (D39) — 에이전트 API 응답 때 서버가 직접 기록 (운영자 조회)
  `create table if not exists sa_trace (
     id bigserial primary key, at timestamptz not null default now(), account_id text, api text, intent text, status text,
     ms int, q text, request_id text, datasets jsonb)`,
  `create index if not exists sa_trace_at on sa_trace (at desc)`,
  // 공통 관리로그 — 연락망 변경·발송·결과 수신 (UFR-009-002-01 변경이력)
  `create table if not exists sa_audit (
     id bigserial primary key, at timestamptz not null default now(), org_id text, account_id text, action text not null, detail jsonb)`,
  // ── T3Q 실연동 개편 (docs/renewal/design/02_db_design.md) ──
  `create table if not exists sa_accounts (
     id text primary key, name text not null, org text not null, role text not null, admin_code text, pw_hash text not null,
     must_change_pw boolean not null default false, failed_count int not null default 0, locked_until timestamptz,
     status text not null default 'ACTIVE', created_at timestamptz not null default now(), last_login_at timestamptz)`,
  // 계정 발급(R55, 개발서버 acc_user grad_sn·team_sn·memo·crt_user_sn) — 고정 7계정은 비어 있고 lib/config ACCOUNTS 를 쓴다
  `alter table sa_accounts add column if not exists grade int`,
  `alter table sa_accounts add column if not exists team_sn int`,
  `alter table sa_accounts add column if not exists memo text`,
  `alter table sa_accounts add column if not exists created_by text`,
  `create table if not exists sa_sessions (
     sid text primary key, account_id text not null, created_at timestamptz not null, last_seen_at timestamptz not null,
     expires_at timestamptz not null, revoked_at timestamptz, ua_hash text)`,
  `create index if not exists sa_sessions_acc on sa_sessions (account_id) where revoked_at is null`,
  // 중복 접속 확인(R53, 개발서버 acc_session.updt_de·SessionLife) — 자취(화면이 두드린 때)·끊긴 까닭(TAKEN_OVER·LOGOUT·PASSWORD·RESET)
  `alter table sa_sessions add column if not exists beat_at timestamptz`,
  `alter table sa_sessions add column if not exists revoked_reason text`,
  // 질의 작업 — raw = T3Q 최종 봉투 원문(무가공, R0·R1)
  `create table if not exists sa_agent_jobs (
     id text primary key, account_id text not null, conv_id text, turn_no int, t3q_request_id text, t3q_conversation_id text,
     source text not null, library_id text, question_user text not null, question_sent text not null, request jsonb not null,
     cache_key text not null, state text not null, t3q_status text, http_status int, raw jsonb, preview jsonb, geo jsonb,
     cached_from text, retry_of text, error_code text,
     created_at timestamptz not null default now(), submitted_at timestamptz, last_polled_at timestamptz, finished_at timestamptz, elapsed_ms int)`,
  `create index if not exists sa_agent_jobs_acc on sa_agent_jobs (account_id, created_at desc)`,
  `create index if not exists sa_agent_jobs_active on sa_agent_jobs (state) where state in ('QUEUED','SUBMITTED','RUNNING')`,
  `create index if not exists sa_agent_jobs_cache on sa_agent_jobs (cache_key, finished_at desc)`,
  `alter table sa_agent_jobs add column if not exists retries int not null default 0`,
  // C9·D5 — 답을 받은 때 발효 중이던 기상청 특보(해제 제외, [{id,type,level,regionId}]). null = 모름(조회 실패·예전 작업)
  `alter table sa_agent_jobs add column if not exists wx_seen jsonb`,
  // FUN-UFR-301009 — [중단]으로 T3Q 에 취소를 보낸 때(개발서버 CancelRequested). 보내기 전에 켜고, 거절·늦은 취소(ALREADY_COMPLETED)면 지운다.
  // 끝날 때 이 값이 있고 답이 빈 SUCCESS 면 중단(CANCELLED)으로 닫는다(lib/cancelJudge)
  `alter table sa_agent_jobs add column if not exists cancel_requested_at timestamptz`,
  // FUN-UFR-301008 — 동시 한도(계정 4·전체 8)에 막혀 줄에서 기다리기 시작한 때. 비어 있는 QUEUED 는 곧 보낼 작업(스트림을 여는 사이)이라 「대기 중입니다.」를 보이지 않는다
  `alter table sa_agent_jobs add column if not exists slot_wait_at timestamptz`,
  // FUN-UFR-302003 — 응답 객체의 지역·재난유형이 보낸 조건과 어긋난 것(개발서버 ai_t3q_response_issue · a11d572). 객체 ID·조건 값·객체 값만, 원문은 남기지 않는다
  `create table if not exists sa_t3q_issues (
     id bigserial primary key, job_id text not null, request_id text, conversation_id text, conv_id text, turn_no int, account_id text not null,
     issue_code text not null, object_id text not null, object_type text, expected text, actual text, created_at timestamptz not null default now())`,
  `create index if not exists sa_t3q_issues_at on sa_t3q_issues (created_at desc)`,
  `create table if not exists sa_feedback (
     job_id text primary key, account_id text not null, response_id text, rating text not null, comment text,
     t3q_result jsonb, rated_at timestamptz not null default now())`,
  `create table if not exists sa_ai_checks (
     check_id text primary key, account_id text not null, region_code text, trigger text not null,
     warnings_snapshot jsonb, job_id text, checked_at timestamptz not null default now())`,
  `create index if not exists sa_ai_checks_acc on sa_ai_checks (account_id, checked_at desc)`,
  // 1분 요청 횟수(lib/server/rateLimit) — 키는 「정책:해시」
  `create table if not exists sa_rate (key text primary key, started_at timestamptz not null, n int not null)`,
];

export function ensureSchema() {
  ready ??= (async () => {
    const sql = db();
    for (const s of SCHEMA) await sql.query(s);
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

export async function audit(orgId: string | null, accountId: string | null, action: string, detail: unknown) {
  await db().query("insert into sa_audit (org_id, account_id, action, detail) values ($1, $2, $3, $4)", [orgId, accountId, action, JSON.stringify(detail ?? null)]);
}
