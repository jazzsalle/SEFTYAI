/**
 * 점검과 점검 사이에 바뀐 특보 — 개발서버 features/aiMode/lib/aiModeChanges.ts(f8956b7 · ca38eb2 · 4a8c3cf) 이식.
 * 기능분해도 V1.86·V1.90 FUN-UFR-201001 · 202002 · 203001, 화면설계서 v1.6 SCR-UNE-202001 ④(사유 배지·보조 줄)·「데이터없음」(모두 해제)·①-⑤(경보 창 자동 표출)·①-⑨(1분 확인).
 *
 * 서버의 changeType 은 「그 특보에 대해 마지막으로 본 전이」라 「이번 점검에서 바뀐 것」과 다르고 해제는 아예 보내지 않는다.
 * 그래서 화면이 직전 점검(또는 1분 확인)과 이번 것의 특보를 견준다. 특보는 「종류 + 대상지역」 자리로 같다고 본다 —
 * 단계가 바뀌면(주의보 → 경보) 특보 키가 새로 생기기 때문이다.
 * 참조 구분선(referenceBreakText)·「기상특보 적용중」 태그(AiTagText · aiTagTooltip · aiTagClearedText · keepsAiTag)도 여기(개발서버와 같은 파일 — f8956b7).
 */
import { sortAimWarnings, type AimView, type AimWarning } from "./aiMode";

/** 경보 창 사유 배지 글(SCR-UNE-202001 ④-③) */
export type ChangeBadge = "새 특보" | "특보 변경" | "특보 해제";

export interface WarningDiff {
  /** 전에 없던 자리에 새로 발효된 특보 */
  added: AimWarning[];
  /** 같은 자리에서 단계가 바뀐 특보(from → to) */
  changed: { from: AimWarning; to: AimWarning }[];
  /** 전에 있었는데 이번에 없는 특보 */
  lifted: AimWarning[];
}

type W = Pick<AimWarning, "kind" | "level" | "areaName" | "effectiveDe">;

const slot = (w: W) => `${w.kind}|${w.areaName}`;

/** 특보 이름 — 「호우경보」 */
export const warningName = (w: W) => `${w.kind}${w.level}`;

/** 특보 표기 — 1건이면 특보 이름, 여러 건이면 「{첫 특보} 외 {N}건」(첫 특보 = 경보 먼저 → 최근 발효) */
export function warningsLabel(items: readonly W[]): string {
  if (items.length === 0) return "";
  const first = warningName(sortAimWarnings(items)[0]);
  return items.length === 1 ? first : `${first} 외 ${items.length - 1}건`;
}

export function diffWarnings(prev: readonly AimWarning[], next: readonly AimWarning[]): WarningDiff {
  const before = new Map(prev.map((w) => [slot(w), w]));
  const after = new Map(next.map((w) => [slot(w), w]));
  const diff: WarningDiff = { added: [], changed: [], lifted: [] };
  for (const w of next) {
    const was = before.get(slot(w));
    if (was === undefined) diff.added.push(w);
    else if (was.level !== w.level) diff.changed.push({ from: was, to: w });
  }
  for (const w of prev) if (!after.has(slot(w))) diff.lifted.push(w);
  return diff;
}

/** 바뀐 것이 하나도 없는가 */
export const isQuiet = (d: WarningDiff) => d.added.length === 0 && d.changed.length === 0 && d.lifted.length === 0;

/** 모두 해제 — 전에는 있었고 이번에는 하나도 없다 */
export const isAllLifted = (d: WarningDiff, nextCount: number) => d.lifted.length > 0 && nextCount === 0;

/** 경보 창을 저절로 띄울지 — 새 특보·특보 변경·특보 해제(모두 해제)일 때만. 일부 해제만 있었으면 띄우지 않는다(SCR-UNE-202001 ①-⑤) */
export function shouldAutoOpen(d: WarningDiff, nextCount: number): boolean {
  return d.added.length > 0 || d.changed.length > 0 || isAllLifted(d, nextCount);
}

/** 특보 키별 사유 배지 — 새 특보·특보 변경. 해제된 특보는 카드가 없으므로 따로 다룬다(isAllLifted) */
export function badgesOf(d: WarningDiff): Map<string, ChangeBadge> {
  const m = new Map<string, ChangeBadge>();
  for (const w of d.added) m.set(w.warningKey, "새 특보");
  for (const c of d.changed) m.set(c.to.warningKey, "특보 변경");
  return m;
}

