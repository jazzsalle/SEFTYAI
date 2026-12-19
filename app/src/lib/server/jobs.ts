import "server-only";
import { geometryBatches, mergeGeometry, type GeometryReply } from "@/lib/geometryBatch";
import { createHash, createHmac, randomUUID } from "node:crypto";
import type { Account } from "../config";
import { newRequestId, t3q } from "../t3q/client";
import { db, ensureSchema } from "./db";
import { SCN_SOURCE } from "../scenario";
import { fetchLiveAdvisories } from "./kma";
import { traceAdd } from "./kvStore";
import { demoFor, t3qData } from "./demoMode";
import { CANCEL_SETTLE_MS, cancelAccepted, cancelLate, emptySuccess, replyCancelled } from "../cancelJudge";
import { responseIssues } from "../dataGroups";
import { actionDocOf } from "../actionItems";

/**
 * 질의 작업 (R1·R2·R8·R22) — T3Q Agent ASYNC 를 Neon 작업 표로 감싼다.
 * - 접수: 같은 키 진행 중 → 합류 / 슬롯(계정 4·전체 8) 있으면 T3Q 제출, 없으면 QUEUED
 * - 답 재사용(R52 — 개발서버 AgentQueryService·AgentCacheKey·DbAgentAnswerCache 규칙): 시연 모드(lib/server/demoMode)를 켠 동안, 운영자가 고른 대상 계정만(demoFor — R52-1).
 *   다시 쓰는 답은 켠 뒤 받은 것이면 누가 받았든(대상 아닌 계정 포함) 쓸 수 있지만, 대상 아닌 계정은 다시 쓰지 않고 늘 새로 받는다.
 *   평소에는 받아 둔 답을 주지 않는다(RAG 검증 — 사용자 지시 2026-11-06). 켠 동안 받은 답만, 받은 지 12시간 안, SUCCESS 만,
 *   첫 턴만(이어서 묻기 아님), 점검 대상 지역(시·도·영천시·인제군 — lib/aiMode aimSupported, 전국 제외)만.
 *   재사용 작업은 원래 답을 받은 시각(source_finished_at)·그때 발효 중이던 특보(source_wx_seen)를 함께 준다.
 * - 답을 받으면(DONE) 그때 발효 중인 기상청 특보 목록을 wx_seen 에 남긴다(C9·D5 「답변을 받은 뒤 특보」를 특보 발표 시각이 아니라 목록으로 가리려고)
 * - 슬롯 입장은 한 트랜잭션(advisory lock) 안에서 세고 차지한다 — 병렬 브리핑도 한도를 넘지 않는다
 * - 상태 조회(lazy 폴링): 진행 중 호출이 있으면 기다리고(배타적 폴링 권리), 없으면 T3Q 결과 조회 1회
 * - 모든 상태 전이는 "지금 상태"를 조건으로 건다(늦게 온 응답이 끝난 작업을 되살리지 않게)
 * - raw·preview·geo 는 T3Q 원응답 그대로 저장한다(R0). 여기서 답을 고치거나 다시 쓰는 코드는 두지 않는다.
 * 2026-10-28 독립 검토(37건) 반영.
 */
export type JobState = "QUEUED" | "SUBMITTED" | "RUNNING" | "DONE" | "FAILED" | "CANCELLED" | "LOST" | "TIMEOUT";
export type JobSource = "USER" | "BRIEFING" | "QUICK" | "SUGGEST" | "LIBRARY" | "FOLLOW_UP" | "AI_MODE";

export interface Job {
  id: string;
  account_id: string;
  conv_id: string | null;
  turn_no: number | null;
  t3q_request_id: string | null;
  t3q_conversation_id: string | null;
  source: JobSource;
  library_id: string | null;
  question_user: string;
  question_sent: string;
  request: Record<string, unknown>;
  cache_key: string;
  state: JobState;
  t3q_status: string | null;
  http_status: number | null;
  raw: unknown;
  preview: unknown;
  geo: unknown;
  cached_from: string | null;
  retry_of: string | null;
  retries: number;
  error_code: string | null;
  created_at: string;
  submitted_at: string | null;
  last_polled_at: string | null;
  finished_at: string | null;
  elapsed_ms: number | null;
  /** C9·D5 — 답을 받은 때(DONE 으로 끝낼 때) 발효 중이던 기상청 특보(해제 제외). null = 모름(조회 실패·지연, 열을 만들기 전 작업, 재사용 사본) */
  wx_seen: WxSeen[] | null;
  /** [중단]으로 T3Q 에 취소를 보낸 때 — 받아들여진 취소만 남는다(FUN-UFR-301009, lib/cancelJudge). 열을 만들기 전 작업은 없음 */
  cancel_requested_at?: string | null;
  /** 동시 한도에 막혀 줄에서 기다리기 시작한 때(FUN-UFR-301008). 비어 있는 QUEUED = 곧 보낼 작업 */
  slot_wait_at?: string | null;
  /** 재사용(cached_from)이면 원래 답을 받은 시각 = 원본 작업의 finished_at(D5), 재사용이 아니면 null. DB 열이 아니라 읽을 때 붙인다 */
  source_finished_at?: string | null;
  /** 재사용이면 원래 답을 받은 때의 특보(원본 작업의 wx_seen), 재사용이 아니면 null. DB 열이 아니라 읽을 때 붙인다 */
  source_wx_seen?: WxSeen[] | null;
}

/** 답을 받은 때 발효 중이던 특보 하나 — 기상청 특보 현황에서 받은 값 그대로(화면 lib/jobTypes.ts 와 같은 모양) */
export interface WxSeen {
  id: string;
  type: string;
  level: string;
  regionId: string | null;
}
/** 재사용이 아닌 작업의 원본 정보 */
const NO_SOURCE = { source_finished_at: null, source_wx_seen: null } as const;

const ACTIVE: JobState[] = ["QUEUED", "SUBMITTED", "RUNNING"];
const PER_ACCOUNT = 4;
const GLOBAL = () => Number(process.env.T3Q_MAX_GLOBAL || 8);
const POLL_THROTTLE_MS = 2500;
const POLL_TIMEOUT_MS = 8000;
const SUBMIT_TIMEOUT_MS = 12000;
/**
 * 작업 한도 8분 — 상류에 보낸 때(submitted_at)부터 센다(개발서버 appsettings T3Q:AgentJobs MaxDurationMinutes 8 — R57).
 * 줄(QUEUED)에서 기다린 시간은 넣지 않는다 — 개발서버 통합 대기열(FUN-UFR-301008 · 7405094)은 차례가 온 때 질의를 시작하므로
 * 기다리던 질문이 시작도 하기 전에 시간 초과로 끝나지 않는다. 넘기면 TIMEOUT, 기록은 개발서버 글자 그대로
 */
export const HARD_TIMEOUT_MS = 8 * 60_000;
/** 줄에서 기다리는 상한 — 차례가 오지 않는 채 버려진 작업(화면을 닫는 등)을 거두는 안전판. 화면이 기다리는 질문은 여기까지 가지 않는다 */
const QUEUE_MAX_MS = 60 * 60_000;
export const TIMEOUT_ERROR = `${HARD_TIMEOUT_MS / 60_000}분 안에 끝나지 않았습니다.`;
const LOST_RETRY_WINDOW_MS = 90_000;
/**
 * 상류가 끝을 확인해 주지 않은 채 우리가 닫은 중단(error_code USER_CANCELLED — 거절·닿지 않음·CANCEL_SETTLE_MS 초과)은 T3Q 에서 잠시 더 돌 수 있어(R8)
 * 그동안 전체 한도에 센다. 상류가 「취소됨」으로 끝낸 작업·아직 보내지 않은 대기 질문의 중단은 세지 않는다
 */
