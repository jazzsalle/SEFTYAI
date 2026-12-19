// 개발서버 nia_ai-frontend/tests/eventSections.test.ts(b624f4d) 를 vitest 로 옮김 — 단언은 node:assert 그대로, 상수 이름만 우리 것(UPPER_SNAKE). npx vitest run harness/detail
// 사건 상세의 대응·연관 객체·사건 위치(FUN-UFR-502002 · 504001 · 504002 · 403001).
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { eventMapRef, expresswayText, minuteText, relatedHasMore, relatedRows, traceLeft, traceNextPage, traceSubLine } from "@/lib/eventSections";

describe("사건 상세 새 영역", () => {
  it("고속도로 특별상황은 원천 없는 기간(2017-02~2023-11)이면 「—」, 그 밖은 받은 값", () => {
    assert.equal(expresswayText("2020-07-28", 3), "—");
    assert.equal(expresswayText("2023-11-30", 0), "—");
    assert.equal(expresswayText("2025-07-16", 0), "0건");
    assert.equal(expresswayText("2016-10-01", null), "—");
  });

  it("시각은 분까지만", () => {
    assert.equal(minuteText("2025-07-17T09:52:00"), "2025-07-17 09:52");
    assert.equal(minuteText(null), "—");
  });

  const kg = {
    nodes: [
      { id: "E-1", entity_type: "EVENT", name: "호우" },
      { id: "HZ-1", entity_type: "FACILITY", name: "갈계", kind_label: "재해위험저수지", has_geometry: true, map: { key: "spatial_object_id", value: "HZ-1" }, region: { sido_name: "경상남도", sigungu_name: "거창군" } },
      { id: "HZ-2", entity_type: "RISK_AREA", name: "도천", has_geometry: false, map: null },
      { id: "HZ-3", entity_type: "RISK_AREA", name: "관계없음" },
      { id: "DOC-1", entity_type: "DOCUMENT", name: "문서" },
    ],
    edges: [
      { source_id: "E-1", target_id: "HZ-1", relation_type_label: "피해·복구 기록 연결 지구", link_rule_label: "지구 이름 일치" },
      { source_id: "E-1", target_id: "HZ-2", relation_type_label: "피해·복구 기록 연결 지구" },
      { source_id: "E-1", target_id: "DOC-1", relation_type_label: "출처 문서" },
    ],
    group_counts: [{ entity_type: "DOCUMENT", has_more: true }, { entity_type: "RISK_AREA", has_more: false }],
  };

  it("관계가 명시된 위험지구·시설만, T3Q 이름과 관계 그대로", () => {
    const rows = relatedRows("E-1", kg);
    assert.deepEqual(
      rows.map((r) => [r.id, r.type, r.region, r.basis, r.onMap]),
      [
        ["HZ-1", "재해위험저수지", "경상남도 거창군", "지구 이름 일치", true],
        ["HZ-2", "위험지구", "", "—", false],
      ],
    );
    assert.equal(relatedHasMore(kg), false);
  });

  it("사건 위치는 침수흔적 묶음에 도형이 있을 때만", () => {
    const map = { key: "event_flood_trace", value: "E-1" };
    assert.equal(eventMapRef("E-1", "호우", { flood_trace_bundle: { has_geometry: true, map } })?.map, map);
    assert.equal(eventMapRef("E-1", "호우", { flood_trace_bundle: { has_geometry: false, map } }), null);
    assert.equal(eventMapRef("E-1", "호우", null), null);
  });
});

describe("사건 상세 침수흔적 목록(FUN-UFR-502004 · Missions PR #149 디자인 검수)", () => {
  it("둘째 줄은 「면적㎡ · 원인 · 기간」, 날짜는 YYYY.MM.DD", () => {
    assert.equal(
      traceSubLine({ area_m2: 70777.7, cause: "하천범람", started_on: "2020-07-23", ended_on: "2020-07-24" }),
      "70,777.7㎡ · 하천범람 · 2020.07.23 ~ 2020.07.24",
    );
  });

  it("없는 칸은 「—」 — 0 이나 다른 값으로 채우지 않는다", () => {
    assert.equal(traceSubLine({}), "— · — · —");
    assert.equal(traceSubLine({ area_m2: 0, cause: " ", started_on: "2020-07-23" }), "0㎡ · — · 2020.07.23 ~ —");
  });

  it("[더보기]의 수는 전체 − 보이는 수, 다 보이면 0", () => {
    assert.equal(traceLeft(23, 10, 5), 18);
    assert.equal(traceLeft(23, 20, 15), 8);
    assert.equal(traceLeft(3, 3, 5), 0);
    assert.equal(traceLeft(null, 4, 5), 0);
  });

  it("다음 쪽을 받다 실패해 보이는 수만 늘었으면 남은 수는 받은 수 기준", () => {
    assert.equal(traceLeft(23, 10, 15), 13);
  });

  it("다음 쪽 번호는 받은 수로 셈한다 — 실패한 쪽을 건너뛰지 않는다", () => {
    assert.equal(traceNextPage(10, 10, 23, 10), null);
    assert.equal(traceNextPage(15, 10, 23, 10), 2);
    assert.equal(traceNextPage(20, 10, 23, 10), 2);
    assert.equal(traceNextPage(25, 20, 23, 10), 3);
    assert.equal(traceNextPage(25, 23, 23, 10), null);
    assert.equal(traceNextPage(15, 10, null, 10), 2);
  });
});
