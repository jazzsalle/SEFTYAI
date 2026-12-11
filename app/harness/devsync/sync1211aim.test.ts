// 개발서버 38f179b → origin/dev 따라잡기(12/11) — AI 모드·기상특보·재난상황 조건·대응절차 저장.
// 개발서버 tests/aiModeChanges · aiModeTiming · aiModeView · regionChange(aiModeCandidates) · staleness · regionMark ·
// damageConditions · warningLevels · editsSync · helpStatus 를 우리 함수에 옮겼다(글자·값 그대로, 우리 꼴만 맞춤).
// 참조 구분선(referenceBreakText)·「기상특보 적용중」 태그는 harness/devsync/sync1211conv 에서 본다. 특보 띠 응답 옮기기(toAiModeWarning 의 띠 칸)는 다른 작업이라 옮기지 않았다.
// npx vitest run harness/devsync/sync1211aim
import { describe, expect, it } from "vitest";
import {
  AIM_AFTER_DUE_MS, AIM_INTERVAL_MIN, AIM_MAX_RETRIES, AIM_MIN_DELAY_MS, AIM_READ_EVERY_MS, AIM_RETRY_MS, AIM_TILE_MAX,
  aimCandidates, aimChangeBadge, aimGuideRows, aimNextDelayMs, aimTargetOf, aimTiles, aimWarningOf, type AimView,
} from "@/lib/aiMode";
import { badgesOf, diffWarnings, judgeCheck, judgeLive, shouldAutoOpen, stagesOf, warningsLabel, withLive } from "@/lib/aiModeChanges";
import { staleText, STALE_AFTER_SECONDS, wxUpdatedAt } from "@/lib/staleness";
import { markRegion, regionTerms } from "@/lib/regionMark";
import { COND_DAMAGE_ITEMS, COND_ITEMS, COND_WARNING_LEVELS, isDamageItem } from "@/lib/library";
import { commitEdits, MAX_COMMIT_TRIES, type EditsApi, type SaveOutcome } from "@/lib/editsSync";
import { HELP_SECTIONS, searchSections } from "@/lib/help";
import { fromMeasures, toMeasures } from "@/components/explore/CondModal";
import type { BaseRegion } from "@/lib/baseRegion";
import type { Advisory, WeatherResponse } from "@/lib/contract/agent";

const w = (key: string, kind: string, level: string, effectiveDe = "2026-12-02T09:00:00", areaName = "부산") => ({ warningKey: key, kind, level, areaName, effectiveDe, changeType: null });
type W = ReturnType<typeof w>;

describe("diffWarnings · 사유 배지 · 자동 표출(개발서버 aiModeChanges — FUN-UFR-202002·203001)", () => {
  it("새로 발효된 특보는 「새 특보」, 창을 띄운다", () => {
    const d = diffWarnings([], [w("a", "호우", "주의보")]);
    expect(badgesOf(d).get("a")).toBe("새 특보");
    expect(shouldAutoOpen(d, 1)).toBe(true);
  });
  it("같은 종류·지역의 단계가 바뀌면 「특보 변경」과 「이전 → 지금」 보조 줄, 창을 띄운다", () => {
    const d = diffWarnings([w("a", "호우", "주의보")], [w("b", "호우", "경보")]);
    expect(badgesOf(d).get("b")).toBe("특보 변경");
    expect(stagesOf(d).get("b")).toBe("호우주의보 → 호우경보");
    expect(shouldAutoOpen(d, 1)).toBe(true);
  });
  it("모두 해제되면 창을 띄운다", () => {
    expect(shouldAutoOpen(diffWarnings([w("a", "호우", "주의보")], []), 0)).toBe(true);
  });
  it("일부 해제만 있으면 창을 띄우지 않는다", () => {
    const d = diffWarnings([w("a", "호우", "주의보"), w("b", "강풍", "주의보")], [w("a", "호우", "주의보")]);
    expect(shouldAutoOpen(d, 1)).toBe(false);
    expect(badgesOf(d).size).toBe(0);
  });
  it("바뀐 것이 없으면 창을 띄우지 않는다", () => {
    expect(shouldAutoOpen(diffWarnings([w("a", "호우", "주의보")], [w("a", "호우", "주의보")]), 1)).toBe(false);
  });
  it("다른 지역의 같은 종류는 다른 특보다", () => {
    const d = diffWarnings([w("a", "호우", "주의보", undefined, "부산")], [w("b", "호우", "경보", undefined, "울산")]);
    expect(badgesOf(d).get("b")).toBe("새 특보");
    expect(d.lifted).toHaveLength(1);
  });
  it("warningsLabel — 1건은 이름, 여러 건은 「첫 특보 외 N건」(경보 먼저, 같으면 최근 발효)", () => {
    expect(warningsLabel([w("a", "호우", "주의보")])).toBe("호우주의보");
    expect(warningsLabel([w("a", "강풍", "주의보", "2026-12-02T10:00:00"), w("b", "호우", "경보", "2026-12-02T08:00:00")])).toBe("호우경보 외 1건");
  });
});

