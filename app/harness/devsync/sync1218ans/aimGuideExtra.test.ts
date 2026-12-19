// 개발서버 AiModeGuideExtrasTests.cs(b624f4d) 이식 — AI 모드 카드의 정보 부족 · 근거 · 한눈 요약
import { describe, expect, it } from "vitest";
import { aimGuideExtra, aimGuideRows } from "@/lib/aiMode";

const ONE = {
  result: {
    info_gaps: ["현재 강우량·하천 수위 — 제공되지 않아 추정하지 않았습니다."],
    warning_guides: [{ warning_key: "W1", evidence_refs: [{ title: "초량 제1지하차도" }, "EV-DMG-1"] }],
    summary: { summary_version: "SUM-0.2", groups: [] },
  },
};
describe("aimGuideExtra", () => {
  it("특보 열쇠별로 정보 부족과 근거를 읽고 빈 요약은 싣지 않는다", () => {
    expect(aimGuideExtra(ONE, "W1")).toEqual({ infoGaps: ["현재 강우량·하천 수위 — 제공되지 않아 추정하지 않았습니다."], evidence: ["초량 제1지하차도", "EV-DMG-1"] });
  });
  it("군이 있는 요약은 싣고, 빈 칸은 만들지 않는다", () => {
    const two = { result: { info_gaps: [], warning_guides: [{ warning_key: "W2", evidence_refs: [] }], summary: { groups: [{ group: "RISK_AREA" }] } } };
    expect(aimGuideExtra(two, "W2")).toEqual({ summary: { groups: [{ group: "RISK_AREA" }] } });
  });
  it("다른 특보의 답이거나 읽을 것이 없으면 빈 것", () => {
    for (const raw of [null, undefined, "깨진 글", { result: { answer: "x" } }]) expect(aimGuideExtra(raw, "W1")).toEqual({});
    expect(aimGuideExtra(ONE, "W9")).toEqual({});
  });
  it("저장할 줄에 함께 붙는다", () => {
    const w = { warningKey: "W1", kind: "호우", level: "경보", areaName: "부산" };
    expect(aimGuideRows([{ warning: w, answer: " 안내 ", raw: ONE }])[0]).toMatchObject({ message: "안내", evidence: ["초량 제1지하차도", "EV-DMG-1"] });
  });
});
