/**
 * AI 모드 상황점검 — 개발서버(kjw `998facb`)를 복제한 규칙 (R52). 화면·서버가 함께 쓴다(브라우저 전용 코드 없음).
 * 개발서버 원본: Dsai.Portal.Bll/AiMode/AiModeService.cs · AiModeSchedule.cs · Dsai.Portal.Api/AiMode/T3qAiModeAgent.cs ·
 * appsettings.json AiMode · 프런트 features/aiMode/*
 *
 * - 점검 대상(ai_region) = 시·도 + 영천시·인제군. 전국·그 밖의 시·군·구·읍·면·동은 쓸 수 없다(「AI 모드를 실행할 수 없습니다」).
 * - 배경 점검 지역(AiMode:Groups) — 접속자와 무관하게 10분마다 지역 공용으로 점검한다. 그룹 둘이 5분씩 엇갈린다.
 *   그 밖의 점검 대상 지역은 켜 둔 화면이 10분마다 점검을 건다(사용자별).
 * - 특보가 바뀌었는지와 관계없이 10분마다 묻는다(개발서버 8756667·5d4d40a — FUN-UFR-202001). 특보 서명(발효 특보 번호 정렬 해시)은 묻는 이유(FIRST·WARNING_CHANGED·SCHEDULED) 표시에만 쓴다.
 * - 발효 특보가 있으면 특보마다 따로 묻고(동시 4), 받은 답 = 그 특보 카드의 「AI 안내」. 특보가 없으면 한 번.
 */
import type { T3qSummary } from "./t3qSummary";
import type { Advisory, WeatherResponse } from "./contract/agent";
import { baseToT3q, baseWire, type BaseRegion, type BaseWire } from "./baseRegion";
import { activeAdvisories } from "./wxref";
import { wxTargetOfT3q } from "./wxMatch";

/** AI 모드 공통 질의(10-29 합의) — 개발서버 AiMode:Question 과 글자까지 같다 */
export const AIM_Q =
  "제공된 기상특보 정보를 기준으로, 해당 지역 담당자가 지금 먼저 확인할 내용을 알려 주십시오. 발효 중인 특보가 있으면 특보마다 2문장 이내(공백 포함 80자 내외)로만 쓰고, 제목·과거 사례·근거 목록은 쓰지 마십시오. 발효 중인 특보가 없으면 대응 검토가 필요한 사유를 확인하지 못했다는 점검 결과만 1문장으로 쓰십시오. 제공되지 않은 관측값이나 피해 발생 여부는 추정하지 마십시오.";
export const AIM_PROMPT_ID = "AIM-PROMPT-01";
/** 정기 점검 간격(분) — AiMode:IntervalMin */
export const AIM_INTERVAL_MIN = 10;
/** 특보별 질의 동시 수 — T3qAiModeAgent.MaxParallel */
export const AIM_PARALLEL = 4;
/** 특보 안내 글자 상한 — ai_mode_guide.message 칸 크기 */
export const AIM_GUIDE_MAX = 500;
/** 점검 기록 보존 일수 — AiMode:RetentionDays */
export const AIM_RETENTION_DAYS = 30;
/** 배경 점검 지역에서 화면이 결과를 다시 읽는 간격 — useAiMode ReadEveryMs */
export const AIM_READ_EVERY_MS = 2 * 60_000;
/** 특보 카드 자동 넘김 — AiModeModal SlideMs */
export const AIM_SLIDE_MS = 3000;

/** 배경 점검 그룹(AiMode:Groups) — 행정동코드 10자리 */
export const AIM_GROUPS: { name: string; codes: string[] }[] = [
  { name: "부산·영천·인제·서울", codes: ["2600000000", "4723000000", "5181000000", "1100000000"] },
  { name: "대구·인천·광주·대전·울산", codes: ["2700000000", "2800000000", "2900000000", "3000000000", "3100000000"] },
];
/** 배경 점검 지역의 이름(T3Q region.name — 시·도부터 이은 이름) — 크론이 화면 없이 회차를 걸 때 쓴다 */
export const AIM_NAMES: Record<string, string> = {
  "2600000000": "부산광역시", "4723000000": "경상북도 영천시", "5181000000": "강원특별자치도 인제군", "1100000000": "서울특별시",
  "2700000000": "대구광역시", "2800000000": "인천광역시", "2900000000": "광주광역시", "3000000000": "대전광역시", "3100000000": "울산광역시",
};
/** 시·도가 아니면서 점검 대상인 곳(배경 점검에 적어 둔 시·군) — 영천시·인제군 */
const AIM_SIGUNGU = new Set(["47230", "51810"]);

