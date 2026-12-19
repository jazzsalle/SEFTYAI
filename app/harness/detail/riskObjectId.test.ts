// 개발서버 nia_ai-frontend/tests/riskObjectId.test.ts(b624f4d) 를 vitest 로 옮김 — 단언은 node:assert 그대로, 상수 이름만 우리 것(UPPER_SNAKE). npx vitest run harness/detail
// 답의 지도 열쇠 → 상세 객체 ID — FUN-UFR-603001. T3Q 명세 v1.1 6.2.2.
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { detailIdOf } from "@/lib/mapRef";

const ref = (key: string, value: string) => ({ ref: "r1", map: { key, value } }) as never;

describe("detailIdOf", () => {
  it("산사태취약지역 열쇠는 LS- 를 붙인다", () => {
    assert.equal(detailIdOf(ref("landslide_area_id", "12")), "LS-12");
  });

  it("캠핑장 열쇠는 CP- 를 붙인다(T3Q-15 캠핑장 상세)", () => {
    assert.equal(detailIdOf(ref("campsite_id", "3000000-1")), "CP-3000000-1");
  });

  it("spatial_object_id 는 ID 꼴이면 그대로 쓴다", () => {
    assert.equal(detailIdOf(ref("spatial_object_id", "HZ-1051")), "HZ-1051");
    assert.equal(detailIdOf(ref("spatial_object_id", "RIVER_FLOOD_LOCAL-26230-100-N331")), null);
  });
});
