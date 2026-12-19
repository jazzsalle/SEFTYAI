"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { useSession } from "@/lib/session";
import { isActive, receivedAt, type JobFull, type JobSummary, type T3qRef, type WxSeen } from "@/lib/jobTypes";
import { ANSWER_FAILED, BRIEF_FAILED, failureText, isAnswerOk, mappable } from "@/lib/answerText";
import { GeneratingText, jobStartedAt, jobStopped, jobWaiting, StoppedItemText, StoppedTurnText, WaitingText } from "@/lib/answerQueue";
import { fmtElapsed } from "@/lib/format";
import { activeAdvisories } from "@/lib/wxref";
import { legacyAdvIds, seenArea, wxCovers, wxTargetOfT3q, type WxTarget } from "@/lib/wxMatch";
import type { Advisory, WeatherResponse } from "@/lib/contract/agent";
import type { RefLike } from "@/lib/mapRef";
import { useExplore } from "../explore/ExploreCtx";
import { AnswerMarkdown, mdPlainText } from "./Markdown";
import DataGroupTabs from "./DataGroupTabs";
import { buildDataGroups, effectiveCondition, judgeSimilar, mismatchMarks, tabGroups } from "@/lib/dataGroups";
import { copyPlain } from "@/lib/clipboard";
import { PrivacyNote } from "./PiiMask";
import { docRows } from "@/lib/docRefs";
import DocRefs from "./DocRefs";
import ActionItems from "./ActionItems";
import { openTarget, type ActionData } from "@/lib/actionItems";
import AnswerFeedback from "./AnswerFeedback";
import FollowUps from "./FollowUps";
import DemoInfoPanel, { hasDemoInfographic } from "./DemoInfographic";
import AutoInfoPanel from "./AutoInfographic";
import CompactSummary from "../summary/CompactSummary";
import SimilarSummary from "../summary/SimilarSummary";
import { wantsSimilarSummary, withDisasterType } from "@/lib/similarCases";
import { useSummary, type SummaryState } from "../summary/useSummary";
import { basisTime } from "@/lib/summary";
import { needsCaseCards, t3qSummaryOf } from "@/lib/t3qSummary";
import "./answer.css";

export { entityLabel } from "./Markdown";

/**
 * 에이전트 답 카드 — 개발서버 AnswerPanel DoneAnswer·TurnAnswer 와 같은 모양·순서(2026-11-19 「개발서버와 동일하게」). 답 글은 개발서버와 같은 화면 처리(lib/answerText).
 * 진행 중: 기다리는 한 줄(글·경과·단계·취소) + 흐르는 글 칸 /
 * 완료: 머리(아이콘 · 재난안전 AI · 「YYYY.MM.DD HH:mm 기준」 · 도구: 접기·답변 대상·답변 복사) → (시연 그림) → 한눈 요약 → 유사사례 요약 → 답 글 →
 * [전체 보기 ▼] → 근거 문서 → 답변 대상 N곳 → 「대상지역 N곳」 → 경고 → 평가(response_id 있을 때만) → 이어서 물어보기.
 * 받지 못한 답(실패·성공 아닌 응답)은 정해 둔 문구 한 덩이와 [다시 시도](개발서버 answer-error) — 기술 사유는 내지 않는다.
 * 유엔이가 센 값·설명 문구는 두지 않는다.
 */

/**
 * 이 답을 보낸 기준지역 — 요청 query_context.region(이름·단계, 서버 재사용 기준 D5 와 같은 함수 lib/wxMatch).
 * 지역을 보내지 않았으면 전국(null), 요청이 없거나 지역 이름을 읽을 수 없으면 undefined(모름)
 */
export function regionOfRequest(request: unknown): WxTarget | null | undefined {
  if (!request || typeof request !== "object") return undefined;
  const qc = (request as { query_context?: { region?: unknown } | null }).query_context;
  return wxTargetOfT3q(qc?.region);
}

/** 이 답을 받은 때 발효 중이던 특보(서버가 남긴 목록) — 재사용이면 원래 답을 받은 때의 것. 모르면 null */
export function seenAdvisories(job: JobSummary, full?: JobFull | null): WxSeen[] | null {
  if (job.cached_from) return job.source_wx_seen ?? full?.source_wx_seen ?? null;
  return job.wx_seen ?? full?.wx_seen ?? null;
}

