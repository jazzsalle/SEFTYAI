// 개발서버 nia_ai-frontend/tests/eventRef.test.ts(b624f4d) 를 vitest 로 옮김 — 단언은 node:assert 그대로, 상수 이름만 우리 것(UPPER_SNAKE). npx vitest run harness/detail
// 위치가 있는 사건은 지도로 먼저(FUN-UFR-304001 · 304002). 실행: npm test
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { eventIdOf, eventMapRef, onMap } from "@/lib/eventRef";

const id = "T10107-20200728-0001";
const event = (over: object = {}) => ({
  ref: "r1",
  entity_type: "EVENT",
  display_name: null,
  entity_id: id,
  map: { key: "event_flood_trace", value: id },
  ...over,
});

describe("eventRef", () => {
  it("사건 ref 에서만 사건 ID 를 읽는다", () => {
    assert.equal(eventIdOf(event()), id);
    assert.equal(eventIdOf(event({ entity_id: null, map: { key: "event_flood_trace", value: `${id}:47230` } })), id);
    assert.equal(eventIdOf(event({ entity_type: "RISK_AREA" })), null);
  });

  it("도형이 없다고 짚힌 사건은 지도 대상이 아니다", () => {
    assert.equal(onMap(event()), true);
    assert.equal(onMap(event({ map: null })), false);
    const none = event({ map: { key: "event_flood_trace", value: id, has_geometry: false } });
    assert.equal(eventMapRef(id, [none]), null);
    assert.equal(eventMapRef(id, [none, event({ ref: "r2" })])?.ref, "r2");
    assert.equal(eventMapRef("T10107-20170911-0001", [event()]), null);
  });
});