describe("1분 확인(withLive · judgeLive · judgeCheck — 개발서버 ca38eb2 · SCR-UNE-202001 ①-⑨)", () => {
  const code = "4723000000";
  const check: AimView = {
    checkId: "c1", adminCode: code, regionName: "경상북도 영천시", triggerType: "SCHEDULED", status: "DONE", noWarningMessage: null,
    guides: [{ sortNo: 1, warningKey: "a", kind: "호우", level: "주의보", areaName: "영천", message: "안내" }],
    warnings: [w("a", "호우", "주의보")], collectStatus: "SUCCESS",
    checkedDe: "2026-12-08T14:00:00", lastCheckDe: "2026-12-08T14:00:00", nextCheckDe: "2026-12-08T14:10:00",
  };
  it("1분 확인이 있으면 창의 특보 목록은 그것이고, AI 안내·점검 시각은 점검 것 그대로다", () => {
    const shown = withLive(check, { code, ok: true, warnings: [w("a", "호우", "주의보"), w("b", "강풍", "주의보")] }, code);
    expect(shown?.warnings.map((x) => x.warningKey)).toEqual(["a", "b"]);
    expect(shown?.guides).toHaveLength(1);
    expect(shown?.checkedDe).toBe(check.checkedDe);
  });
  it("모두 해제를 1분 안에 보인다 · 조회 실패면 특보 목록은 두고 「특보 조회 실패」로", () => {
    const none = withLive(check, { code, ok: true, warnings: [] }, code);
    expect(none?.warnings).toHaveLength(0);
    expect(none?.collectStatus).toBe("SUCCESS");
    const fail = withLive(check, { code, ok: false, warnings: [] }, code);
    expect(fail?.collectStatus).toBe("FAILED");
    expect(fail?.warnings).toEqual(check.warnings);
  });
  it("다른 지역의 1분 확인이나 점검이 없으면 그대로 둔다", () => {
    expect(withLive(check, { code: "2600000000", ok: true, warnings: [] }, code)).toBe(check);
    expect(withLive(null, { code, ok: true, warnings: [] }, code)).toBeNull();
  });

  const seen = (warnings: W[], checkId = "c1") => ({ code, checkId, warnings });
  const live = (warnings: W[], ok = true) => ({ code, ok, warnings });
  const view = (checkId: string, warnings: W[], collectStatus = "SUCCESS") => ({ checkId, warnings, collectStatus });

  it("1분 확인 — 새 특보·특보 변경·모두 해제면 경보 창을 띄우고 기준을 옮긴다", () => {
    const added = judgeLive(seen([w("a", "호우", "주의보")]), live([w("a", "호우", "주의보"), w("b", "강풍", "주의보")]));
    expect(badgesOf(added.alert!).get("b")).toBe("새 특보");
    expect(added.seen?.warnings.map((x) => x.warningKey)).toEqual(["a", "b"]);
    expect(added.seen?.checkId).toBe("c1");
    expect(judgeLive(seen([w("a", "호우", "주의보")]), live([w("c", "호우", "경보")])).alert).not.toBeNull();
    expect(judgeLive(seen([w("a", "호우", "주의보")]), live([])).alert).not.toBeNull();
  });
  it("1분 확인 — 그대로거나 일부만 해제되면 띄우지 않는다", () => {
    expect(judgeLive(seen([w("a", "호우", "주의보")]), live([w("a", "호우", "주의보")])).alert).toBeNull();
    const partly = judgeLive(seen([w("a", "호우", "주의보"), w("b", "강풍", "주의보")]), live([w("a", "호우", "주의보")]));
    expect(partly.alert).toBeNull();
    expect(partly.seen?.warnings).toHaveLength(1);
  });
  it("1분 확인 — 첫 점검 전·다른 지역·조회 실패면 견주지 않고 기준도 그대로다", () => {
    expect(judgeLive(null, live([w("a", "호우", "주의보")]))).toEqual({ seen: null, alert: null });
    const other = { code: "2600000000", checkId: "c1", warnings: [w("a", "호우", "주의보")] };
    expect(judgeLive(other, live([]))).toEqual({ seen: other, alert: null });
    const s0 = seen([w("a", "호우", "주의보")]);
    expect(judgeLive(s0, live([], false))).toEqual({ seen: s0, alert: null });
  });
  it("1분 확인이 알린 변경은 다음 점검에서 다시 띄우지 않는다", () => {
    const l1 = live([w("a", "호우", "주의보"), w("b", "강풍", "주의보")]);
    const afterLive = judgeLive(seen([w("a", "호우", "주의보")]), l1);
    expect(afterLive.alert).not.toBeNull();
    const afterCheck = judgeCheck(afterLive.seen, l1, code, view("c2", [w("a", "호우", "주의보"), w("b", "강풍", "주의보")]));
    expect(afterCheck.alert).toBeNull();
    expect(afterCheck.seen?.checkId).toBe("c2");
  });
  it("1분 확인을 못 읽어 버렸으면(서버에 닿지 못함) 점검이 받은 변경을 띄운다", () => {
    const afterLive = judgeLive(seen([w("a", "호우", "주의보")]), live([w("a", "호우", "주의보")]));
    const afterCheck = judgeCheck(afterLive.seen, null, code, view("c2", [w("a", "호우", "주의보"), w("b", "강풍", "주의보")]));
    expect(badgesOf(afterCheck.alert!).get("b")).toBe("새 특보");
  });
  it("켠 뒤 첫 점검·기준지역 변경 뒤 첫 점검은 띄우지 않고 기준만 잡는다 · 조회 실패 점검은 견주지 않는다 · 같은 점검을 다시 받으면 띄우지 않는다", () => {
    const first = judgeCheck(null, null, code, view("c1", [w("a", "호우", "주의보")]));
    expect(first.alert).toBeNull();
    expect(first.seen?.checkId).toBe("c1");
    const s0 = seen([w("a", "호우", "주의보")]);
    expect(judgeCheck(s0, null, code, view("c2", [], "FAILED"))).toEqual({ seen: s0, alert: null });
    expect(judgeCheck(s0, null, code, view("c1", [])).alert).toBeNull();
  });
  it("점검과 1분 확인은 같은 꼴로 특보를 옮긴다(aimWarningOf — 특보 키·종류·단계·구역·발효 시각·변경 구분)", () => {
    const a: Advisory = { id: "K-1", type: "호우", level: "경보", area: "부산", areaName: "부산동부", issuedAt: "2026-12-08T09:00:00+09:00", effectiveAt: "2026-12-08T09:10:00+09:00", status: "변경", areaCode: "L1", sea: false };
    expect(aimWarningOf(a)).toEqual({ warningKey: "K-1", kind: "호우", level: "경보", areaName: "부산동부", effectiveDe: "2026-12-08T09:10:00+09:00", changeType: "변경" });
  });
});