/**
 * 답을 받은 뒤 그 지역에 새로 발표된 특보(받은 순서 그대로) — 답을 받은 때 발효 중이던 특보 목록(seen)에 없고,
 * 기상청 발표 시각도 받은 시각(at) 뒤인 것만. 특보 현황의 발표 시각(issuedAt)은 특보마다의 시각이 아니라 현황 한 장의 시각이라
 * 그것만으로는 가리지 않는다(다른 지역 특보가 새로 나와도 시각이 바뀐다). 기준지역이면 그 기준지역을 덮는 같은 종류·단계 특보가
 * 그때 있었는지(구역 글은 특보 id 에서, 예전 시험 자료처럼 id 꼴이 다르면 시범 지역 표시로), 전국이면 같은 특보(구역 포함)가 있었는지로 본다.
 * 무엇이든 모르면(특보 조회 실패·목록 없음·시각 없음·지역 모름) 빈 목록 — 주의를 지어내지 않는다
 */
export function advisoriesAfter(weather: WeatherResponse | null | undefined, target: WxTarget | null | undefined, at: string | null, seen: WxSeen[] | null | undefined): Advisory[] {
  if (!weather?.status.ok || target === undefined || !at || !seen) return [];
  const t = Date.parse(at);
  if (!Number.isFinite(t)) return [];
  const ids = new Set(seen.map((w) => w.id));
  const known = (a: Advisory) => {
    // 전환용(임시) — 예전 판이 괄호 안 괄호 구역을 쪼개 남긴 wx_seen: 같은 구역 글의 예전 id 가 모두 있으면 그때도 발효 중이던 같은 특보
    const old = legacyAdvIds(a.type, a.level, a.area);
    if (old.length > 1 && old.every((id) => ids.has(id))) return true;
    return seen.some((w) => {
      if (!target) return w.id === a.id;
      if (w.type !== a.type || w.level !== a.level) return false;
      const area = seenArea(w);
      return area !== null ? wxCovers(area, target) : !!w.regionId && w.regionId === a.regionId;
    });
  };
  // 시연 시나리오 특보(R43)는 보지 않는다 — 재사용 기준 D5·답을 받은 때 특보(wx_seen)처럼 기상청 실시간만
  return activeAdvisories(weather, target).filter((a) => {
    if (a.scenario) return false;
    const i = Date.parse(a.issuedAt);
    return Number.isFinite(i) && i > t && !known(a);
  });
}

/** 이 화면을 연 때 — 그 전에 끝난 작업은 다시 연 대화의 턴으로 본다(실패 문구 「답변을 받지 못한 질문입니다.」) */
const PAGE_OPENED = Date.now();
const endedBefore = (at: string | null | undefined) => !!at && Date.parse(at) < PAGE_OPENED;
const p2 = (n: number) => String(n).padStart(2, "0");
/** 앱 시각 → 「2026-10-28 02:48」(이 컴퓨터 시간대). 읽지 못하면 받은 글자 그대로 */
export function fmtYmdHm(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}
/** 진행 중 경과 — 개발서버 AnswerPanel formatElapsed 그대로(「45초」·「1분 5초」, 지난 초만 · 내림) */
const fmtWaiting = (ms: number) => fmtElapsed(Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) * 1000 : 0);

/** 흐르는 글에는 답변 대상 이름을 잇지 않는다(개발서버) */
const NO_REFS: T3qRef[] = [];

/**
 * 답 카드가 서기 전 기다리는 한 줄(보내는 중·불러오는 중) — 진행 중과 같은 모양(개발서버 answer-running · briefing-item-wait), 취소 단추는 없다(작업 번호를 아직 모른다)
 */
export function AnswerWait({ text, since, brief }: { text: string; since?: string; brief?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!since) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [since]);
  const from = since ? Date.parse(since) : NaN;
  const clock = Number.isFinite(from) ? <> <strong>{fmtWaiting(now - from)}</strong></> : null;
  if (brief)
    return (
      <p className="briefing-item-wait" aria-busy="true">
        <span className="answer-spinner" aria-hidden="true" />
        {text}
        {clock}
      </p>
    );
  return (
    <div className="answer-running" aria-busy="true">
      <span className="answer-spinner" aria-hidden="true" />
      <p>{text}{clock}</p>
    </div>
  );
}

