// 하네스 — 개발서버 38f179b..origin/dev 옮김(2026-12-11): 근거문서 패널 · 추천 질문 갈피 · 시연 모드 표시/브리핑 예열
//  · 765336f 그림 쪽 번호(figurePage) · e39fabe 가린 그림 문구(figureImage) · defdc8a·4c45685 추천 질문(suggestedQuestions) · 6d3c72d·a68d934 받아 둔 답 자리(storedPin)
// 개발서버 단위 테스트(tests/evidenceText · figureImage · suggestedQuestions · storedPin)를 vitest 로 옮기고 우리 구조에 맞춘 것을 더했다.
// npx vitest run harness/devsync/sync1211
import { describe, expect, it } from "vitest";
import { FIGURE_MSG, figureFailureText, figurePage } from "@/lib/evidence/rules";
import { groupSuggested, suggestedOutcome, suggestedQuery, SUGGESTED_PER_GROUP, type SuggestedQuestion } from "@/lib/suggestedQuestions";
import { BRIEFING_PIN_POOL, BRIEFING_PINS, briefingWarmTargets, pickBriefingPin, PIN_REGION_CODE } from "@/lib/storedPin";
import { DAY_ITEMS, dayItemsFor } from "@/lib/library";
import { warmNote } from "@/components/DemoModePill";

describe("그림이 실린 쪽 번호(개발서버 765336f figurePage · 개발반영요청 11-24 1-3번)", () => {
  it("그림 쪽 번호가 있으면 그것", () => {
    expect(figurePage(12, 30, 30)).toBe("12");
  });
  it("그림 쪽 번호가 비면 근거 쪽 번호로", () => {
    expect(figurePage(null, 30, 31)).toBe("30");
    expect(figurePage(undefined, " 7 ", null)).toBe("7");
  });
  it("근거 쪽 번호도 비면 연 쪽 번호로, 모두 없으면 null", () => {
    expect(figurePage(null, null, 31)).toBe("31");
    expect(figurePage(null, "", undefined)).toBeNull();
  });
});

describe("가린 그림 문구(개발서버 e39fabe figureImage · 화면설계서 v1.5 슬라이드 90)", () => {
  it("가림은 개인정보 문구, 그 밖의 실패는 「불러오지 못함」 — 글자 그대로", () => {
    expect(figureFailureText("withheld")).toBe("개인정보 보호를 위해 보여 드리지 않습니다.");
    expect(figureFailureText("error")).toBe("그림을 불러오지 못했습니다.");
    expect(FIGURE_MSG.withheld).toBe(figureFailureText("withheld"));
  });
});