describe("점검 지역(개발서버 aiModeCandidates — f8956b7 · SCR-UNE-202001 ①-⑦)", () => {
  const BUSAN: BaseRegion = { sido: { code: "26", name: "부산광역시" } };
  const HAEUNDAE: BaseRegion = { sido: BUSAN.sido, sigungu: { code: "26350", name: "해운대구" } };
  const YEONGCHEON: BaseRegion = { sido: { code: "47", name: "경상북도" }, sigungu: { code: "47230", name: "영천시" } };
  const DONG: BaseRegion = { ...YEONGCHEON, emd: { code: "47230101", name: "동부동" } };
  it("시·도는 그 자신만 · 시·군·구·읍·면·동은 그 자신, 그다음 그 시·도 · 전국은 빈 목록", () => {
    expect(aimCandidates(BUSAN).map((x) => x.code)).toEqual(["26"]);
    expect(aimCandidates(HAEUNDAE)).toEqual([{ code: "26350", name: "부산광역시 해운대구", level: "SIGUNGU" }, { code: "26", name: "부산광역시", level: "SIDO" }]);
    expect(aimCandidates(null)).toEqual([]);
    expect(aimCandidates(undefined)).toEqual([]);
  });
  it("실제로 점검하는 지역 — 점검 대상이 아니면 그 시·도, 배경 점검 시·군·구(영천시)는 그 자신, 전국은 없음", () => {
    expect(aimTargetOf(HAEUNDAE)).toEqual({ code: "26", name: "부산광역시", level: "SIDO" });
    expect(aimTargetOf(YEONGCHEON)).toEqual({ code: "47230", name: "경상북도 영천시", level: "SIGUNGU" });
    expect(aimTargetOf(DONG)).toEqual({ code: "47", name: "경상북도", level: "SIDO" });
    expect(aimTargetOf(null)).toBeNull();
  });
});