/** 단계가 바뀐 특보 카드의 보조 줄 앞부분 — 「호우주의보 → 호우경보」 */
export function stagesOf(d: WarningDiff): Map<string, string> {
  return new Map(d.changed.map((c) => [c.to.warningKey, `${warningName(c.from)} → ${warningName(c.to)}`]));
}

/*
 * AI 모드 실행 중 기상특보 1분 확인 — 화면설계서 v1.6 SCR-UNE-202001 ①-⑨ 「기상특보는 1분마다 확인(신규 발표·변경·모두 해제 감지)」.
 * Agent 에 묻는 AI 안내 점검은 그대로 10분마다다. 그 사이에 특보만 1분마다 새로 읽어 창의 특보 카드·경보 창 자동 표출·특보 없음을 바로 맞춘다.
 * 우리는 새 창구 없이 세션이 60초마다 받는 특보(/api/weather)를 쓴다. 새로 생긴 특보의 AI 안내는 다음 10분 점검에서 채워진다.
 */

/** 특보를 다시 읽는 간격 — 세션 특보 재조회와 같은 1분 */
export const LIVE_EVERY_MS = 60_000;

/** 1분 확인으로 읽은 특보 */
export interface LiveWarnings {
  /** 어느 점검 지역의 것인지 — 기준지역을 옮기면 버린다 */
  code: string;
  /** 기상청 조회가 성공했는가. 실패면 warnings 는 비교에 쓰지 않는다. 서버에 닿지 못한 실패는 담지 않는다(1분 확인 자체를 버림) */
  ok: boolean;
  warnings: AimWarning[];
}

/**
 * 창에 보일 점검 — 1분 확인으로 읽은 특보가 있으면 점검의 특보 목록과 조회 상태를 그것으로 바꾼다.
 * AI 안내(guides)·점검 시각은 점검 것 그대로. 다른 지역의 것이면 쓰지 않는다. 조회 실패면 조회 상태만 바꾼다
 */
export function withLive(status: AimView | null, live: LiveWarnings | null, code: string | undefined): AimView | null {
  if (status === null || live === null || code === undefined || live.code !== code) return status;
  if (!live.ok) return { ...status, collectStatus: "FAILED" };
  return { ...status, collectStatus: "SUCCESS", warnings: live.warnings };
}

/** 직전 점검과 그때 창에 보이던 특보 — 켠 뒤 첫 점검·기준지역을 바꾼 뒤 첫 점검 전에는 null(견줄 것이 없어 경보 창을 띄우지 않는다) */
export interface SeenWarnings {
  code: string;
  checkId: string;
  warnings: AimWarning[];
}

/** 견준 결과 — 다음 기준과, 경보 창을 저절로 띄울 변경(띄울 일이 없으면 null) */
export interface Judged {
  seen: SeenWarnings | null;
  alert: WarningDiff | null;
}

/**
 * 1분 확인으로 특보를 읽었다 — 지금 창에 보이던 특보와 견주고, 새 특보·특보 변경·모두 해제면 경보 창을 띄운다.
 * 기준은 읽은 특보로 옮긴다(다음 1분 확인·점검이 같은 변경을 또 띄우지 않게). 조회 실패면 견주지 않는다(특보 0건이 해제가 아니다)
 */
export function judgeLive(seen: SeenWarnings | null, next: LiveWarnings): Judged {
  if (seen === null || seen.code !== next.code || !next.ok) return { seen, alert: null };
  const diff = diffWarnings(seen.warnings, next.warnings);
  return { seen: { ...seen, warnings: next.warnings }, alert: shouldAutoOpen(diff, next.warnings.length) ? diff : null };
}

/**
 * AI 안내 점검(10분)을 받았다.
 *  · 특보 조회에 실패한 점검은 견주지 않고 기준도 그대로 둔다
 *  · 같은 지역의 1분 확인(성공)이 있으면 특보 변경은 그쪽이 이미 알렸다 — 견주지 않고 1분 확인을 기준으로 잇는다(읽는 시각 차이를 변경으로 오인하지 않음)
 *  · 1분 확인이 없으면 점검끼리 견준다 — 새 점검일 때만
 */
export function judgeCheck(seen: SeenWarnings | null, live: LiveWarnings | null, code: string, view: Pick<AimView, "checkId" | "warnings" | "collectStatus">): Judged {
  if (view.collectStatus === "FAILED") return { seen, alert: null };
  if (live !== null && live.code === code && live.ok) return { seen: { code, checkId: view.checkId, warnings: live.warnings }, alert: null };
  let alert: WarningDiff | null = null;
  if (seen !== null && seen.code === code && seen.checkId !== view.checkId) {
    const diff = diffWarnings(seen.warnings, view.warnings);
    if (shouldAutoOpen(diff, view.warnings.length)) alert = diff;
  }
  return { seen: { code, checkId: view.checkId, warnings: view.warnings }, alert };
}