/**
 * 답변 생성 중 줄 — 「답변 생성 중 · 경과」와 [중단](개발서버 AnswerPanel RunningLine — f8956b7, FUN-UFR-303005). 안내 문구·경과 시간·[중단]만 보인다.
 * 대화창에서는 질문 띠(answer-ask-row--running) 안, 답 글 위에 선다 — 글이 길어져도 상태 줄과 [중단]이 함께 보인다.
 * since = 경과를 세기 시작한 때(상류에 보낸 때 — 줄에서 기다린 시간 제외). onCancel 이 없으면(작업 번호를 아직 모름) [중단]을 두지 않는다
 */
export function RunningLine({ since, onCancel }: { since: string; onCancel?: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="answer-running answer-running--live" aria-busy="true">
      <span className="answer-spinner" aria-hidden="true" />
      <p>
        {GeneratingText} <strong>{fmtWaiting(now - Date.parse(since))}</strong>
      </p>
      {/* 실제로 25~100초가 걸린다. 기다리다 그만둘 수 있어야 한다 */}
      {onCancel && <button type="button" className="answer-cancel" onClick={onCancel}>중단</button>}
    </div>
  );
}

/** 줄에서 차례를 기다리는 질문·항목 — 「대기 중입니다.」 + [중단](개발서버 TurnAnswer answer-waiting · BriefingItemCard 「로딩」 ②). 도는 고리·경과 시간은 없다 */
export function WaitingLine({ brief, onCancel }: { brief?: boolean; onCancel: () => void }) {
  if (brief)
    return (
      <p className="briefing-item-wait">
        {WaitingText}
        <button type="button" className="briefing-cancel" onClick={onCancel}>중단</button>
      </p>
    );
  return (
    <div className="answer-running answer-waiting">
      <p>{WaitingText}</p>
      <button type="button" className="answer-cancel" onClick={onCancel}>중단</button>
    </div>
  );
}

/**
 * noActions — 브리핑 항목 카드처럼 머리에 취소·다시 시도 단추가 따로 있는 자리에서는 카드 안 단추를 뺀다 · brief — 브리핑 항목(받지 못한 답 문구가 대화창과 다르다) ·
 * inStrip — 답변 생성 중 줄을 부르는 쪽이 질문 띠 안에 따로 그린다(대화창 — 여기서는 자라는 글만)
 */
type CardProps = { job: JobSummary; full: JobFull | undefined; compact?: boolean; noActions?: boolean; brief?: boolean; inStrip?: boolean };

/** 작업이 바뀌면(다시 질의·새로 받기) 카드 상태를 새로 시작한다 */
export default function AnswerCard(props: CardProps) {
  return <Card key={props.job.id} {...props} />;
}

/** 이 길이를 넘는 답은 접을 수 있다(개발서버 FoldAt — 2,500자) */
const FOLD_AT = 2500;

/** 「답변 대상」 한 줄 — 한눈 요약의 분류(급경사지·지하차도 …)로 묶은 대상(개발서버 AnswerTools TargetRow) */
interface TargetRow { key: string; name: string; kind: string; ref?: RefLike }

/** 한눈 요약의 분류로 대상을 묶는다 — 요약이 아직이면 빈 목록(개발서버 useAnswerTargets) */
function targetsOf(sm: SummaryState): { rows: TargetRow[]; kinds: string[] } {
  if (sm.kind !== "ok") return { rows: [], kinds: [] };
  const rows: TargetRow[] = [];
  for (const g of sm.summary.groups) for (const r of g.rows) rows.push({ key: r.id, name: r.name, kind: g.short, ref: r.ref });
  for (const r of sm.summary.others) rows.push({ key: r.id, name: r.name, kind: "기타", ref: r.ref });
  return { rows, kinds: [...new Set(rows.map((r) => r.kind))] };
}

/**
 * 받지 못한 답 — 개발서버 answer-error(설계 슬라이드 42): 머리 없이 알럿 한 덩이와 [다시 시도].
 * onRetry 가 없으면(브리핑 항목 · 다시 연 대화의 턴) 단추를 두지 않는다
 */
export function AnswerError({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <div className="answer-error" role="alert">
      <p className="answer-error-text">{text}</p>
      {onRetry && <button type="button" className="answer-retry" onClick={onRetry}>다시 시도</button>}
    </div>
  );
}