describe("점검 요청 시각(개발서버 aiModeTiming — 7f64a48 · FUN-UFR-202001)", () => {
  const now = new Date(2026, 11, 3, 9, 0, 14).getTime();
  const at = (h: number, m: number, s: number) => new Date(2026, 11, 3, h, m, s).toISOString();
  const INTERVAL = AIM_INTERVAL_MIN * 60_000;
  it("다음 점검 시각이 지나자마자(3초 뒤) 묻는다 — 화면 점검 지역도 배경 지역도", () => {
    expect(aimNextDelayMs({ managed: false, nextCheckDe: at(9, 10, 14), same: false, retries: 0, now })).toBe(10 * 60_000 + AIM_AFTER_DUE_MS);
    expect(aimNextDelayMs({ managed: true, nextCheckDe: at(9, 10, 14), same: false, retries: 0, now })).toBe(10 * 60_000 + AIM_AFTER_DUE_MS);
  });
  it("그 시각에 물었는데 같은 점검이 오면 15초 뒤 다시 — 3분까지, 그 뒤에는 예전 간격", () => {
    expect(aimNextDelayMs({ managed: true, nextCheckDe: at(9, 10, 14), same: true, retries: 1, now: new Date(2026, 11, 3, 9, 10, 17).getTime() })).toBe(AIM_RETRY_MS);
    const later = new Date(2026, 11, 3, 9, 13, 30).getTime();
    expect(aimNextDelayMs({ managed: true, nextCheckDe: at(9, 10, 14), same: true, retries: AIM_MAX_RETRIES, now: later })).toBe(AIM_READ_EVERY_MS);
    expect(aimNextDelayMs({ managed: false, nextCheckDe: at(9, 10, 14), same: true, retries: AIM_MAX_RETRIES, now: later })).toBe(INTERVAL);
  });
  it("다음 점검 시각을 모르면 예전 간격 · 이미 지났으면 최소 간격", () => {
    expect(aimNextDelayMs({ managed: false, nextCheckDe: null, same: false, retries: 0, now })).toBe(INTERVAL);
    expect(aimNextDelayMs({ managed: true, nextCheckDe: undefined, same: false, retries: 0, now })).toBe(AIM_READ_EVERY_MS);
    expect(aimNextDelayMs({ managed: false, nextCheckDe: at(9, 0, 0), same: false, retries: 0, now })).toBe(AIM_MIN_DELAY_MS);
  });
});