export const code10 = (code: string) => code.padEnd(10, "0");

/** 이 기준지역으로 AI 모드를 쓸 수 있는가 — 시·도, 또는 영천시·인제군(읍·면·동은 아님) */
export function aimSupported(base: BaseWire | null | undefined): boolean {
  if (!base) return false;
  if (base.level === "SIDO") return true;
  return base.level === "SIGUNGU" && AIM_SIGUNGU.has(base.code);
}

/**
 * AI 모드가 점검할 지역 차례 — 기준지역 그 자체, 그다음 그 시·도(개발서버 aiModeCandidates — f8956b7, FUN-UFR-101002·201001·201002).
 * 전국(없음)은 빈 목록 — 전국에서는 AI 모드를 쓸 수 없다
 */
export function aimCandidates(base: BaseRegion | null | undefined): BaseWire[] {
  const self = baseWire(base);
  if (!base || !self) return [];
  return self.level === "SIDO" ? [self] : [self, { code: base.sido.code, name: base.sido.name, level: "SIDO" }];
}

/**
 * 실제로 점검하는 지역 — 기준지역이 점검 대상에 없으면 그 시·도(시·군·구·읍·면·동에서도 AI 모드는 켜진 채 그 시·도로 점검,
 * 화면설계서 v1.6 SCR-UNE-202001 ①-⑦). 전국이면 null
 */
export function aimTargetOf(base: BaseRegion | null | undefined): BaseWire | null {
  return aimCandidates(base).find(aimSupported) ?? null;
}

/* ── 점검 요청 시각(개발서버 aiModeTarget nextCheckDelayMs — 7f64a48, FUN-UFR-202001) ── */

/** 서버의 다음 점검 시각에서 이만큼 지난 뒤 묻는다 — 서버·화면 시계 차이와 판단 경계를 덮는다 */
export const AIM_AFTER_DUE_MS = 3000;
/** 서버 점검이 아직 끝나지 않아 같은 점검이 돌아왔을 때 다시 묻는 간격과 횟수(최대 3분) */
export const AIM_RETRY_MS = 15_000;
export const AIM_MAX_RETRIES = 12;
/** 너무 잦은 호출을 막는 최소 간격 */
export const AIM_MIN_DELAY_MS = 5000;

/**
 * 다음 요청까지 기다릴 시간 — 받은 점검의 다음 점검 시각이 지나자마자(+3초) 묻는다. 그 시각에 물었는데 같은 점검이 돌아오면
 * 15초마다 다시(최대 3분), 다음 점검 시각을 모르면(결과 없음·통신 실패) 예전 간격(배경 지역 2분 · 그 밖 10분)
 */
export function aimNextDelayMs(o: { managed: boolean; nextCheckDe: string | null | undefined; same: boolean; retries: number; now: number }): number {
  const fallback = o.managed ? AIM_READ_EVERY_MS : AIM_INTERVAL_MIN * 60_000;
  const due = o.nextCheckDe ? new Date(o.nextCheckDe).getTime() : Number.NaN;
  if (o.same && o.retries < AIM_MAX_RETRIES && !Number.isNaN(due) && due <= o.now) return AIM_RETRY_MS;
  if (Number.isNaN(due)) return fallback;
  const wait = due - o.now + AIM_AFTER_DUE_MS;
  // 다음 점검 시각이 지났는데도 같은 점검만 돌아오면(서버가 멈춤) 더 조르지 않고 예전 간격으로
  if (wait < AIM_MIN_DELAY_MS && o.same) return fallback;
  return Math.max(AIM_MIN_DELAY_MS, wait);
}

/** 배경 점검 그룹 번호 — 없으면 -1(켜 둔 화면이 직접 점검) */
export function aimGroupOf(adminCode10: string): number {
  return AIM_GROUPS.findIndex((g) => g.codes.includes(adminCode10));
}