function Card({ job, full, compact, noActions, brief, inStrip }: CardProps) {
  const s = useSession();
  const x = useExplore();
  const raw = full?.raw ?? null;
  const res = raw?.result ?? null;
  const refs = useMemo(() => (res?.refs ?? []) as T3qRef[], [res]);
  const active = isActive(job.state);
  const [now, setNow] = useState(() => Date.now());
  const [folded, setFolded] = useState(false);
  const [kind, setKind] = useState<string | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const at = receivedAt(job, full);
  // 한눈 요약(개발 서버 시안 1) — 같은 refs 는 한 번만 받는다(CompactSummary 와 같은 캐시). 답변 대상 상자의 갈래도 이것으로(개발서버 useAnswerTargets)
  // T3Q result.summary 가 있는 답은 그것으로 그린다(개발서버 69175bf, FUN-UFR-303010)
  const t3qSum = useMemo(() => t3qSummaryOf(res), [res]);
  const sm = useSummary(brief ? null : refs, brief ? null : t3qSum);
  const targets = useMemo(() => targetsOf(sm), [sm]);
  const regionName = (full?.request as { query_context?: { region?: { name?: string } | null } } | undefined)?.query_context?.region?.name ?? null;
  // 유사사례 한눈 요약(개발서버 AnswerPanel caseCtx) — 사례를 물은 답이면 그 답을 보낸 조건(+ 질문에서 읽은 재난유형)으로 T3Q-04 를 부른다
  // T3Q(v0.4.8~)가 유사사례 순위를 매긴 답인지·질문에서 읽은 재난유형을 context_used 로 알려 주면 그대로 따른다(개발서버 3e03b0f, FUN-UFR-401001).
  // context_used 가 없는 옛 답만 질문 낱말로 짐작한다
  const similarCtx = useMemo(() => {
    const text = typeof res?.answer === "string" ? res.answer : "";
    if (brief || !text) return null;
    const qc = (full?.request as { query_context?: Record<string, unknown> | null } | undefined)?.query_context;
    if (!qc || typeof qc !== "object") return null;
    const judged = judgeSimilar(res?.context_used);
    if (judged) {
      if (!judged.similar) return null;
      const hasType = Array.isArray(qc.disaster_types) && qc.disaster_types.length > 0;
      return judged.disasterTypes.length > 0 && !hasType ? { ...qc, disaster_types: judged.disasterTypes } : qc;
    }
    return wantsSimilarSummary(job.question_user, text) ? withDisasterType(qc, job.question_user) : null;
  }, [brief, res, job.question_user, full?.request]);
  // 데이터군(T3Q result_groups — 개발서버 97e1fdc, FUN-UFR-303008) — 있으면 데이터군 탭, 없는 옛 답은 종전 「답변 대상」 상자.
  // 객체의 지역·재난유형이 질의 조건과 다르면 구분 표시(FUN-UFR-302003) — 비교는 T3Q 가 실제로 쓴 조건으로
  const groups = useMemo(() => {
    const sent = (full?.request as { query_context?: Record<string, unknown> | null } | undefined)?.query_context ?? null;
    const ic = (res?.context_used as { interpreted_conditions?: unknown } | null | undefined)?.interpreted_conditions;
    const cond = effectiveCondition(ic, sent);
    return buildDataGroups(res?.result_groups, res?.refs, res?.doc_refs, (r) => mismatchMarks(r, cond));
  }, [res, full?.request]);
  const [groupKey, setGroupKey] = useState<string | null>(null);

  // 진행 중은 1초마다(경과 시계)
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);

  // 다시 시도 — 브리핑 항목(머리에 따로 있음)·다시 연 대화의 턴(개발서버: 되살린 턴은 보낼 재료가 없어 단추를 두지 않는다)에는 없다
  const retry = noActions || endedBefore(job.finished_at) ? undefined : () => x.retry(job.id);

  if (active) {
    const cancel = () => s.cancel(job.id).catch(() => s.toast("중단하지 못했습니다."));
    // [중단]을 받아들여 상류의 끝을 기다리는 동안 — 이미 중단으로 보인다(받은 글은 지우고 알럿만 — 개발서버 cancelTurn). 브리핑 항목은 항목 카드가 그린다
    if (jobStopped(job)) return brief ? <p className="briefing-item-wait" role="alert">{StoppedItemText}</p> : <AnswerError text={StoppedTurnText} onRetry={retry} />;
    /*
      줄에서 차례를 기다리는 질문(화면설계서 203001 「다중 질문」 ④ · 202003 「로딩」 ②) — 「대기 중입니다.」.
      아직 시작하지 않았으므로 도는 고리도 경과 시간도 없다. 그래도 [중단]으로 줄에서 뺄 수 있다(개발서버 7405094)
    */
    if (jobWaiting(job)) return <WaitingLine brief={brief} onCancel={cancel} />;
    const ms = now - new Date(jobStartedAt(job)).getTime();
    const partial = s.live?.[job.id]?.text ?? "";
    /*
      답변 생성 중 — 개발서버 AnswerPanel·BriefingItemCard(f8956b7) 글자·순서 그대로. 대화 질문의 상태 줄 「답변 생성 중 · 경과」와 [중단]은
      질문 띠 안(page.tsx RunningLine — FUN-UFR-303005)에 서므로 여기서는 자라는 글만. 브리핑 항목은 항목 카드 안 한 줄 + 자라는 글.
      흐르는 글은 받은 글 조각 그대로(답변 대상 이름 연결 없음 — 개발서버 AnswerText 에 refs 를 주지 않는다). 끝나면 저장된 원응답으로 완성 답 카드가 이 자리를 대신한다
    */
    if (brief)
      return (
        <>
          <p className="briefing-item-wait" aria-busy="true">
            <span className="answer-spinner" aria-hidden="true" />
            {GeneratingText} <strong>{fmtWaiting(ms)}</strong>
            {/* 한 건이 1~5분 — 그만두는 것은 이 항목 하나(개발서버 briefing-cancel, 줄 안) */}
            <button type="button" className="briefing-cancel" onClick={cancel}>중단</button>
          </p>
          {partial && (
            <div className="briefing-item-streaming" aria-live="polite">
              <AnswerMarkdown text={partial} refs={NO_REFS} />
            </div>
          )}
        </>
      );
    return (
      <>
        {/* 질문 띠 밖에서 쓰는 카드(noActions 가 아닌 단독 자리)는 상태 줄을 여기에 */}
        {!inStrip && <RunningLine since={jobStartedAt(job)} onCancel={noActions ? undefined : cancel} />}
        {partial && (
          <article className="acard answer-streaming" aria-live="polite">
            <AnswerMarkdown text={partial} refs={NO_REFS} />
          </article>
        )}
      </>
    );
  }
  // 완료됐지만 원응답을 아직 못 받은 경우 — 실패가 아니라 불러오는 중
  if (job.state === "DONE" && !raw) return <AnswerWait text="답변을 불러오는 중…" brief={brief} />;
  // 정해 둔 문구만(개발서버와 같은 문장) — 서버가 준 사유·경고 글은 기술 용어가 섞여 내지 않는다
  if (job.state !== "DONE" || !raw) return <AnswerError text={failureText(job.state, endedBefore(job.finished_at))} onRetry={retry} />;
  // 성공이 아닌 응답(일부 제공 등)·답 글이 없는 응답 — 답 글을 그리지 않고 안내 문구만(개발서버 useConversation·useBriefing isSuccess · TurnAnswer)
  const answer = typeof res?.answer === "string" && res.answer ? res.answer : null;
  if (!isAnswerOk(raw.status) || !answer) return <AnswerError text={brief ? BRIEF_FAILED : ANSWER_FAILED} onRetry={retry} />;

  const refsId = `refs-${job.id}`;
  const activeRef = x.selectedKey?.startsWith(job.id + ":") ? x.selectedKey.slice(job.id.length + 1) : null;
  // 근거 문서(doc_refs) — 번호(doc)가 있는 것만 화면 안 「근거 문서」 패널로 연다
  const docList = docRows(res?.doc_refs, answer).filter((r) => r.doc);
  const docIds = docList.map((r) => r.doc as string);
  const activeDoc = x.activeEvidence?.jobId === job.id ? x.activeEvidence.doc : null;
  const basis = basisTime(at ?? job.created_at);
  const onMap = refs.filter(mappable).length;

  // 갈래를 고르면 「답변 대상」 상자로 내려가 그 갈래만 보인다(개발서버 pickKind)
  const pickKind = (k: string | null) => {
    setKind(k);
    const el = document.getElementById(refsId);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
    el?.focus({ preventScroll: true });
  };

  return (
    <article className="acard ans">
      <header className="acard-h">
        {/* AI 아이콘은 장식 — 낭독하지 않는다 */}
        <span className="acard-icon" aria-hidden="true"><SparkIcon /></span>
        <b>재난안전 AI</b>
        {/* 답변 기준시각 — 받아 둔 답이면 그 답을 처음 받은 시각(개발서버 basisTime(cachedAt ?? askedAt)) */}
        {basis && <span className="acard-at">{basis} 기준</span>}
        <AnswerTools
          long={!compact && answer.length > FOLD_AT}
          folded={folded}
          onFold={() => setFolded((v) => !v)}
          kinds={groups.length > 0 ? [] : targets.kinds}
          kind={kind}
          onKind={pickKind}
        />
      </header>

      {/* 그림을 먼저(11/2 행안부 회의 코멘트, 사용자 승인 2026-11-02) — 시연 탭 항목은 미리 만든 시연 자료, 그 밖은 받은 대상·조회 값으로 그린 답변 그림. 답 글·대상은 그대로 */}
      {hasDemoInfographic(job) ? <DemoInfoPanel job={job} /> : <AutoInfoPanel job={job} full={full} noTargets={sm.kind !== "none"} />}
      {/* 한눈 요약(시안 1 압축형) — 대상이 먼저, 답 글은 그 아래(개발서버 CompactSummary) */}
      {!brief && <CompactSummary refs={refs} summary={t3qSum} regionName={regionName} basisAt={basis} onEntity={(r) => x.openEntity(job.id, r)} onEvent={(ev) => x.openEvent(job.id, { ...ev, ctx: similarCtx ?? null })} onExpand={() => x.showSummary(job.id)} />}
      {/* 유사사례 답 — refs 가 없어 위 요약이 안 붙는다. 순위·1위 사건·답에 나온 수치(개발서버 SimilarSummary). 사건을 누르면 위치가 있으면 지도, 없으면 사건 상세 탭.
          T3Q summary 에 유사사례가 담겨 오면 위 카드가 그린다 — 20건에서 잘린 때만 T3Q-04 로 전체를 이어 보인다(개발서버 69175bf needsCaseCards) */}
      {similarCtx && needsCaseCards(t3qSum) && <SimilarSummary ctx={similarCtx} answer={answer} regionName={regionName} onEvent={(ev) => x.openEvent(job.id, ev)} />}

      {/* 개인정보 가림 안내 — T3Q 가 *** 로 가려 보낸 곳 수(없으면 그리지 않음) */}
      <PrivacyNote text={answer} />
      <div ref={bodyRef} className={folded ? "answer-body is-folded" : "answer-body"}>
        <AnswerMarkdown
          text={answer}
          refs={refs}
          activeRef={activeRef}
          onRef={(r) => x.openEntity(job.id, r)}
          docs={docIds}
          activeDoc={activeDoc}
          onDoc={(d) => {
            const row = docList.find((r) => r.doc === d);
            if (row) x.openEvidence(job.id, row, docList);
          }}
        />
      </div>
      {folded && <button type="button" className="ans-lnk" onClick={() => setFolded(false)}>전체 보기 ▼</button>}
      {/* 행동매뉴얼 대응절차(개발서버 ActionItems, 시안 1211) — 답 글 아래. 매뉴얼 없는 지역은 목록이 비어 그리지 않는다 */}
      {!brief && (
        <ActionItems
          data={res as ActionData | null}
          canOpen={(r) => openTarget(r, docList) !== null}
          onOpenPage={(r) => {
            const t = openTarget(r, docList);
            if (t) x.openEvidence(job.id, t.row, t.rows);
          }}
        />
      )}
      {/* 근거 표 · 그림 카드(개발서버 EvidenceTable · FigureCards, FUN-UFR-801007) — 쪽 단추·그림을 누르면 우측 「근거 문서」. 번호 없는 옛 꼴은 새 창 링크 */}
      <DocRefs refs={res?.doc_refs} text={answer} jobId={job.id} activeDoc={activeDoc} onOpen={(row, rows, view) => x.openEvidence(job.id, row, rows, view)} />

      {/* 데이터군 탭(T3Q result_groups) — 근거 표가 문서를 보여 주면 「근거 문서」 군은 뺀다(같은 문서를 두 번 보이지 않게). 칸이 빈 옛 답은 「답변 대상」 상자 */}
      {groups.length > 0 ? (
        <DataGroupTabs
          id={refsId}
          groups={tabGroups(groups, docList.length > 0)}
          selected={groupKey}
          onSelect={setGroupKey}
          onEntity={(r) => x.openEntity(job.id, r as unknown as T3qRef)}
          // 사건은 어느 답에서든 사건 상세(T3Q-10)로 — 유사사례 답이면 유사도 조건도 넘긴다. 아니면 지역 단위 대상으로 열려 「객체 상세가 없습니다」가 떴다(11/24 운영 점검)
          onEvent={(it) => x.openEvent(job.id, { id: it.key, label: it.name, ctx: similarCtx ?? null })}
          onDoc={(d) => {
            const row = docList.find((r) => r.doc === d);
            if (row) x.openEvidence(job.id, row, docList);
          }}
        />
      ) : (
        <AnswerTargets id={refsId} rows={targets.rows} kinds={targets.kinds} kind={kind} onKind={setKind} onEntity={(r, detail) => x.openEntity(job.id, r, detail)} />
      )}

      {/* 지도에 보일 수 있는 것만 센다(개발서버 mappableRefs) — 하나도 없으면 줄을 내지 않는다 */}
      {onMap > 0 && (
        <p className="answer-note"><strong>대상지역</strong> {onMap}곳</p>
      )}
      {/* 경고 — T3Q 문구 그대로. 정보 부족(data_gaps)·한계(limitations)는 내지 않는다(개발서버 AnswerPanel, 사용자 지시 2026-11-03) */}
      {!!raw.warnings?.length && (
        <ul className="answer-warnings">
          {raw.warnings.map((w, i) => <li key={`w${i}`}>{w.message}</li>)}
        </ul>
      )}
      {/* 답변 동작 영역(개발서버 .ans-actions — Figma 203001): 왼쪽 [복사](FUN-UFR-303006) · 오른쪽 답변 평가(T3Q-31 — response_id 가 없는 답은 자리를 내지 않는다).
          브리핑 항목 카드에는 복사가 없다(개발서버 BriefingItemCard) */}
      {(!brief || !!res?.response_id) && (
        <div className="ans-actions">
          {!brief && <AnswerCopy bodyRef={bodyRef} />}
          {!!res?.response_id && <AnswerFeedback jobId={job.id} />}
        </div>
      )}
      {/* 이어서 물어보기 — 추천 후속질문(개발서버 AnswerPanel · FUN-UFR-301003, R62). 브리핑 항목 카드에는 없다(개발서버 브리핑 결과에 onFollowUp 없음) */}
      {!brief && <FollowUps list={res?.follow_up_questions} onAsk={x.askSuggested} />}
    </article>
  );
}