describe("AI 모드 창 표출 규칙(개발서버 aiModeView — FUN-UFR-204001·203002·202002)", () => {
  it("타일 — 실행순서대로 상위 4건, 원본은 그대로", () => {
    const items = ["1", "2", "3", "4", "5", "6", "7", "8"];
    expect(AIM_TILE_MAX).toBe(4);
    expect(aimTiles(items)).toEqual(["1", "2", "3", "4"]);
    expect(aimTiles(["a", "b"])).toEqual(["a", "b"]);
    expect(aimTiles([])).toEqual([]);
    expect(items).toHaveLength(8);
  });
  it("사유 배지 — 신규 「새 특보」 · 변경 「특보 변경」 · 해제 「특보 해제」 · 그 밖은 없음", () => {
    expect(aimChangeBadge("신규")).toBe("새 특보");
    expect(aimChangeBadge("변경")).toBe("특보 변경");
    expect(aimChangeBadge("해제")).toBe("특보 해제");
    expect(aimChangeBadge(null)).toBeNull();
    expect(aimChangeBadge(undefined)).toBeNull();
    expect(aimChangeBadge("해제(현황)")).toBeNull();
  });
  it("안내 줄 — 질의가 성공한 특보는 답이 비어도 줄을 남긴다(글 「」), 앞뒤 공백만 걷고 500자까지(개발서버 AiModeGuideRows)", () => {
    const W1 = { warningKey: "W-1", kind: "호우", level: "경보", areaName: "부산" };
    const W2 = { ...W1, warningKey: "W-2" };
    const rows = aimGuideRows([{ warning: W1, answer: "  안내  " }, { warning: W2, answer: "   " }]);
    expect(rows.map((r) => [r.sortNo, r.warningKey, r.message])).toEqual([[0, "W-1", "안내"], [1, "W-2", ""]]);
    expect(aimGuideRows([{ warning: W1, answer: null }])[0].message).toBe("");
    expect(aimGuideRows([{ warning: W1, answer: "가".repeat(600) }])[0].message).toHaveLength(500);
  });
});

describe("기상특보 지연 표시(개발서버 staleness — ca38eb2 · FUN-UFR-104001)", () => {
  it("3분이 안 되면 지연이 아니다 · 3분부터 「{N}분 지연」(분은 내림) · 모르면 적지 않는다", () => {
    expect(STALE_AFTER_SECONDS).toBe(180);
    expect(staleText(0)).toBeNull();
    expect(staleText(179)).toBeNull();
    expect(staleText(180)).toBe("3분 지연");
    expect(staleText(7 * 60 + 59)).toBe("7분 지연");
    expect(staleText(null)).toBeNull();
    expect(staleText(undefined)).toBeNull();
  });
  it("갱신 시각 = 서버가 기억한 마지막 성공 시각, 없으면 이번 응답이 성공일 때 그 조회 시각", () => {
    const wx = (status: WeatherResponse["status"]): WeatherResponse => ({ mode: "live", status, advisories: [], preliminary: [] });
    expect(wxUpdatedAt(wx({ ok: false, fetchedAt: "B", message: "", lastOkAt: "A" }))).toBe("A");
    expect(wxUpdatedAt(wx({ ok: true, fetchedAt: "B", message: "" }))).toBe("B");
    expect(wxUpdatedAt(wx({ ok: false, fetchedAt: "B", message: "" }))).toBeUndefined();
    expect(wxUpdatedAt(null)).toBeUndefined();
  });
});