const CANCEL_COOLDOWN_MS = 120_000;
/** 개발서버 T3Q:AgentCache:TtlHours */
const CACHE_TTL_MS = 12 * 3600_000;
/** 특보 조회 — /api/weather 와 같은 60초 캐시. 답을 받을 때(wx_seen) 기다리는 상한 */
const WX_CACHE_MS = 60_000;
const WX_WAIT_MS = 3000;
const ADMIT_LOCK = 424201;

const T3Q_SOURCE: Record<JobSource, string> = {
  // LIBRARY = 예전 질문 모음 행(다시 질의할 때만) — 지금 질문 모음은 QUICK(개발서버 askLibrary).
  // SUGGEST = 추천 질문 — 우리 기록에는 「추천 질문」으로 남기고 T3Q 에는 개발서버처럼 QUICK(defdc8a askLibrary)
  USER: "USER", BRIEFING: "BRIEFING", QUICK: "QUICK", SUGGEST: "QUICK", LIBRARY: "SUGGEST", FOLLOW_UP: "FOLLOW_UP", AI_MODE: "AI_MODE",
};
const T3Q_ROLE: Record<Account["role"], string> = { 지자체: "LOCAL_GOV_OFFICER", 중앙정부: "CENTRAL_GOV_OFFICER", 운영자: "SYSTEM_OPERATOR" };

const canon = (v: unknown): string =>
  JSON.stringify(v ?? null, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));
const pseudo = (id: string) => "U-" + createHmac("sha256", process.env.SESSION_SECRET || "dev").update(id).digest("hex").slice(0, 12);

/**
 * 재사용 열쇠 — 보내는 질문 글 · 질문 출처(T3Q) · query_context · 특보(번호·종류·단계·구역) · 참조 · 이어서 묻기 대화 · AI 모드 10분 구간.
 * 계정은 들어가지 않는다. 이어서 묻기는 submitJob 이 이전 작업에서 만든 질문 글·대화를 넘긴다(없으면 입력 그대로).
 * 진행 중 합류(같은 계정)와 시연 모드 재사용이 이 열쇠를 쓴다
 */
export function cacheKeyOf(
  input: Pick<SubmitInput, "question" | "source" | "queryContext" | "weatherWarnings" | "reference">,
  o: { questionSent?: string; reference?: unknown; t3qConv?: string | null; now?: number } = {},
) {
  // AI 모드 정기 점검은 10분 단위로 새로 묻는다(R6)
  const bucket = input.source === "AI_MODE" ? Math.floor((o.now ?? Date.now()) / 600_000) : null;
  const reference = o.reference === undefined ? input.reference ?? null : o.reference;
  return createHash("sha256")
    .update([o.questionSent ?? input.question.trim(), T3Q_SOURCE[input.source], canon(withoutObservedAt(input.queryContext ?? null)), canon(warnKeys(input.weatherWarnings)), canon(reference), o.t3qConv ?? "", bucket ?? ""].join("‖"))
    .digest("hex");
}

/** 열쇠에서 기상·수문 값의 기준시각(observed_at)은 뺀다 — 창을 거치지 않은 값은 보내는 시각이 찍혀 매번 달라진다(진행 중 합류가 깨지지 않게) */
function withoutObservedAt(qc: Record<string, unknown> | null) {
  const detail = qc?.detail as { conditions?: Record<string, unknown>[] } | undefined;
  if (!qc || !detail?.conditions) return qc;
  return { ...qc, detail: { ...detail, conditions: detail.conditions.map((c) => Object.fromEntries(Object.entries(c).filter(([k]) => k !== "observed_at"))) } };
}

export interface SubmitInput {
  question: string;
  source: JobSource;
  libraryId?: string | null;
  convId?: string | null;
  turnNo?: number | null;
  queryContext?: Record<string, unknown> | null;
  weatherWarnings?: Record<string, unknown> | null;
  reference?: Record<string, unknown> | null;
  briefing?: Record<string, unknown> | null;
  quickQueryId?: string | null;
  aiMode?: Record<string, unknown> | null;
  /** 이어서 묻기 — 이전 작업 + 고른 참조 대상(R4) */
  followUp?: { jobId: string; refs?: { display_name?: string | null; entity_type?: string | null }[] } | null;
  noCache?: boolean;
  /** 시연 고정 답(질문 모음 「시연」 탭) — 이 항목에 받아 둔 답이 있으면 조건과 상관없이 그 답을 바로 쓴다. 없으면 새로 받아 고정 */
  pinId?: string | null;
  /** 고정 답을 쓰지 않고 새로 받기(받은 답이 성공이면 고정을 바꾼다) */
  pinFresh?: boolean;
  /** 시연 모드 대상 계정일 때만 받아 둔 답을 쓰고, 없거나 대상이 아니면 실시간(받아 두기 없음) — 브리핑·한눈 요약 질의 목록 */
  pinDemo?: boolean;
  /** 스트리밍(T3Q v0.4 STREAM) — 접수만 하고 제출은 화면이 여는 /api/agent/jobs/{id}/stream 이 한다. 열지 않으면 폴링이 ASYNC 로 제출 */
  stream?: boolean;
  /** 자동 조회 데이터(R3) — 라우트가 미리 받아 둔 Data API 원응답 */
  preview?: unknown;
}

/** R4 — 이어서 묻기 접두(고정 템플릿, 이전 답 본문은 넣지 않는다) */
export function followUpQuestion(prevQuestion: string, refs: { display_name?: string | null; entity_type?: string | null }[], q: string) {
  const lines = [`[이전 질문] ${prevQuestion}`];
  for (const r of refs) if (r.display_name) lines.push(`[참조 대상] ${r.display_name}${r.entity_type ? `(${r.entity_type})` : ""}`);
  lines.push(`[후속 질문] ${q}`);
  return lines.join("\n");
}

async function q<T = Job>(text: string, params: unknown[] = []) {
  await ensureSchema();
  return (await db().query(text, params)) as T[];
}

/** 재사용해도 되는 기준지역 — 개발서버 ai_region(시·도 + 영천시·인제군). 전국(지역 없음)·그 밖의 시·군·구·읍·면·동은 아님 */
export function reuseRegion(adminCode: string | null | undefined): boolean {
  if (!adminCode || !/^\d{10}$/.test(adminCode)) return false;
  return adminCode.endsWith("00000000") || adminCode === "4723000000" || adminCode === "5181000000";
}