describe("추천 질문(개발서버 defdc8a · 4c45685 suggestedQuestions)", () => {
  const q = (id: string, label: string, text: string, group = "G"): SuggestedQuestion => ({ question_id: id, group, group_label: label, text });

  it("기준지역이 있으면 지역 코드(10자리)와 분류당 10건", () => {
    expect(suggestedQuery("4723000000")).toEqual({ per_group: SUGGESTED_PER_GROUP, region_admin_code: "4723000000" });
    expect(SUGGESTED_PER_GROUP).toBe(10);
    // 우리 기준지역 코드(2·5·8자리)는 query_context region 처럼 10자리로 채운다
    expect(suggestedQuery("47230")).toEqual({ per_group: 10, region_admin_code: "4723000000" });
    expect(suggestedQuery("26")).toEqual({ per_group: 10, region_admin_code: "2600000000" });
  });
  it("전국이면 지역 칸을 보내지 않는다", () => {
    expect(suggestedQuery(null)).toEqual({ per_group: 10 });
    expect(suggestedQuery("  ")).toEqual({ per_group: 10 });
  });
  it("분류 차례와 안 차례를 T3Q 차례 그대로 둔다", () => {
    const groups = groupSuggested([q("1", "유사재난 사례", "가"), q("2", "하천", "나"), q("3", "유사재난 사례", "다")]);
    expect(groups.map((g) => g.label)).toEqual(["유사재난 사례", "하천"]);
    expect(groups[0].items.map((x) => x.text)).toEqual(["가", "다"]);
  });
  it("글을 고치지 않는다", () => {
    const text = "경상북도의 자연재해위험개선지구 중 «가» 등급 지구는 어디인가요?";
    expect(groupSuggested([q("1", "위험·취약지역", text)])[0].items[0].text).toBe(text);
  });
  it("빈 글은 빼고, 분류 이름이 비면 「기타」(우리는 영문 분류 코드를 제목으로 내지 않는다)", () => {
    const groups = groupSuggested([q("1", "하천", "  "), q("2", "", "질문1", "RIVER"), q("3", "", "질문2", "")]);
    expect(groups.map((g) => [g.label, g.items.map((x) => x.text)])).toEqual([["기타", ["질문1", "질문2"]]]);
  });
  it("빈 목록이면 빈 배열", () => {
    expect(groupSuggested([])).toEqual([]);
  });
  it("질문이 있으면 ok · 정상 0건은 empty · 미제공(상태 또는 빈 칸 사유)은 unavailable", () => {
    expect(suggestedOutcome({ status: "SUCCESS", result: { items: [q("1", "하천", "질문")] } })).toBe("ok");
    expect(suggestedOutcome({ status: "NO_RESULT", result: { items: [] } })).toBe("empty");
    expect(suggestedOutcome({ status: "SUCCESS" })).toBe("empty");
    expect(suggestedOutcome({ status: "DATA_NOT_AVAILABLE", result: { items: [] } })).toBe("unavailable");
    expect(suggestedOutcome({ status: "PARTIAL", data_gaps: [{ component: "items", reason: "DATA_NOT_AVAILABLE" }] })).toBe("unavailable");
    expect(suggestedOutcome(null)).toBe("empty");
  });
});