describe("통보문 기준지역 강조(개발서버 regionMark — a65bfea · fc6ca3f · 201004 ⑤-④)", () => {
  it("전국이면 강조할 말이 없다 · 시·도도 시·군·구도 이름 그대로만(줄임말 없음) · 빈 이름은 없음", () => {
    expect(regionTerms(null)).toEqual([]);
    expect(regionTerms({ sido: { code: "26", name: "부산광역시" } })).toEqual(["부산광역시"]);
    expect(regionTerms({ sido: { code: "48", name: "경상남도" } })).toEqual(["경상남도"]);
    expect(regionTerms({ sido: { code: "26", name: "  " } })).toEqual([]);
    expect(regionTerms({ sido: { code: "26", name: "부산광역시" }, sigungu: { code: "26110", name: "중구" } })).toEqual(["중구"]);
  });
  it("조각을 이으면 원문과 같다 · 기준 지역 글자만 hit · 긴 말 먼저 · 빈 경우 한 조각 · 정규식 기호도 글자 그대로", () => {
    const raw = "o 호우경보 : 부산, 울산\n  * 부산광역시 금정구";
    expect(markRegion(raw, ["부산광역시", "부산"]).map((p) => p.text).join("")).toBe(raw);
    expect(markRegion("호우경보 : 부산, 울산", ["부산"])).toEqual([{ text: "호우경보 : ", hit: false }, { text: "부산", hit: true }, { text: ", 울산", hit: false }]);
    expect(markRegion("부산광역시", ["부산", "부산광역시"])).toEqual([{ text: "부산광역시", hit: true }]);
    expect(markRegion("호우경보", [])).toEqual([{ text: "호우경보", hit: false }]);
    expect(markRegion("", ["부산"])).toEqual([{ text: "", hit: false }]);
    expect(markRegion("a(b)c", ["(b)"])).toEqual([{ text: "a", hit: false }, { text: "(b)", hit: true }, { text: "c", hit: false }]);
  });
});

describe("재난상황 조건 — 피해 현황 · 특보 단계(개발서버 damageConditions · warningLevels — a65bfea · b15d2bd)", () => {
  it("인명피해 CASUALTY(명) · 피해규모 PROPERTY_DAMAGE(원) — 기상·수문 9종 목록에는 섞이지 않는다", () => {
    expect(COND_DAMAGE_ITEMS.map((f) => [f.item, f.unit, f.group])).toEqual([["CASUALTY", "명", "DAMAGE"], ["PROPERTY_DAMAGE", "원", "DAMAGE"]]);
    expect(COND_ITEMS.every((f) => !isDamageItem(f.item))).toBe(true);
    const items = toMeasures({}).map((m) => m.item);
    expect(items).toContain("CASUALTY");
    expect(items).toContain("PROPERTY_DAMAGE");
  });
  it("체크하고 값을 넣은 항목만 보내고 피해 현황에는 기준시각을 붙이지 않는다(기상·수문은 붙인다)", () => {
    const ms = toMeasures({}).map((m) =>
      m.item === "CASUALTY" ? { ...m, checked: true, value: "3" } : m.item === "PROPERTY_DAMAGE" ? { ...m, checked: false, value: "100" } : m.item === "RAIN_1H" ? { ...m, checked: true, value: "50" } : m,
    );
    expect(fromMeasures(ms, "2026-11-20T10:30:45+09:00")).toEqual([
      { item: "RAIN_1H", label: "1시간 강우", value: 50, unit: "mm", observedAt: "2026-11-20T10:30:45+09:00" },
      { item: "CASUALTY", label: "인명피해", value: 3, unit: "명" },
    ]);
  });
  it("특보 단계 — 예비특보 · 주의보 · 경보 차례", () => {
    expect([...COND_WARNING_LEVELS]).toEqual(["예비특보", "주의보", "경보"]);
  });
});

