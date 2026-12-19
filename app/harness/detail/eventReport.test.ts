// 개발서버 nia_ai-frontend/tests/eventReport.test.ts(b624f4d) 를 vitest 로 옮김 — 단언은 node:assert 그대로, 상수 이름만 우리 것(UPPER_SNAKE). npx vitest run harness/detail
/**
 * 중대본·상황보고서 요약(FUN-UFR-503001) — lib/eventReport.
 * 표본은 T3Q-13 reports 실측(2026-12-10) 2022 동해안 산불 상황보고를 줄인 것.
 */
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { asOfText, evidenceDocs, missingReports, reportViews } from "@/lib/eventReport";

const report = {
  report_id: "CR-20220305-84e920",
  title: "울진·삼척 산불 대처상황",
  report_no: null,
  as_of: "2022-03-05T06:00:00",
  as_of_precision: "MINUTE",
  headlines: ["(급유‧인력 지원) 헬기 유류 지원"],
  sections: [
    { heading: "피해 상황", lines: ["※ 인명피해 없음", "#### □ 대응상황 : 진화율 확인 중", ""] },
    { heading: "빈 절", lines: [] },
  ],
  disclosure_level: "비공개",
};

describe("중대본보고서 요약", () => {
  it("제목·공개등급·기준 시각을 받은 그대로 담고, 차수가 없으면 비운다", () => {
    const [v] = reportViews({ reports: [report] });
    assert.equal(v.title, "울진·삼척 산불 대처상황");
    assert.equal(v.disclosure, "비공개");
    assert.equal(v.nonPublic, true);
    assert.equal(v.asOf, "2022.03.05 06:00");
    assert.equal(v.no, null);
  });

  it("가장 최근 보고서가 맨 앞 — 기준 시각, 같으면 차수", () => {
    const list = reportViews({
      reports: [
        { report_id: "a", as_of: "2025-04-17T09:00:00", report_no: 40 },
        { report_id: "b", as_of: "2025-04-18T09:00:00", report_no: 9 },
        { report_id: "c", as_of: "2025-04-18T09:00:00", report_no: 41 },
      ],
    });
    assert.deepEqual(list.map((v) => v.key), ["c", "b", "a"]);
  });

  it("요약은 머리글과 절의 원문 줄 — 마크다운 제목 표시만 걷고 빈 줄·빈 절은 뺀다", () => {
    const [v] = reportViews({ reports: [report] });
    assert.deepEqual(v.headlines, ["(급유‧인력 지원) 헬기 유류 지원"]);
    assert.deepEqual(v.sections, [{ heading: "피해 상황", lines: ["※ 인명피해 없음", "□ 대응상황 : 진화율 확인 중"] }]);
  });

  it("보고 차수는 「제N보」, 날짜까지만 아는 보고서에는 시각을 붙이지 않는다", () => {
    const [v] = reportViews({ reports: [{ report_no: 3, as_of: "2025-07-16T00:00:00", as_of_precision: "DATE" }] });
    assert.equal(v.asOf, "2025.07.16");
    assert.equal(v.no, "제3보");
    assert.equal(v.title, "—");
    assert.equal(asOfText(null), null);
  });

  it("결과가 없으면(미제공 응답) 빈 목록", () => {
    assert.deepEqual(reportViews(null), []);
    assert.deepEqual(reportViews({ reports: null }), []);
  });

  it("근거는 문서별로 묶고 쪽은 겹치지 않게 잇는다", () => {
    const docs = evidenceDocs([
      { title: "재해연보", page: "p.153" },
      { title: "재해연보", page: "p.153" },
      { title: "재해연보", page: "p.160" },
      { title: "피해내역", page: null },
    ]);
    assert.deepEqual(
      docs.map((d) => [d.title, d.pages]),
      [
        ["재해연보", "p.153, p.160"],
        ["피해내역", null],
      ],
    );
  });

  it("받은 건수가 전체보다 적으면 알린다", () => {
    assert.equal(missingReports({ total_count: 25, reports: [report] }), "전체 25건 중 1건만 받았습니다.");
    assert.equal(missingReports({ total_count: 1, reports: [report] }), null);
  });
});