/** 「HH:MM」. 값이 없거나 읽을 수 없으면 「--:--」 */
export function hhmm(value: string | Date | null | undefined): string {
  if (!value) return "--:--";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "--:--";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * AI 모드에서 같은 대화에 이어 실행할 때 참조 특보가 바뀌었으면 대화에 남기는 구분선 글
 * (화면설계서 v1.6 SCR-UNE-202001 ⑨⑩ 예외 · SCR-UNE-203001 「조건 변경」 예외, 기능분해도 V1.86 FUN-UFR-206001 — 개발서버 referenceBreakText).
 * 바뀐 것이 없으면 null. 여러 종류가 함께 바뀌었으면 「{첫 변경} 외 {N}건」 — 첫 변경은 새 발효 → 단계 변경 → 해제 차례로 고른다
 */
export function referenceBreakText(prev: readonly AimWarning[], next: readonly AimWarning[], at: Date): string | null {
  const d = diffWarnings(prev, next);
  if (isQuiet(d)) return null;
  const time = hhmm(at);
  if (prev.length === 0) return `참조대상이 설정되었습니다 · ${warningsLabel(next)} · ${time}`;
  if (next.length === 0) return `참조대상이 해제되었습니다 · ${warningsLabel(prev)} · ${time}`;
  const kinds = [d.added.length > 0, d.changed.length > 0, d.lifted.length > 0].filter(Boolean).length;
  if (kinds > 1) {
    const first = d.added.length > 0 ? `${warningName(sortAimWarnings(d.added)[0])} 발효` : `${warningName(d.changed[0].from)} → ${warningName(d.changed[0].to)}`;
    const total = d.added.length + d.changed.length + d.lifted.length;
    return `참조대상이 변경되었습니다 · ${first} 외 ${total - 1}건 · ${time}`;
  }
  if (d.added.length > 0) return `참조대상이 변경되었습니다 · ${warningsLabel(d.added)} 발효 · ${time}`;
  if (d.changed.length > 0) {
    const c = d.changed[0];
    const more = d.changed.length > 1 ? ` 외 ${d.changed.length - 1}건` : "";
    return `참조대상이 변경되었습니다 · ${warningName(c.from)} → ${warningName(c.to)}${more} · ${time}`;
  }
  return `참조대상이 변경되었습니다 · ${warningsLabel(d.lifted)} 해제 · ${time}`;
}

/*
 * AI 모드 참조대상 태그 「기상특보 적용중」 — 기능분해도 V1.86 FUN-UFR-305002 · 203002, 화면설계서 v1.6 SCR-UNE-203001 「참조대상 설정」 ② ⑥~⑨·예외.
 * AI 모드 창에서 실행할 때만 그때 발효 중인 특보 전부를 태그 1개로 보인다. 태그가 있는 동안에는 직접 입력한 질문에도 그 특보를 싣는다
 * (AI 모드 창에서 마지막으로 실행한 때의 특보). × 로 한꺼번에 해제한다.
 */

/** 태그 글 */
export const AiTagText = "기상특보 적용중";

/** 마우스·초점 시 툴팁 — 「적용 중인 특보 {N}건」, 줄마다 「{특보명} · {발효시각} 발효」(경보 먼저 → 최근 발효) */
export function aiTagTooltip(warnings: readonly AimWarning[]): string {
  return [`적용 중인 특보 ${warnings.length}건`, ...sortAimWarnings(warnings).map((w) => `${warningName(w)} · ${hhmm(w.effectiveDe)} 발효`)].join("\n");
}

/** 태그 × 로 해제했을 때 대화에 남기는 구분선 글 */
export function aiTagClearedText(warnings: readonly AimWarning[], at: Date): string {
  return `참조대상이 해제되었습니다 · ${warningsLabel(warnings)} · ${hhmm(at)}`;
}

/**
 * 점검 결과가 바뀐 뒤에도 태그를 둘지 — AI 모드 태그일 때 특보가 모두 해제되면 숨긴다(SCR-UNE-203001 ② 예외).
 * 특보 조회에 실패한 점검은 해제가 아니므로 태그를 그대로 둔다
 */
export function keepsAiTag(latest: { collectStatus: string | null; warnings: AimWarning[] } | null): boolean {
  if (latest === null || latest.collectStatus === "FAILED") return true;
  return latest.warnings.length > 0;
}