/**
 * 그룹 회차의 시작 시각(ms) — AiModeSchedule.CronOf 와 같은 셈: 주기 10분, 그룹 수로 나눈 만큼 엇갈림(두 그룹이면 0·10·20… / 5·15·25…분).
 * 매시 정각 기준이라 시간대와 무관하다(한국 시간은 UTC+9 정시)
 */
export function aimSlotStart(group: number, now = Date.now(), interval = AIM_INTERVAL_MIN, groups = AIM_GROUPS.length): number {
  const step = Math.min(60, Math.max(1, interval)) * 60_000;
  const offset = groups <= 1 ? 0 : Math.floor((group * Math.min(60, Math.max(1, interval))) / groups) * 60_000;
  return Math.floor((now - offset) / step) * step + offset;
}

/** 점검이 근거로 삼은 특보 한 건 — 개발서버 AiModeWarningView */
export interface AimWarning {
  warningKey: string;
  kind: string;
  level: string;
  areaName: string;
  effectiveDe: string | null;
  /** 신규 · 변경 · null(유지). 「새 특보」 배지가 이 값을 본다(해제는 보내지 않는다 — WarningChange) */
  changeType: string | null;
  /** 시연 시나리오 특보(R43) */
  scenario?: boolean;
}
/** 특보 한 건에 대한 AI 안내 — 그 특보만 실어 물은 답 글(앞뒤 공백만 걷고 500자까지) */
export interface AimGuide {
  sortNo: number;
  warningKey: string;
  kind: string;
  level: string;
  areaName: string;
  message: string;
  /** 그 특보 답의 정보 부족 글(T3Q info_gaps) — 받은 때만 */
  infoGaps?: string[];
  /** 안내의 근거(T3Q warning_guides[].evidence_refs) — 받은 때만 */
  evidence?: string[];
  /** 그 특보 답의 한눈 요약(T3Q result.summary) — 구분(groups)이 있을 때만 */
  summary?: T3qSummary;
}
/** 기준지역의 가장 최근 점검 — 개발서버 AiModeStatus */
export interface AimView {
  checkId: string;
  adminCode: string;
  regionName: string;
  /** FIRST · SCHEDULED · WARNING_CHANGED */
  triggerType: string;
  status: "DONE" | "FAILED";
  noWarningMessage: string | null;
  guides: AimGuide[];
  warnings: AimWarning[];
  /** SUCCESS · FAILED — 특보 0건이 「조용하다」인지 「조회 실패」인지 */
  collectStatus: string | null;
  checkedDe: string | null;
  lastCheckDe: string | null;
  nextCheckDe: string | null;
}
/** /api/ai-mode 응답 */
export interface AimResponse {
  supported: boolean;
  /** 배경 점검 지역(지역 공용) — 화면은 읽기만 */
  managed: boolean;
  /** 점검이 도는 중(서버) */
  running: boolean;
  view: AimView | null;
}

/** 경보 먼저, 같으면 최근 발효 순 — 특보 띠와 같은 차례 */
export function sortAimWarnings<T extends Pick<AimWarning, "level" | "effectiveDe">>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => Number(b.level === "경보") - Number(a.level === "경보") || (b.effectiveDe ?? "").localeCompare(a.effectiveDe ?? ""));
}

/** 기준 시각에 보낼 특보 — 해제는 보내지 않는다(WarningChange). 변경은 그대로, 새로 뜬 것은 신규 */
const changeOf = (a: Advisory) => (a.isNew ? "신규" : a.status === "변경" ? "변경" : null);
/** 특보 한 건 → 점검의 특보 한 건(점검과 1분 확인이 같은 꼴로 견주게 — 개발서버 toAiModeWarning) */
export const aimWarningOf = (a: Advisory): AimWarning => ({
  // 구역 이름·발효 시각은 특보코드 칸(개발서버 WarningItem.AreaName·EffectiveDe), 없으면 구역 글·대표 시각
  warningKey: a.id, kind: a.type, level: a.level, areaName: a.areaName ?? a.area, effectiveDe: a.effectiveAt ?? a.issuedAt ?? null, changeType: changeOf(a), ...(a.scenario ? { scenario: true } : {}),
});

/** 점검 지역에 걸린 특보 — 해제 제외, 특보 구역이 그 지역을 덮는 것만(화면 특보 줄과 같은 lib/wxMatch). 서버 점검과 화면 1분 확인이 같은 셈을 쓴다 */
export function aimAdvisoriesFor(weather: WeatherResponse | null | undefined, base: BaseWire): Advisory[] {
  const target = wxTargetOfT3q(baseToT3q(base));
  return target === undefined ? [] : activeAdvisories(weather, target);
}