/** 머리 줄 도구 — 접기 · 답변 대상(개발서버 AnswerTools). 답변 복사는 카드 아래 답변 동작 영역(AnswerCopy · FUN-UFR-303006, 개발서버 9e664db) */
function AnswerTools({ long, folded, onFold, kinds, kind, onKind }: {
  long: boolean;
  folded: boolean;
  onFold: () => void;
  kinds: string[];
  kind: string | null;
  onKind: (kind: string | null) => void;
}) {
  return (
    <div className="ans-tools" role="toolbar" aria-label="답변 도구">
      {long && <button type="button" className="ans-lnk" onClick={onFold}>{folded ? "전체 보기" : "접기"}</button>}
      {kinds.length > 0 && (
        <Menu label="답변 대상">
          {(close) => (
            <>
              <button type="button" role="menuitemradio" aria-checked={kind === null} onClick={() => { close(); onKind(null); }}>전체</button>
              {kinds.map((k) => (
                <button key={k} type="button" role="menuitemradio" aria-checked={kind === k} onClick={() => { close(); onKind(k); }}>{k}</button>
              ))}
            </>
          )}
        </Menu>
      )}
    </div>
  );
}

/**
 * 답변 복사 — 개발서버 AnswerCopy(FUN-UFR-303006 · Figma 203001 「복사」): 답 본문을 일반 텍스트 하나로(마크다운 기호 빼고 글자 그대로, 목록은 글쓴이 표지, 표는 탭 구분).
 * 텍스트 단추 + 왼쪽 복사 그림. Figma 에 완료 문구·토스트가 없어 결과는 화면낭독으로만 알린다.
 */
