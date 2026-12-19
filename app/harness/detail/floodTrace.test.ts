// 개발서버 tests/floodTrace.test.ts(b624f4d)의 지도 열쇠 건. npx vitest run harness/detail/floodTrace.test
import { describe, expect, it } from "vitest";
import { floodTraceId, floodTraceItem, isFloodTrace } from "@/lib/floodTrace";

describe("floodTraceId — 지도 열쇠만 온 침수흔적", () => {
  it("spatial_object_id · trace_code 에서 ID 를 읽는다", () => {
    const byKey = (key: string, value: string) => ({ entity_type: "FLOOD_TRACE", map: { key, value } });
    expect(floodTraceId(byKey("spatial_object_id", "FT-I_109"))).toBe("FT-I_109");
    expect(floodTraceId(byKey("trace_code", "I_109"))).toBe("FT-I_109");
    expect(floodTraceId(byKey("flood_polygon_id", "109"))).toBeNull();
    expect(isFloodTrace({ map: { key: "spatial_object_id", value: "FT-I_109" } })).toBe(true);
    expect(isFloodTrace({ map: { key: "spatial_object_id", value: "HZ-1" } })).toBe(false);
  });
  it("대표 ID 로 온 같은 흔적을 찾는다(same_source_trace_ids)", () => {
    const one = { flood_trace_id: "FT-I_1", same_source_trace_ids: ["FT-I_2"] };
    expect(floodTraceItem({ items: [one] }, "FT-I_2")).toBe(one);
    expect(floodTraceItem({ items: [one] }, "FT-I_3")).toBeNull();
  });
});