/**
 * 특보별 질의의 답 → 특보별 안내 줄(개발서버 AiModeGuideRows — f8956b7). 질의가 성공한 특보는 답이 비어도 줄을 남긴다(안내 글 빈 문자열) —
 * 창은 줄이 있고 글이 비면 「이 특보에 대한 AI 안내가 없습니다.」, 줄이 없으면(그 특보 질의 실패) 「AI 안내를 아직 받지 못했습니다.」로 가른다
 */
export function aimGuideRows(answered: { warning: Pick<AimWarning, "warningKey" | "kind" | "level" | "areaName">; answer: unknown; raw?: unknown }[], max = AIM_GUIDE_MAX): AimGuide[] {
  return answered.map((x, n) => ({
    sortNo: n, warningKey: x.warning.warningKey, kind: x.warning.kind, level: x.warning.level, areaName: x.warning.areaName,
    message: (typeof x.answer === "string" ? x.answer.trim() : "").slice(0, max),
    ...aimGuideExtra(x.raw, x.warning.warningKey),
  }));
}

const asObj = (v: unknown): Record<string, unknown> | null => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
/** 글자 목록 — 객체로 오면 title 을 읽는다. 하나도 없으면 undefined */
function textsOf(v: unknown): string[] | undefined {
  const list = (Array.isArray(v) ? v : []).map((e) => (typeof e === "string" ? e : asObj(e)?.title)).filter((t): t is string => typeof t === "string" && t.trim() !== "");
  return list.length ? list : undefined;
}
/**
 * 안내에 곁들이는 값(정보 부족 · 근거 · 한눈 요약) — 받은 값만 옮긴다(개발서버 AiModeGuideExtras, FUN-UFR-203002 · 303010).
 * 어느 특보의 답인지는 그 답의 warning_guides[].warning_key 로 안다 — 그 칸이 비거나 다르면 붙이지 않는다. 없는 칸은 만들지 않는다
 */
export function aimGuideExtra(raw: unknown, warningKey: string): Pick<AimGuide, "infoGaps" | "evidence" | "summary"> {
  const result = asObj(asObj(raw)?.result);
  const guide = (Array.isArray(result?.warning_guides) ? result.warning_guides : []).map(asObj).findLast((g) => g?.warning_key === warningKey);
  if (!result || !guide) return {};
  const infoGaps = textsOf(result.info_gaps);
  const evidence = textsOf(guide.evidence_refs);
  const summary = asObj(result.summary);
  const groups = Array.isArray(summary?.groups) && summary.groups.length > 0;
  return { ...(infoGaps && { infoGaps }), ...(evidence && { evidence }), ...(groups && { summary: summary as unknown as T3qSummary }) };
}

/** AI 모드가 표출하는 브리핑 질의 타일 수 — 화면설계서 SCR-UNE-202001 10-④(개발서버 AiModeTileMax) */
export const AIM_TILE_MAX = 4;
/** 타일로 보일 브리핑 항목 — 사용자가 체크한 항목을 실행순서대로 상위 4건(개발서버 aiModeTiles) */
export const aimTiles = <T,>(checked: readonly T[]): T[] => checked.slice(0, AIM_TILE_MAX);

/** 특보 카드의 사유 배지 — 점검의 change_type 으로(시연 점검처럼 견줄 직전 점검이 없을 때 — 개발서버 changeBadge) */
export function aimChangeBadge(changeType: string | null | undefined): "새 특보" | "특보 변경" | "특보 해제" | null {
  return changeType === "신규" ? "새 특보" : changeType === "변경" ? "특보 변경" : changeType === "해제" ? "특보 해제" : null;
}

/** 「마지막 점검 HH:MM · 다음 점검 HH:MM」 — 개발서버 checkLine */
export function aimCheckLine(view: AimView | null, hm: (iso: string | null) => string): string {
  if (view === null) return "점검 기록이 없습니다";
  const last = hm(view.lastCheckDe ?? view.checkedDe);
  return view.nextCheckDe ? `마지막 점검 ${last} · 다음 점검 ${hm(view.nextCheckDe)}` : `마지막 점검 ${last}`;
}
