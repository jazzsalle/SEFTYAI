// 개발서버 nia_ai-frontend/tests/floodTrace.test.ts(b624f4d) 를 vitest 로 옮김 — 단언은 node:assert 그대로, 상수 이름만 우리 것(UPPER_SNAKE). npx vitest run harness/detail
// 침수흔적 상세 — 정의서 UFR-003-001-06 · 기능분해도 FUN-UFR-603001. 값은 T3Q-30 이 준 그대로.
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { floodTraceId, floodTraceItem, floodTraceRows, isFloodTrace } from "@/lib/floodTrace";

const value = (rows: { label: string; value: string | null }[], label: string) =>
  rows.find((r) => r.label === label)?.value;

describe("isFloodTrace · floodTraceId", () => {
  it("T3Q 갈래 FLOOD_TRACE 나 FT- 객체 ID 면 침수흔적이다", () => {
    assert.equal(isFloodTrace({ ref: "r1", entity_type: "FLOOD_TRACE" }), true);
    assert.equal(isFloodTrace({ ref: "r1", entity_id: "FT-I_15857" }), true);
    assert.equal(isFloodTrace({ ref: "r1", entity_type: "RISK_AREA", entity_id: "HZ-212" }), false);
  });

  it("조회 열쇠는 T3Q 가 준 FT- ID 만 쓴다(지어내지 않는다)", () => {
    assert.equal(floodTraceId({ ref: "r1", entity_id: " FT-I_15857 " }), "FT-I_15857");
    assert.equal(floodTraceId({ ref: "r1", entity_type: "FLOOD_TRACE" }), null);
  });
});

describe("floodTraceRows", () => {
  // docs/t3q/samples/t3q/POST_v1_flood-traces_search.json 의 한 건
  const sample = {
    flood_trace_id: "FT-I_15857",
    district_name: "좌천1지구",
    admin_code: "2617010300",
    flood_event: { flood_event_id: "FE-855", name: "20년07월 장마철 집중호우" },
    flood_grade: null,
    max_depth_m: null,
    flood_depth_m: 1.61,
    flood_depth_source: "DATA_TEAM_VERIFIED",
    avg_flood_level_m: null,
    area_m2: 16679.8,
    damage_amount_krw: null,
    flood_hours: 5,
    cause: "집중호우, 배수불량",
    flood_year: 2020,
    started_on: "2020-07-23",
    ended_on: "2020-07-24",
  };

  it("받은 값을 그대로 옮기고 숫자에는 쉼표와 필드가 밝힌 단위만 붙인다", () => {
    const { basic, scale } = floodTraceRows(sample);
    assert.equal(value(basic, "지구명"), "좌천1지구");
    assert.equal(value(basic, "재난명"), "20년07월 장마철 집중호우");
    assert.equal(value(basic, "발생연도"), "2020");
    assert.equal(value(basic, "침수 기간"), "2020-07-23 ~ 2020-07-24");
    assert.equal(value(basic, "침수 원인"), "집중호우, 배수불량");
    assert.equal(value(scale, "침수 면적"), "16,679.8 ㎡");
    assert.equal(value(scale, "침수 시간"), "5 시간");
  });

  it("평균 침수심은 flood_depth_m(m 확정)을 m 단위로 적는다", () => {
    assert.equal(value(floodTraceRows(sample).scale, "평균 침수심"), "1.61 m");
  });

  it("flood_depth_m 이 null 이면 평균 침수심은 비운다(원천 수위값으로 대신하지 않는다)", () => {
    const old = { ...sample, flood_depth_m: null, avg_flood_depth_raw: 11.12, avg_flood_depth_unit: "UNSPECIFIED" };
    assert.equal(value(floodTraceRows(old).scale, "평균 침수심"), null);
  });

  it("비어 온 칸은 null — 화면이 「—」로 적고 값을 지어내지 않는다", () => {
    const { scale } = floodTraceRows(sample);
    assert.equal(value(scale, "최대 침수심"), null);
    assert.equal(value(scale, "침수 등급"), null);
    assert.equal(value(scale, "피해액"), null);
  });

  it("행정코드는 내보이지 않는다", () => {
    const { basic, scale } = floodTraceRows(sample);
    assert.ok(![...basic, ...scale].some((r) => r.value === "2617010300"));
  });

  it("시작일과 종료일이 같으면 하루만 적는다", () => {
    const one = floodTraceRows({ ...sample, ended_on: "2020-07-23" });
    assert.equal(value(one.basic, "침수 기간"), "2020-07-23");
  });
});

// 답의 refs 가 지도 열쇠만 줘도 상세가 있다 — 「상세 없음」이 되지 않게(FUN-UFR-603001).
describe("floodTraceId — 지도 열쇠만 온 침수흔적", () => {
  it("spatial_object_id · trace_code 에서 ID 를 읽는다", () => {
    const byKey = (key: string, value: string) => ({ ref: "r1", entity_type: "FLOOD_TRACE", map: { key, value } });
    assert.equal(floodTraceId(byKey("spatial_object_id", "FT-I_109")), "FT-I_109");
    assert.equal(floodTraceId(byKey("trace_code", "I_109")), "FT-I_109");
    assert.equal(floodTraceId(byKey("flood_polygon_id", "109")), null);
    assert.equal(isFloodTrace({ ref: "r1", map: { key: "spatial_object_id", value: "FT-I_109" } }), true);
    assert.equal(isFloodTrace({ ref: "r1", map: { key: "spatial_object_id", value: "HZ-1" } }), false);
  });
});

describe("floodTraceItem", () => {
  it("대표 ID 로 온 같은 흔적을 찾는다(same_source_trace_ids)", () => {
    const one = { flood_trace_id: "FT-I_1", same_source_trace_ids: ["FT-I_2"] };
    assert.equal(floodTraceItem({ items: [one] }, "FT-I_2"), one);
    assert.equal(floodTraceItem({ items: [one] }, "FT-I_3"), null);
  });
});