describe("대응절차 수정본 저장(개발서버 editsSync — c0a56c1 · FUN-UFR-605008)", () => {
  interface E { n: string[] }
  function fakeServer(initial: { revision: number; body: E } | null) {
    let row = initial;
    let resets = 0;
    const api: EditsApi<E> = {
      async save(baseRevision, edits): Promise<SaveOutcome<E>> {
        const rev = row?.revision ?? 0;
        if (rev !== baseRevision) return { conflict: true, current: row };
        row = { revision: rev + 1, body: edits };
        return { conflict: false, current: row };
      },
      async reset() {
        row = null;
        resets += 1;
      },
    };
    return { api, row: () => row, resets: () => resets };
  }
  it("서버에 없을 때 판 1로 저장", async () => {
    const s = fakeServer(null);
    expect(await commitEdits(s.api, { revision: 0, edits: null }, () => ({ n: ["a"] }))).toEqual({ revision: 1, edits: { n: ["a"] } });
    expect(s.row()?.revision).toBe(1);
  });
  it("겹치면 서버 것 위에 내 수정을 다시 얹는다", async () => {
    const s = fakeServer({ revision: 1, body: { n: ["a"] } });
    const out = await commitEdits(s.api, { revision: 0, edits: null }, (cur) => ({ n: [...(cur?.n ?? []), "b"] }));
    expect(out).toEqual({ revision: 2, edits: { n: ["a", "b"] } });
    expect(s.row()?.body).toEqual({ n: ["a", "b"] });
  });
  it("null 이면 지운다(원문 되돌리기)", async () => {
    const s = fakeServer({ revision: 3, body: { n: ["a"] } });
    expect(await commitEdits(s.api, { revision: 3, edits: { n: ["a"] } }, () => null)).toEqual({ revision: 0, edits: null });
    expect(s.row()).toBeNull();
    expect(s.resets()).toBe(1);
  });
  it("계속 겹치면 4번 만에 포기하고 던진다", async () => {
    let calls = 0;
    const api: EditsApi<E> = {
      async save() {
        calls += 1;
        return { conflict: true, current: { revision: calls, body: { n: [] } } };
      },
      async reset() {},
    };
    await expect(commitEdits(api, { revision: 0, edits: null }, () => ({ n: ["x"] }))).rejects.toThrow(/겹쳐/);
    expect(calls).toBe(MAX_COMMIT_TRIES);
    expect(MAX_COMMIT_TRIES).toBe(4);
  });
  it("서버에서 수정본이 사라졌으면 0부터 다시", async () => {
    const s = fakeServer(null);
    const out = await commitEdits(s.api, { revision: 5, edits: { n: ["old"] } }, (cur) => ({ n: [...(cur?.n ?? []), "new"] }));
    expect(out).toEqual({ revision: 1, edits: { n: ["new"] } });
  });
});

describe("도움말 「상태 표시의 의미」(개발서버 helpStatus — 9df0f95 · FUN-UFR-908004)", () => {
  const status = HELP_SECTIONS.find((s) => s.id === "status");
  it("묶음이 있고 여섯 줄에 네 가지 표시가 모두 있다", () => {
    expect(status?.title).toBe("상태 표시의 의미");
    expect(status?.lines).toHaveLength(6);
    const text = (status?.lines ?? []).join("\n");
    for (const phrase of ["불러오는 중", "해당 정보가 제공되지 않습니다.", "불러오지 못했습니다", "공간정보 없음"]) expect(text).toContain(phrase);
  });
  it("검색에서 걸린다 · 묶음 id 는 겹치지 않는다", () => {
    expect(searchSections("상태 표시").some((s) => s.id === "status")).toBe(true);
    expect(searchSections("공간정보 없음").some((s) => s.id === "status")).toBe(true);
    const ids = HELP_SECTIONS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