function AnswerCopy({ bodyRef }: { bodyRef: RefObject<HTMLDivElement | null> }) {
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => {
    if (done === null) return;
    const t = setTimeout(() => setDone(null), 2000);
    return () => clearTimeout(t);
  }, [done]);
  const copy = async () => {
    const md = bodyRef.current?.querySelector(".md");
    if (!md) return setDone("복사하지 못했습니다");
    const ok = await copyPlain(mdPlainText(md));
    setDone(ok ? "답변을 복사했습니다" : "복사하지 못했습니다");
  };
  return (
    <>
      <button type="button" className="ans-copy" aria-label="답변 복사" onClick={() => void copy()}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <path d="M5.5 5.5h7v8h-7zM3.5 10.5v-8h7" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
        복사
      </button>
      <span className="sr-only" role="status">{done ?? ""}</span>
    </>
  );
}

/** 「답변 대상」 상자 — 갈래 칩으로 거르고, 이름을 누르면 상세(지도)로 간다(개발서버 AnswerTargets) */
function AnswerTargets({ id, rows, kinds, kind, onKind, onEntity }: {
  id: string;
  rows: TargetRow[];
  kinds: string[];
  kind: string | null;
  onKind: (kind: string | null) => void;
  /** detail — [상세 보기] 단추(지도를 거치지 않고 상세 탭) */
  onEntity: (ref: RefLike, detail?: boolean) => void;
}) {
  if (rows.length === 0) return null;
  const shown = kind === null ? rows : rows.filter((r) => r.kind === kind);
  return (
    <section className="ans-refbox" id={id} tabIndex={-1} aria-label="답변 대상">
      <div className="ans-refbox-h">
        <b>답변 대상</b>
        <span className="ans-refbox-n">{shown.length}곳</span>
      </div>
      {kinds.length > 1 && (
        <div className="ans-filter" role="group" aria-label="답변 대상 갈래">
          <button type="button" className="ans-fchip" aria-pressed={kind === null} onClick={() => onKind(null)}>전체</button>
          {kinds.map((k) => (
            <button key={k} type="button" className="ans-fchip" aria-pressed={kind === k} onClick={() => onKind(k)}>{k}</button>
          ))}
        </div>
      )}
      <ul className="ans-reflist">
        {shown.map((r) => (
          <li key={r.key}>
            {r.ref ? (
              <button type="button" className="ans-lnk" onClick={() => onEntity(r.ref as RefLike)}>{r.name}</button>
            ) : (
              <span>{r.name}</span>
            )}
            <span className="ans-refkind">{r.kind}</span>
            {r.ref && <button type="button" className="ans-lnk ans-lnk--xs" onClick={() => onEntity(r.ref as RefLike, true)}>상세 보기</button>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 머리 줄 펼침 메뉴 — 바깥을 누르거나 Esc 면 닫힌다(개발서버 AnswerTools Menu) */
function Menu({ label, children }: { label: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const items = () => Array.from(box.current?.querySelectorAll<HTMLButtonElement>("[role=menu] button") ?? []);
    items()[0]?.focus();
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const list = items();
        if (!list.length) return;
        e.preventDefault();
        const i = list.indexOf(document.activeElement as HTMLButtonElement);
        list[(i + (e.key === "ArrowDown" ? 1 : list.length - 1)) % list.length]?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <span className="ans-dd" ref={box}>
      <button ref={trigger} type="button" className="ans-dd-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {label}
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
          <path d="m3 4.5 3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div className="ans-menu" role="menu" aria-label={label}>
          {children(() => {
            setOpen(false);
            trigger.current?.focus();
          })}
        </div>
      )}
    </span>
  );
}

/** AI 표시 — 개발서버 SparkIcon(18, 채운 별) */
function SparkIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M8 2 9.4 6.2 13.6 7.6 9.4 9 8 13.2 6.6 9 2.4 7.6 6.6 6.2z" fill="currentColor" />
    </svg>
  );
}

/**
 * 답 아래 경고 — T3Q 문구 그대로(제자리). id 를 주면 「경고 보기」 바로가기 대상.
 * 정보 부족(data_gaps)·한계(limitations)는 내지 않는다(개발서버 AnswerPanel, 사용자 지시 2026-11-03) — 거의 모든 답에 같은 줄
 * (「행동매뉴얼 — 원자료에 없음」·「유사사례는 예측·위험판단이 아닌 참고 정보」)이 붙어 읽히지 않고 자리만 차지한다. 원문 보기에는 남는다
 */
export function RawFoot({ raw, id }: { raw: NonNullable<JobFull["raw"]>; id?: string }) {
  if (!raw.warnings?.length) return null;
  return (
    <div className="gaps" id={id} tabIndex={id ? -1 : undefined}>
      {raw.warnings.map((w, i) => <div key={`w${i}`}>· {w.message}</div>)}
    </div>
  );
}