export async function submitJob(acc: Account, input: SubmitInput): Promise<Job> {
  let questionSent = input.question.trim();
  let t3qConv: string | null = null;
  let reference = input.reference ?? null;
  if (input.followUp) {
    const [prev] = await q("select * from sa_agent_jobs where id = $1 and account_id = $2", [input.followUp.jobId, acc.id]);
    if (prev) {
      questionSent = followUpQuestion(prev.question_user, input.followUp.refs ?? [], questionSent);
      t3qConv = prev.t3q_conversation_id;
      if (input.followUp.refs?.length) reference = { ...(reference ?? {}), refs: input.followUp.refs };
    }
  }
  const request: Record<string, unknown> = {
    caller: { user_id: pseudo(acc.id), role: T3Q_ROLE[acc.role], org_admin_code: (input.queryContext?.region as { admin_code?: string })?.admin_code ?? null },
    conversation_id: t3qConv,
    turn_no: input.turnNo ?? 1,
    question: questionSent,
    question_source: T3Q_SOURCE[input.source],
    query_context: input.queryContext ?? null,
    reference,
    response_mode: input.stream ? "STREAM" : "ASYNC",
    ...(input.briefing ? { briefing: input.briefing } : {}),
    ...(input.quickQueryId ? { quick_query_id: input.quickQueryId } : {}),
    ...(input.aiMode ? { ai_mode: input.aiMode } : {}),
    ...(input.weatherWarnings ? { weather_warnings: input.weatherWarnings } : {}),
  };
  const cacheKey = cacheKeyOf(input, { questionSent, reference, t3qConv });

  const id = randomUUID();
  const base = [id, acc.id, input.convId ?? null, input.turnNo ?? null, input.source, input.libraryId ?? null, input.question.trim(), questionSent, JSON.stringify(request), cacheKey];

  // 시연 모드 대상 계정일 때만(R52-1 — 켜져 있어도 고르지 않은 계정은 늘 새로 받는다)
  const demo = await demoFor(acc.id);
  // 첫 턴만(개발서버 AgentCacheKey.IsCacheable — 이어 가는 대화는 앞 대화에 기대므로) · 점검 대상 지역만(DbAgentAnswerCache.SaveAsync — ai_region, 전국 제외)
  const reusable = !t3qConv && reuseRegion((input.queryContext?.region as { admin_code?: string } | undefined)?.admin_code);
  // 브리핑의 받아 둔 답(질문 모음 「시연」·「한눈 요약 질의」와 글이 같은 항목) — 개발서버 useBriefing 처럼 시연 모드 대상 계정일 때만, 받아 둔 답이 없으면 실시간(고정하지 않음)
  if (input.pinId && (input.source === "BRIEFING" || input.pinDemo)) {
    const pinned = demo ? await pinnedJob(input.pinId) : null;
    // 질문 글까지 같을 때만 — 글이 다르면 그 답은 이 질문의 답이 아니다(질문 글을 고친 뒤 받아 둔 옛 답 · 개발서버 storedPin pickStoredPin 6d3c72d)
    if (pinned && pinned.question_user.trim() === input.question.trim()) return copyJob(base, input, pinned);
    input = { ...input, pinId: null, pinDemo: false };
  }
  // 질문 모음 「시연」·「한눈 요약 질의」 받아 둔 답 — 받아 둔 답이 있으면 그대로(사본 행). 없으면 아래에서 새로 받고 받는 작업을 고정 대기로 둔다(개발서버 질문 모음과 같음 — 시연 모드와 무관)
  if (input.pinId && !input.pinFresh) {
    const pinned = await pinnedJob(input.pinId);
    if (pinned) return copyJob(base, input, pinned);
  }
  if (!input.noCache && !input.pinId) {
    // 시연 모드 재사용(R52) — 원래 받은 답(재사용 사본이 아닌 행)만 찾는다 — 사본의 시각으로 기간이 늘어나지 않게.
    // 답 카드는 SUCCESS 만 답으로 그린다(lib/answerText isAnswerOk) — 일부 제공 등은 재사용하지 않는다(개발서버 RememberAsync 도 SUCCESS 만)
    if (reusable && demo) {
      const [hit] = await q(
        `select * from sa_agent_jobs where cache_key = $1 and cached_from is null and state = 'DONE' and t3q_status = 'SUCCESS'
           and finished_at > $2 and finished_at >= $3 order by finished_at desc limit 1`,
        [cacheKey, new Date(Date.now() - CACHE_TTL_MS), demo.since],
      );
      if (hit) return copyJob(base, input, hit);
    }
    // 같은 계정이 같은 질문을 진행 중이면 그 작업에 합류 — 답 재사용이 아니라 같은 질의를 두 번 보내지 않는 것(우리 쪽 기능, ours-better)
    const [running] = await q(`select * from sa_agent_jobs where cache_key = $1 and account_id = $2 and state in ('QUEUED','SUBMITTED','RUNNING') limit 1`, [cacheKey, acc.id]);
    if (running) return { ...running, ...NO_SOURCE };
  }

  // 이 계정에 이미 넷이 돌거나 줄에 서 있으면 처음부터 줄에서 기다린다(slot_wait_at — 화면 「대기 중입니다.」, FUN-UFR-301008)
  const [row] = await q(
    `insert into sa_agent_jobs (id, account_id, conv_id, turn_no, source, library_id, question_user, question_sent, request, cache_key, state, preview, slot_wait_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'QUEUED',$11,
       case when (select count(*) from sa_agent_jobs where account_id = $2 and state in ('QUEUED','SUBMITTED','RUNNING')) >= $12 then now() else null end) returning *`,
    [...base, input.preview === undefined ? null : JSON.stringify(input.preview), PER_ACCOUNT],
  );
  if (input.pinId) await ensurePins();
  if (input.pinId) await q(`insert into sa_demo_pins (item_id, pending_job_id, updated_at) values ($1, $2, now())
    on conflict (item_id) do update set pending_job_id = excluded.pending_job_id, updated_at = now()`, [input.pinId, id]);
  if (input.stream) return { ...row, ...NO_SOURCE };
  return { ...((await dispatch(row)) ?? row), ...NO_SOURCE };
}

/** 받아 둔 답의 사본 행 — 재사용(cached_from)으로 표시된다 */
async function copyJob(base: unknown[], input: SubmitInput, hit: Job): Promise<Job> {
  const [row] = await q(
    `insert into sa_agent_jobs (id, account_id, conv_id, turn_no, source, library_id, question_user, question_sent, request, cache_key,
       state, t3q_status, http_status, raw, preview, geo, cached_from, t3q_conversation_id, finished_at, elapsed_ms)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'DONE',$11,$12,$13,$14,$15,$16,$17,now(),0) returning *`,
    [...base, hit.t3q_status, hit.http_status, JSON.stringify(hit.raw), JSON.stringify(input.preview ?? hit.preview), hit.geo == null ? null : JSON.stringify(hit.geo), hit.id, hit.t3q_conversation_id],
  );
  return { ...row, source_finished_at: hit.finished_at, source_wx_seen: hit.wx_seen ?? null };
}

// ── 시연 고정 답(사용자 지시 2026-11-02) — 항목마다 성공한 답 하나를 고정. 새로 받는 중인 작업이 성공하면 그것으로 바꾼다 ──
let pinsReady = false;
async function ensurePins() {
  if (pinsReady) return;
  await q(`create table if not exists sa_demo_pins (item_id text primary key, job_id text, pending_job_id text, updated_at timestamptz default now())`);
  pinsReady = true;
}
// 성공(SUCCESS)만 — 일부 제공 등은 화면이 받지 못한 답으로 그리므로(lib/answerText isAnswerOk, 2026-11-06) 재사용·고정하지 않는다
const okDone = (j?: Job) => !!j && j.state === "DONE" && j.t3q_status === "SUCCESS";