describe("받아 둔 답 자리(개발서버 6d3c72d storedPin) — 브리핑은 글과 지역이 모두 같을 때만", () => {
  const brief = [
    { pin_id: "BF-BS-01", question: "우리 지역 위험지역은?", region: "부산광역시", received_at: "2026-11-24T01:00:00Z" },
    { pin_id: "BF-YC-01", question: "우리 지역 위험지역은?", region: "영천시", received_at: null },
    { pin_id: "IG-YC-01", question: "영천 지하차도는?", region: "영천시", received_at: "2026-11-24T01:00:00Z" },
  ];
  it("글과 지역이 같고 받은 답이면 그 자리", () => {
    expect(pickBriefingPin(brief, "우리 지역 위험지역은?", "부산광역시")?.pin_id).toBe("BF-BS-01");
  });
  it("글은 같고 지역이 다르면 다른 지역 답을 쓰지 않는다", () => {
    expect(pickBriefingPin(brief, "우리 지역 위험지역은?", "영천시")).toBeNull();
    expect(pickBriefingPin(brief, "우리 지역 위험지역은?", "인제군")).toBeNull();
  });
  it("예열 대상은 그 지역의 BF 자리만", () => {
    expect(briefingWarmTargets(brief, "영천시").map((p) => p.pin_id)).toEqual(["BF-YC-01"]);
    expect(briefingWarmTargets(brief, "서울특별시")).toEqual([]);
  });

  // 우리 구조 — 지역 열쇠는 기준지역 코드, 받았는지는 서버가 본다(화면은 모름 = undefined)
  const BF_TEXT = "우리 지역에서 먼저 점검해야 할 위험·취약지역은 어디인가요?";
  it("영천·인제 브리핑 자리 BF-YC-01~04 · BF-IJ-01~04 — 글은 부산 BF-BS 와 같고 한눈 요약 질의 목록에는 없다", () => {
    expect(BRIEFING_PINS.map((d) => d.id)).toEqual(["BF-YC-01", "BF-YC-02", "BF-YC-03", "BF-YC-04", "BF-IJ-01", "BF-IJ-02", "BF-IJ-03", "BF-IJ-04"]);
    const bs = DAY_ITEMS.filter((d) => d.id.startsWith("BF-BS-"));
    expect(BRIEFING_PINS.slice(0, 4).map((d) => [d.text, d.title, d.scene, d.category])).toEqual(bs.map((d) => [d.text, d.title, d.scene, d.category]));
    expect(BRIEFING_PINS.slice(4).map((d) => d.text)).toEqual(bs.map((d) => d.text));
    expect(dayItemsFor("yeongcheon").some((d) => d.id.startsWith("BF-"))).toBe(false);
    expect(dayItemsFor("inje").some((d) => d.id.startsWith("BF-"))).toBe(false);
  });
  it("브리핑 글이 같아도 기준지역 코드가 맞는 자리만 — 부산은 부산 답, 영천·인제는 제 자리, 그 밖(경상북도·해운대구·전국)은 없음", () => {
    expect(PIN_REGION_CODE).toEqual({ busan: "26", yeongcheon: "47230", inje: "51810", daejeon: "30", seoul: "11" });
    expect(pickBriefingPin(BRIEFING_PIN_POOL, BF_TEXT, "26")?.pin_id).toBe("BF-BS-01");
    expect(pickBriefingPin(BRIEFING_PIN_POOL, BF_TEXT, "47230")?.pin_id).toBe("BF-YC-01");
    expect(pickBriefingPin(BRIEFING_PIN_POOL, ` ${BF_TEXT} `, "51810")?.pin_id).toBe("BF-IJ-01");
    for (const k of ["47", "26350", "", "30"]) expect(pickBriefingPin(BRIEFING_PIN_POOL, BF_TEXT, k)).toBeNull();
    // 질문 모음 「시연」 글도 부산에서만
    const sh = "온천천 유역의 기상특보 상황을 요약하고, 하천 수위 및 강우량 등 중점적으로 확인해야 할 관측정보와 관련 경계 기준을 알려주세요.";
    expect(pickBriefingPin(BRIEFING_PIN_POOL, sh, "26")?.pin_id).toBe("SH-1-1");
    expect(pickBriefingPin(BRIEFING_PIN_POOL, sh, "51810")).toBeNull();
  });
  it("브리핑 예열 대상 — 지금 기준지역의 BF 자리 네 건, 차례대로", () => {
    expect(briefingWarmTargets(BRIEFING_PIN_POOL, "26").map((p) => p.pin_id)).toEqual(["BF-BS-01", "BF-BS-02", "BF-BS-03", "BF-BS-04"]);
    expect(briefingWarmTargets(BRIEFING_PIN_POOL, "47230").map((p) => p.pin_id)).toEqual(["BF-YC-01", "BF-YC-02", "BF-YC-03", "BF-YC-04"]);
    expect(briefingWarmTargets(BRIEFING_PIN_POOL, "51810").map((p) => p.pin_id)).toEqual(["BF-IJ-01", "BF-IJ-02", "BF-IJ-03", "BF-IJ-04"]);
    expect(briefingWarmTargets(BRIEFING_PIN_POOL, "47")).toEqual([]);
  });
  it("예열 결과 문구(개발서버 DemoModeButton 그대로)", () => {
    expect(warmNote({ done: 0, failed: 0, total: 0 })).toBe("이 기준지역에는 받아 둘 브리핑이 없습니다(부산·영천·인제만).");
    expect(warmNote({ done: 3, failed: 1, total: 4 })).toBe("브리핑 4건 가운데 3건을 받아 두었습니다(1건 실패).");
    expect(warmNote({ done: 4, failed: 0, total: 4 })).toBe("브리핑 4건을 받아 두었습니다.");
  });
});