/** 항목별 고정 상태 — 받는 중인 작업이 성공으로 끝났으면 고정으로 올린다 */
export async function demoPins(): Promise<Record<string, { job: Job | null; pending: Job | null }>> {
  await ensurePins();
  const rows = await q<{ item_id: string; job_id: string | null; pending_job_id: string | null }>("select item_id, job_id, pending_job_id from sa_demo_pins");
  const ids = rows.flatMap((r) => [r.job_id, r.pending_job_id]).filter((x): x is string => !!x);
  const jobs = new Map((ids.length ? await q("select * from sa_agent_jobs where id = any($1::text[])", [ids]) : []).map((j) => [j.id, j]));
  const out: Record<string, { job: Job | null; pending: Job | null }> = {};
  for (const r of rows) {
    let job = r.job_id ? jobs.get(r.job_id) ?? null : null;
    let pending = r.pending_job_id ? jobs.get(r.pending_job_id) ?? null : null;
    if (pending && okDone(pending)) {
      await q("update sa_demo_pins set job_id = $2, pending_job_id = null, updated_at = now() where item_id = $1 and pending_job_id = $2", [r.item_id, pending.id]);
      job = pending;
      pending = null;
    }
    out[r.item_id] = { job: okDone(job ?? undefined) ? job : null, pending };
  }
  return out;
}

/** 받아 둔 답 지우기 — 질문 모음 「한눈 요약 질의」 [지우기](개발서버 DELETE /demo-pins/{id}/answer). 작업 행은 남기고 고정만 푼다(받는 중인 작업도 고정 대기에서 뺀다) */
export async function clearDemoPin(itemId: string): Promise<boolean> {
  await ensurePins();
  const rows = await q("update sa_demo_pins set job_id = null, pending_job_id = null, updated_at = now() where item_id = $1 returning item_id", [itemId]);
  return rows.length > 0;
}

async function pinnedJob(itemId: string): Promise<Job | null> {
  return (await demoPins())[itemId]?.job ?? null;
}

/**
 * 재사용 열쇠의 특보 성분 — 번호·종류·단계·구역(출처·시각은 넣지 않는다). 다만 항목이 없고 출처가 시연 시나리오이면(R45 — 끊긴 계정이 기준지역을
 * 시나리오 구역 밖으로 두고 보낸 질의) 출처를 표시해 기상청 「특보 없음」 질의와 답을 주고받지 않게 한다. 항목이 있는 열쇠(SCN-* 예열·기상청)는 그대로
 */
const warnKeys = (w?: Record<string, unknown> | null) => {
  const items = ((w?.items as { warning_key?: string; kind?: string; level?: string; area?: string }[]) ?? []).map((i) => [i.warning_key, i.kind, i.level, i.area]);
  return !items.length && w?.source === SCN_SOURCE ? [[SCN_SOURCE]] : items;
};

type LiveWeather = Awaited<ReturnType<typeof fetchLiveAdvisories>>;
let wxCache: { at: number; p: Promise<LiveWeather | null> } | null = null;

/** 기상청 특보 현황 — /api/weather 와 같은 조회(kma.ts)·같은 60초 캐시. 실패하거나 WX_WAIT_MS 안에 오지 않으면 null */
async function liveWeather(): Promise<LiveWeather | null> {
  if (!wxCache || Date.now() - wxCache.at > WX_CACHE_MS) wxCache = { at: Date.now(), p: fetchLiveAdvisories().catch(() => null) };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((res) => {
    timer = setTimeout(() => res(null), WX_WAIT_MS);
  });
  try {
    return await Promise.race([wxCache.p, late]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * C9·D5 — 지금(답을 받은 때) 발효 중인 특보(해제 제외) — 기상청 특보 현황에서 받은 값 그대로, 지역을 가리지 않고 전부. 시연 시나리오 특보는 들지 않는다(R43).
 * 조회 실패·지연(WX_WAIT_MS)이면 null(모름) — 화면은 모르면 「받은 뒤 특보」를 보이지 않는다.
 * 기상청 실시간이 끊긴 시연 계정(R45)의 작업도 그대로 남긴다 — 이 기록은 그 답을 다시 쓰는 다른 계정(source_wx_seen)과 시나리오를 끈 뒤의
 * 그 계정 화면이 쓰는 기상청 기록이고, 끊긴 화면은 시나리오 특보만 받아 「답변을 받은 뒤 특보」(시나리오 제외)가 뜨지 않는다
 */
async function wxSnapshot(): Promise<WxSeen[] | null> {
  const w = await liveWeather();
  if (!w?.ok) return null;
  return w.advisories.filter((a) => a.status !== "해제").map((a) => ({ id: a.id, type: a.type, level: a.level, regionId: a.regionId ?? null }));
}

/** 재사용 작업에 원래 답을 받은 시각·그때의 특보(원본 작업의 finished_at·wx_seen)를 붙인다 — 재사용이 아니면 null, 한 번의 조회로 */
async function withSource(rows: Job[]): Promise<Job[]> {
  const ids = [...new Set(rows.flatMap((r) => (r.cached_from ? [r.cached_from] : [])))];
  const src = new Map<string, { finished_at: string | null; wx_seen: WxSeen[] | null }>();
  if (ids.length)
    for (const s of await q<{ id: string; finished_at: string | null; wx_seen: WxSeen[] | null }>("select id, finished_at, wx_seen from sa_agent_jobs where id = any($1::text[])", [ids]))
      src.set(s.id, s);
  return rows.map((r) => {
    const s = r.cached_from ? src.get(r.cached_from) : undefined;
    return { ...r, source_finished_at: s?.finished_at ?? null, source_wx_seen: s?.wx_seen ?? null };
  });
}
const withSource1 = async (job: Job) => (await withSource([job]))[0];

/**
 * 슬롯이 있으면 T3Q 에 제출. 입장(슬롯 세기)과 차지(QUEUED→SUBMITTED)를 advisory lock 트랜잭션 한 번에 — 병렬 요청도 한도를 지킨다.
 * POST 가 끝날 때까지 폴링이 끼어들지 않도록 last_polled_at 을 제출 상한만큼 앞당겨 둔다.
 */
async function dispatch(job: Job): Promise<Job | null> {
  if (job.state !== "QUEUED") return job;
  const claimed = await claimSlot(job);
  if (!claimed) return null;
  const req = { ...claimed.request, response_mode: "ASYNC" };
  let r = await t3q<{ status?: string }>("POST", "/agent/query", req, { requestId: claimed.t3q_request_id!, timeoutMs: SUBMIT_TIMEOUT_MS });
  // 닿지 못했거나 T3Q 가 봉투 없는 서버 오류(500 Internal server error — 2026-11-02 간헐)를 주면 한 번 더
  if (r.http === 0 || (r.http >= 500 && !r.envelope)) {
    await new Promise((res) => setTimeout(res, r.http === 0 ? 1000 : 2000));
    r = await t3q("POST", "/agent/query", req, { requestId: claimed.t3q_request_id!, timeoutMs: SUBMIT_TIMEOUT_MS });
  }
  return (await submitted(job.id, r.http, r.envelope, r.body, r.error)) ?? claimed;
}

/** 제출 응답 처리 — 202 면 진행 중, 아니면 그 응답이 곧 결과(오류 봉투 포함) — 그대로 저장, 추적로그에도 남긴다 */
async function submitted(id: string, http: number, envelope: boolean, body: unknown, error?: string): Promise<Job | null> {
  if (http === 202) {
    const [u] = await q(`update sa_agent_jobs set state = 'RUNNING', last_polled_at = now() where id = $1 and state = 'SUBMITTED' returning *`, [id]);
    return u ?? (await q("select * from sa_agent_jobs where id = $1", [id]))[0] ?? null;
  }
  return (await finish(id, envelope && http === 200 ? "DONE" : "FAILED", {
    http, raw: body ?? undefined, status: (body as { status?: string } | null)?.status, error: envelope ? undefined : error ?? "SUBMIT_FAILED",
  })) ?? null;
}

/**
 * 슬롯 차지(QUEUED→SUBMITTED) — 한도 안이고 이 계정에서 먼저 줄에 선 작업이 없으면 차지한 행, 아니면 null.
 * 보낸 순서대로(FUN-UFR-301008 「보낸 순서대로 처리」) — 같은 계정의 더 먼저 선 QUEUED 가 있으면 앞지르지 않는다.
 * 차지하지 못하면 줄에서 기다리기 시작한 때(slot_wait_at)를 남긴다 — 화면이 「대기 중입니다.」로 보인다
 */
async function claimSlot(job: Job): Promise<Job | null> {
  await ensureSchema();
  const sql = db();
  const [, rows] = (await sql.transaction([
    sql.query("select pg_advisory_xact_lock($1)", [ADMIT_LOCK]),
    sql.query(
      `update sa_agent_jobs set state = 'SUBMITTED', submitted_at = now(), last_polled_at = now() + interval '30 seconds', t3q_request_id = $2
        where id = $1 and state = 'QUEUED'
          and not exists (select 1 from sa_agent_jobs o where o.account_id = $3 and o.state = 'QUEUED' and o.id <> $1 and o.created_at < $7)
          and (select count(*) from sa_agent_jobs where account_id = $3 and state in ('SUBMITTED','RUNNING')) < $4
          and (select count(*) from sa_agent_jobs where state in ('SUBMITTED','RUNNING'))
            + (select count(*) from sa_agent_jobs where state = 'CANCELLED' and error_code = 'USER_CANCELLED' and submitted_at is not null and finished_at > $5) < $6
        returning *`,
      [job.id, newRequestId(), job.account_id, PER_ACCOUNT, new Date(Date.now() - CANCEL_COOLDOWN_MS), GLOBAL(), new Date(job.created_at)],
    ),
  ])) as unknown as [unknown, Job[]];
  if (rows[0]) return rows[0];
  await q("update sa_agent_jobs set slot_wait_at = coalesce(slot_wait_at, now()) where id = $1 and state = 'QUEUED'", [job.id]);
  return null;
}

// ── 스트리밍(T3Q v0.4 STREAM) — /api/agent/jobs/{id}/stream 이 쓴다. 끊기면 같은 request_id 를 폴링(advance)이 이어 받는다 ──
const STREAM_GRACE_MS = 6000;
const STREAM_HOLD = "45 seconds";

/**
 * 화면이 스트림을 열 때 — 본인의 대기 작업이면 슬롯을 차지해 돌려준다(아니면 null → 화면은 폴링).
 * 자리가 없어 줄에서 기다리면 화면이 폴링마다 다시 연다(lib/session) — 그때마다 스트림 유예(STREAM_GRACE_MS)를 새로 세어
 * 자리가 나도 폴링이 ASYNC 로 앞질러 보내지 않게 한다(차례가 온 질문도 글이 흘러오게 — FUN-UFR-301008·303005)
 */
export async function claimStream(acc: Account, id: string): Promise<Job | null> {
  const [job] = await q("select * from sa_agent_jobs where id = $1 and account_id = $2 and state = 'QUEUED'", [id, acc.id]);
  if (!job) return null;
  const claimed = await claimSlot(job);
  if (claimed) await q(`update sa_agent_jobs set last_polled_at = now() + interval '${STREAM_HOLD}' where id = $1`, [id]);
  else await q("update sa_agent_jobs set last_polled_at = now() where id = $1 and state = 'QUEUED'", [id]);
  return claimed;
}

/** 스트림이 살아 있는 동안 폴링이 T3Q 를 따로 부르지 않게 미룬다. meta 를 받으면 진행 중·대화 번호 */
export async function streamAlive(id: string, conv?: string | null) {
  await q(
    `update sa_agent_jobs set state = case when state = 'SUBMITTED' then 'RUNNING' else state end, t3q_conversation_id = coalesce($2, t3q_conversation_id),
       last_polled_at = now() + interval '${STREAM_HOLD}' where id = $1 and state in ('SUBMITTED','RUNNING')`,
    [id, conv ?? null],
  );
}

/** event: final(01-A 응답 JSON — 정본)을 그대로 저장. 「취소됨」(job_status CANCELLED)이면 중단으로, 받아들인 취소 뒤 답이 빈 SUCCESS 도 중단으로(finishRow) */
export async function streamFinal(id: string, body: { status?: string; conversation_id?: string } | null) {
  const envelope = !!body && typeof body === "object" && "schema_version" in body;
  const state: JobState = !envelope ? "FAILED" : replyCancelled(body) ? "CANCELLED" : "DONE";
  const done = await finish(id, state, { http: 200, raw: body ?? undefined, status: body?.status, conv: body?.conversation_id, error: envelope ? undefined : "STREAM_FINAL_INVALID" });
  if (done?.state === "DONE") await prefetchGeo(done).catch((e) => console.error("[jobs] geo", e));
  return done;
}

/** 스트림이 아닌 응답(오류·202)을 받았을 때 — 일반 제출과 같이 처리 */
export const streamNotSse = submitted;

/** T3Q 에 닿지 못한 경우 — 슬롯을 돌려놓아 폴링이 ASYNC 로 제출하게 */
export async function streamAbort(id: string) {
  await q(`update sa_agent_jobs set state = 'QUEUED', t3q_request_id = null, submitted_at = null, last_polled_at = null where id = $1 and state = 'SUBMITTED'`, [id]);
}

/**
 * 근거 문서(doc_refs) 조회에 쓸 T3Q request_id — 그 답을 실제로 받은 작업의 것.
 * 받아 둔 답의 사본(cached_from — 시연 고정 답·재사용)은 request_id 가 없어 원본 작업의 것을 쓴다.
 * 내 작업(운영자는 모두)만, 그리고 그 답의 doc_refs 에 있는 doc(·figure)만 연다 — 주소를 손으로 바꿔 다른 쪽을 열 수 없게.
 */
export async function docRefTarget(acc: Account, id: string, doc: string, figure?: string): Promise<{ requestId: string } | { error: 404 | 409 }> {
  const [job] = await q("select * from sa_agent_jobs where id = $1 and (account_id = $2 or $3)", [id, acc.id, acc.role === "운영자"]);
  if (!job) return { error: 404 };
  const refs = ((job.raw as { result?: { doc_refs?: { doc?: string; figures?: { figure?: string }[] }[] } } | null)?.result?.doc_refs ?? []);
  const hit = Array.isArray(refs) ? refs.find((d) => d?.doc === doc) : undefined;
  // 대응절차(action_items)의 근거 쪽은 doc_refs 에 없고 그 쪽 주소만 올 수 있다 — 이 답이 실어 준 번호면 연다(쪽 본문만, 그림은 없음)
  const actions = (job.raw as { result?: { action_items?: { evidence_ref?: { url?: string | null } | string | null }[] } } | null)?.result?.action_items;
  const byAction = !hit && figure === undefined && Array.isArray(actions) && actions.some((a) => typeof a?.evidence_ref === "object" && actionDocOf(a.evidence_ref?.url) === doc);
  if (!byAction && (!hit || (figure !== undefined && !(hit.figures ?? []).some((f) => f?.figure === figure)))) return { error: 404 };
  let requestId = job.t3q_request_id;
  if (!requestId && job.cached_from) {
    const [src] = await q<{ t3q_request_id: string | null }>("select t3q_request_id from sa_agent_jobs where id = $1", [job.cached_from]);
    requestId = src?.t3q_request_id ?? null;
  }
  return requestId ? { requestId } : { error: 409 };
}

/** 상태 조회 — 필요하면 T3Q 를 한 번 폴링 (lazy) */
export async function getJob(acc: Account, id: string): Promise<Job | null> {
  const [job] = await q("select * from sa_agent_jobs where id = $1 and (account_id = $2 or $3)", [id, acc.id, acc.role === "운영자"]);
  if (!job) return null;
  const out = await advance(job);
  // 같은 계정의 대기열·방치 작업도 조금씩 진행(lazy sweep)
  sweep(acc.id, id).catch((e) => console.error("[jobs] sweep", e));
  return withSource1(out);
}

/** 받아들인 취소가 CANCEL_SETTLE_MS 를 넘겼는가 — 상류가 끝을 알려 주지 않아도 중단으로 닫을 때 */
const cancelSettled = (job: Job) => !!job.cancel_requested_at && Date.now() - new Date(job.cancel_requested_at).getTime() > CANCEL_SETTLE_MS;

async function advance(job: Job): Promise<Job> {
  if (job.state === "QUEUED") {
    // 스트림으로 받기로 한 작업은 화면이 스트림을 열 시간을 준다(그 뒤에도 안 열면 ASYNC 로 제출). 줄에서 기다리는 동안 화면이 다시 열 때마다(claimStream) 새로 센다
    const since = new Date(job.last_polled_at ?? job.created_at).getTime();
    if ((job.request as { response_mode?: string } | null)?.response_mode === "STREAM" && Date.now() - since < STREAM_GRACE_MS) return job;
    // 버려진 대기 작업만 끝낸다(안전판 — 기다린 시간은 작업 한도 8분에 넣지 않는다)
    if (Date.now() - new Date(job.created_at).getTime() > QUEUE_MAX_MS) return (await finish(job.id, "TIMEOUT", { error: "QUEUE_TIMEOUT" })) ?? job;
    return (await dispatch(job)) ?? (await q("select * from sa_agent_jobs where id = $1", [job.id]))[0] ?? job;
  }
  if (job.state === "DONE") return retryGeo(job);
  if (job.state !== "RUNNING" && job.state !== "SUBMITTED") return job;
  // 배타적 폴링 권리 — 진행 중인 결과 조회가 있으면(last_polled_at 이 미래) 기다린다
  const [claimed] = await q(
    `update sa_agent_jobs set last_polled_at = now() + interval '${Math.ceil(POLL_TIMEOUT_MS / 1000)} seconds'
      where id = $1 and state in ('SUBMITTED','RUNNING') and (last_polled_at is null or last_polled_at < $2) returning *`,
    [job.id, new Date(Date.now() - POLL_THROTTLE_MS)],
  );
  if (!claimed) {
    // 스트림이 붙들고 있어도 받아들인 취소가 오래 끝나지 않으면 중단으로 닫는다(자리를 돌려준다)
    if (cancelSettled(job)) return (await finish(job.id, "CANCELLED", { error: "USER_CANCELLED" })) ?? job;
    return job;
  }
  // 8분은 상류에 보낸 때부터(줄에서 기다린 시간 제외)
  const overdue = Date.now() - new Date(claimed.submitted_at ?? claimed.created_at).getTime() > HARD_TIMEOUT_MS;
  const r = await t3q<{ status?: string; conversation_id?: string; result?: { job_status?: string; refs?: unknown[] } }>("GET", `/agent/query/${claimed.t3q_request_id}`, undefined, { timeoutMs: POLL_TIMEOUT_MS });
  await q("update sa_agent_jobs set last_polled_at = now() where id = $1 and state in ('SUBMITTED','RUNNING')", [job.id]);
  // 아직 진행 중이거나 일시 장애 — 8분을 넘겼을 때만 취소·시간 초과(답이 이미 있으면 위에서 받았다 — T3Q 에 먼저 묻는다, R22)
  if (r.http === 202 || r.http === 0 || !r.envelope) {
    if (cancelSettled(claimed)) return (await finish(job.id, "CANCELLED", { error: "USER_CANCELLED" })) ?? claimed;
    if (!overdue) return { ...claimed, last_polled_at: new Date().toISOString() };
    await t3q("POST", `/agent/query/${claimed.t3q_request_id}/cancel`, { reason: "TIMEOUT" }, { timeoutMs: POLL_TIMEOUT_MS });
    return (await finish(job.id, "TIMEOUT", { error: TIMEOUT_ERROR })) ?? claimed;
  }
  const js = r.body?.result?.job_status;
  if (js === "NOT_FOUND") {
    // T3Q 가 작업을 잃었다(재시작 등). 90초 안이면 같은 작업 행을 다시 대기열에 — 화면이 같은 작업을 계속 따라간다
    if (Date.now() - new Date(claimed.created_at).getTime() < LOST_RETRY_WINDOW_MS && (claimed.retries ?? 0) < 1) {
      const [again] = await q(
        `update sa_agent_jobs set state = 'QUEUED', t3q_request_id = null, submitted_at = null, last_polled_at = null, retries = retries + 1, error_code = 'RESUBMITTED_AFTER_LOST'
          where id = $1 and state in ('SUBMITTED','RUNNING') returning *`,
        [job.id],
      );
      if (again) return (await dispatch(again)) ?? again;
    }
    return (await finish(job.id, "LOST", { http: r.http, raw: r.body, status: r.body?.status, error: "LOST" })) ?? claimed;
  }
  if (js === "CANCELLED") return (await finish(job.id, "CANCELLED", { http: r.http, raw: r.body, status: r.body?.status })) ?? claimed;
  const done = await finish(job.id, r.http === 200 ? "DONE" : "FAILED", { http: r.http, raw: r.body, status: r.body?.status, conv: r.body?.conversation_id });
  if (done?.state === "DONE") await prefetchGeo(done).catch((e) => console.error("[jobs] geo", e));
  return (await q("select * from sa_agent_jobs where id = $1", [job.id]))[0] ?? done ?? claimed;
}

/**
 * 끝내기 — 아직 진행 중인 작업만(이미 끝난 작업을 늦은 응답이 덮지 않게). 바뀐 경우에만 추적로그. 답을 받았으면(DONE) 그때 발효 중인 특보도 남긴다.
 * 받아들인 취소(cancel_requested_at)가 있는 작업에 답이 빈 SUCCESS 가 오면 DONE 이 아니라 중단(CANCELLED)으로 닫는다(개발서버 WasCancelled — FUN-UFR-301009).
 * 답을 받아 끝난 작업(DONE)은 응답 객체가 보낸 조건과 어긋났는지 가려 연계로그에 적는다(FUN-UFR-302003 — 받아 둔 답의 사본은 여기를 지나지 않는다)
 */
async function finish(id: string, state: JobState, o: { http?: number; raw?: unknown; status?: string; conv?: string; error?: string }) {
  const wx = state === "DONE" ? await wxSnapshot() : null;
  const u = await finishRow(id, state, o, wx, state === "DONE" && emptySuccess(o.raw));
  if (u) {
    traceAdd({
      accountId: u.account_id, api: "에이전트 질의(ASYNC)", intent: u.source, status: u.t3q_status ?? u.state, ms: u.elapsed_ms ?? 0, q: u.question_sent,
      requestId: u.t3q_request_id ?? u.id, datasets: [`job:${u.id}`, ...(((u.raw as { result?: { refs?: unknown[] } } | null)?.result?.refs?.length ?? 0) ? [`refs:${(u.raw as { result: { refs: unknown[] } }).result.refs.length}`] : [])],
    }).catch(() => {});
    if (u.state === "DONE") await logIssues(u);
  }
  return u;
}

async function finishRow(id: string, state: JobState, o: { http?: number; raw?: unknown; status?: string; conv?: string; error?: string }, wx: WxSeen[] | null, emptyOk = false): Promise<Job | undefined> {
  // $10 = 답이 빈 SUCCESS — 받아들인 취소가 있으면 중단. 경과는 상류에 보낸 때부터(줄에서 기다린 시간 제외)
  const [u] = await q(
    `update sa_agent_jobs set state = case when $10::boolean and cancel_requested_at is not null then 'CANCELLED' else $2 end,
       http_status = coalesce($3, http_status), raw = coalesce($4, raw), t3q_status = coalesce($5, t3q_status),
       t3q_conversation_id = coalesce($6, t3q_conversation_id), error_code = $7, finished_at = now(),
       elapsed_ms = least((extract(epoch from now() - coalesce(submitted_at, created_at)) * 1000)::int, coalesce($8::int, 2147483647)),
       wx_seen = case when $10::boolean and cancel_requested_at is not null then null else $9::jsonb end
     where id = $1 and state in ('QUEUED','SUBMITTED','RUNNING') returning *`,
    [id, state, o.http ?? null, o.raw === undefined ? null : JSON.stringify(o.raw), o.status ?? null, o.conv ?? null, o.error ?? null,
      state === "DONE" ? ((o.raw as { meta?: { elapsed_ms?: number } } | null)?.meta?.elapsed_ms ?? null) : null,
      wx === null ? null : JSON.stringify(wx), emptyOk],
  );
  return u;
}

/**
 * 응답 객체의 지역·재난유형 어긋남을 sa_t3q_issues 에 적는다(개발서버 DbT3qIssueLog — a11d572). 화면 구분 표시와 같은 규칙(lib/dataGroups responseIssues).
 * 요청 ID·대화·턴·계정·코드·객체 ID·조건 값·객체 값만 — 답 원문은 남기지 않는다. 적지 못해도 답은 이미 받았다 — 실패는 삼킨다
 */
async function logIssues(job: Job) {
  try {
    const sent = (job.request as { query_context?: Record<string, unknown> | null } | null)?.query_context ?? null;
    const issues = responseIssues(sent, job.raw);
    if (!issues.length) return;
    const cut = (v: string | null, n: number) => (v == null || v === "" ? null : v.slice(0, n));
    for (const i of issues)
      await q(
        `insert into sa_t3q_issues (job_id, request_id, conversation_id, conv_id, turn_no, account_id, issue_code, object_id, object_type, expected, actual)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [job.id, cut(job.t3q_request_id, 40), cut(job.t3q_conversation_id, 40), job.conv_id, job.turn_no, job.account_id, i.code, cut(i.objectId, 60), cut(i.objectType, 30), cut(i.expected, 100), cut(i.actual, 100)],
      );
  } catch (e) {
    console.error("[jobs] issue log", job.id, (e as Error).message);
  }
}

type RefRow = { ref: string; map?: { key?: string; value?: string } };
const refsOf = (job: Job) => ((job.raw as { result?: { refs?: RefRow[] } })?.result?.refs ?? []).filter((r) => r.map?.value);

/** 완료 답의 refs → EXT-01 도형 저장(지도 즉시 표시용, 도형 값은 받은 그대로) */
async function prefetchGeo(job: Job) {
  const refs = refsOf(job);
  if (!refs.length) return;
  const items = refs.slice(0, 300).map((r) => ({ ref: r.ref, key: r.map!.key ?? "", value: String(r.map!.value) }));
  // 큰 면(사건 묶음·하천·침수지도)은 따로 묻는다 — 늦거나 실패해도 먼저 온 핀은 남는다(개발서버 lib/geometryBatch).
  // 답 응답을 붙잡지 않게 여기서는 둘 다 짧게 기다리고, 못 받은 큰 면은 화면이 /api/t3q/geometry 로 길게 다시 묻는다(heavy_failed)
  const replies = await Promise.all(
    geometryBatches(items).map(async (b) => {
      const g = await t3qData<GeometryReply>(job.account_id, "POST", "/spatial-objects/geometry", { items: b.items }, { timeoutMs: POLL_TIMEOUT_MS }).catch(() => null);
      return { heavy: b.heavy, body: g?.envelope ? (g.body as GeometryReply) : null };
    }),
  );
  const geo = mergeGeometry(replies);
  if (geo) await q("update sa_agent_jobs set geo = $2 where id = $1", [job.id, JSON.stringify(geo)]);
}

/** 도형 선조회가 실패했던 완료 작업 — 30초에 한 번까지 다시 시도(캐시로 복사된 작업 포함) */
async function retryGeo(job: Job): Promise<Job> {
  if (job.geo != null || !refsOf(job).length) return job;
  const [claimed] = await q(
    `update sa_agent_jobs set last_polled_at = now() where id = $1 and geo is null and (last_polled_at is null or last_polled_at < $2) returning *`,
    [job.id, new Date(Date.now() - 30_000)],
  );
  if (!claimed) return job;
  await prefetchGeo(claimed).catch((e) => console.error("[jobs] geo retry", e));
  return (await q("select * from sa_agent_jobs where id = $1", [job.id]))[0] ?? job;
}

async function sweep(accountId: string, skip: string) {
  const rows = await q(
    `select * from sa_agent_jobs where account_id = $1 and id <> $2 and state in ('QUEUED','RUNNING','SUBMITTED')
       and (last_polled_at is null or last_polled_at < $3) order by created_at limit 2`,
    [accountId, skip, new Date(Date.now() - 15_000)],
  );
  for (const r of rows) await advance(r);
}

/**
 * 아무 계정이든 방치된(60초 넘게 폴링 안 된) 진행 작업을 조금씩 진행 — 소유자가 화면을 닫아도 결과를 거두고 슬롯을 돌려준다(R22).
 * 함수 시간 한도 안에서 끝나도록 시간 예산(budgetMs)을 넘기면 멈춘다.
 */
export async function sweepAny(limit = 3, budgetMs = 6000) {
  const t0 = Date.now();
  const rows = await q(
    `select * from sa_agent_jobs where state in ('QUEUED','RUNNING','SUBMITTED') and (last_polled_at is null or last_polled_at < $1) order by created_at limit ${Math.max(1, Math.min(limit, 10))}`,
    [new Date(Date.now() - 60_000)],
  );
  let n = 0;
  for (const r of rows) {
    if (Date.now() - t0 > budgetMs) break;
    await advance(r).catch((e) => console.error("[jobs] sweepAny advance", r.id, e));
    n++;
  }
  return n;
}

export async function listJobs(acc: Account, o: { active?: boolean; limit?: number; all?: boolean } = {}) {
  const lim = Math.min(o.limit ?? 50, 200);
  if (o.all && acc.role === "운영자")
    return withSource(await q(`select * from sa_agent_jobs ${o.active ? "where state = any($1)" : "where $1::text[] is not null"} order by created_at desc limit ${lim}`, [ACTIVE]));
  return withSource(
    await q(
      `select * from sa_agent_jobs where account_id = $1 ${o.active ? "and state = any($2)" : "and $2::text[] is not null"} order by created_at desc limit ${lim}`,
      [acc.id, ACTIVE],
    ),
  );
}

/**
 * [중단](FUN-UFR-301009 — 개발서버 AgentJobs.CancelAsync 208a63a·d366880·6b4f9ac).
 *  · 줄에서 기다리던 질문(QUEUED) — 상류에 보낸 적이 없으니 바로 중단으로 닫는다(그사이 보냈으면 아래 길로)
 *  · 보낸 질문 — 취소 표시(cancel_requested_at)를 먼저 켜고 T3Q 에 취소를 보낸 뒤 cancel_result 를 읽는다.
 *    받아들였으면 표시를 둔 채 끝은 상류의 마지막 응답으로 정한다(job_status CANCELLED · 답이 빈 SUCCESS → 중단, 답이 있으면 그 답 — finishRow).
 *    늦은 취소(ALREADY_COMPLETED)면 표시를 지우고 답을 그대로 받는다. 거절·닿지 않음이면 사용자가 멈춘 것이므로 우리 쪽에서 중단으로 닫는다
 *    (개발서버는 표시만 되돌리고 화면이 중단으로 보인다 — 우리는 화면이 작업 상태를 따르므로 닫는다)
 */
export async function cancelJob(acc: Account, id: string) {
  const read = async () => (await q("select * from sa_agent_jobs where id = $1 and (account_id = $2 or $3)", [id, acc.id, acc.role === "운영자"]))[0] ?? null;
  let job = await read();
  if (!job) return null;
  if (!ACTIVE.includes(job.state)) return withSource1(job);
  if (job.state === "QUEUED") {
    const [u] = await q(
      `update sa_agent_jobs set state = 'CANCELLED', error_code = 'USER_CANCELLED', finished_at = now(), elapsed_ms = 0 where id = $1 and state = 'QUEUED' returning *`,
      [id],
    );
    if (u) return withSource1(u);
    job = await read();
    if (!job || !ACTIVE.includes(job.state)) return job ? withSource1(job) : null;
  }
  const [marked] = await q(
    `update sa_agent_jobs set cancel_requested_at = coalesce(cancel_requested_at, now()) where id = $1 and state in ('SUBMITTED','RUNNING') returning *`,
    [id],
  );
  if (!marked) return (job = await read()) ? withSource1(job) : null;
  if (!marked.t3q_request_id) return withSource1((await finish(id, "CANCELLED", { error: "USER_CANCELLED" })) ?? marked);
  const r = await t3q("POST", `/agent/query/${marked.t3q_request_id}/cancel`, { reason: "USER_CANCELLED" }, { timeoutMs: POLL_TIMEOUT_MS });
  if (cancelLate(r.http, r.body)) {
    // 늦은 취소 — 그 질의는 이미 답을 만들었다. 표시를 지우고 폴링·스트림이 답을 받게 둔다
    await q("update sa_agent_jobs set cancel_requested_at = null where id = $1 and state in ('SUBMITTED','RUNNING')", [id]);
    job = await read();
    return job ? withSource1(job) : null;
  }
  if (!cancelAccepted(r.http, r.body)) return withSource1((await finish(id, "CANCELLED", { error: "USER_CANCELLED" })) ?? (await read()) ?? marked);
  // 받아들였다 — 상류의 마지막 응답으로 끝을 정한다(한 번 바로 물어본다. 스트림이 붙들고 있으면 스트림의 final 이)
  await q("update sa_agent_jobs set last_polled_at = null where id = $1 and state in ('SUBMITTED','RUNNING') and last_polled_at < now()", [id]);
  const now = (await read()) ?? marked;
  const out = ACTIVE.includes(now.state) ? await advance(now).catch(() => now) : now;
  return withSource1(out);
}

/**
 * 다시 질의 — 원래 보낸 요청(이어서 묻기 접두·특보·브리핑·빠른질의·대화 번호 포함)을 그대로 새 작업으로 보낸다(캐시 쓰지 않음).
 * 화면은 그 턴의 작업 ID 를 새 작업으로 바꾼다.
 */
export async function retryJob(acc: Account, id: string): Promise<Job | null> {
  const [old] = await q("select * from sa_agent_jobs where id = $1 and account_id = $2", [id, acc.id]);
  if (!old) return null;
  const [row] = await q(
    `insert into sa_agent_jobs (id, account_id, conv_id, turn_no, source, library_id, question_user, question_sent, request, cache_key, state, preview, retry_of, slot_wait_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'QUEUED',$11,$12,
       case when (select count(*) from sa_agent_jobs where account_id = $2 and state in ('QUEUED','SUBMITTED','RUNNING')) >= $13 then now() else null end) returning *`,
    [randomUUID(), old.account_id, old.conv_id, old.turn_no, old.source, old.library_id, old.question_user, old.question_sent, JSON.stringify(old.request), old.cache_key,
      old.preview == null ? null : JSON.stringify(old.preview), old.id, PER_ACCOUNT],
  );
  return { ...((await dispatch(row)) ?? row), ...NO_SOURCE };
}

/** 예상 대기 — 최근 완료 20건 중앙값(ms) */
export async function medianMs(): Promise<number | null> {
  const rows = await q<{ elapsed_ms: number }>(
    `select elapsed_ms from sa_agent_jobs where state = 'DONE' and cached_from is null and elapsed_ms > 0 order by finished_at desc limit 20`,
  );
  if (!rows.length) return null;
  const v = rows.map((r) => r.elapsed_ms).sort((a, b) => a - b);
  return v[Math.floor(v.length / 2)];
}

/** 화면용 — 큰 열(request·raw·preview·geo)은 상세 조회 때만 */
export function jobSummary(j: Job) {
  const { raw, preview, geo, request, ...rest } = j;
  void raw; void preview; void geo; void request;
  return rest;
}

/** 자동 조회 데이터 원응답 저장(접수와 동시에 받아 온 것) — 돌려주는 작업에도 재사용 정보(source_finished_at)를 붙인다 */
export async function setPreview(id: string, preview: unknown) {
  const [u] = await q("update sa_agent_jobs set preview = $2 where id = $1 returning *", [id, JSON.stringify(preview)]);
  return u ? withSource1(u) : null;
}
