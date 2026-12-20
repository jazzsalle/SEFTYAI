// 재난사건 표식(UFR-004-002-01) — 면 대신 T3Q 대표점 하나 + 답변 차례 번호 + 태그. npx vitest run harness/map
import { describe, expect, it } from "vitest";
import type { MapFeature } from "@/components/map/MapView";
import { boundsOf, eventPins } from "@/components/map/useEventPins";

const poly = { type: "Polygon", coordinates: [[[129, 35], [129.2, 35], [129.2, 35.4], [129, 35]]] };
const ev = (id: string, over: Partial<MapFeature> = {}): MapFeature => ({
  key: `j:${id}`, ref: id, jobId: "j", entityType: "EVENT", displayName: id, draw: null, precision: null, geometry: poly,
  t3qRef: { ref: id, entity_type: "EVENT", entity_id: id, display_name: id, map: { key: "event_flood_trace", value: id } } as MapFeature["t3qRef"], ...over,
});
const A = "T10107-20200801-0001";
const B = "T10107-20200801-0002";

describe("재난사건 표식", () => {
  it("대표점이 있으면 그 점, 없으면 도형 범위 가운데. 받은 면은 shape 에 남긴다", () => {
    const [a, b] = eventPins([ev(A, { center: [129.05, 35.1] }), ev(B)], new Map([[A, "침수흔적 시·군·구 3곳"]]));
    expect(a.geometry).toEqual({ type: "Point", coordinates: [129.05, 35.1] });
    expect(a.shape).toBe(poly);
    expect(a.event).toEqual({ id: A, no: 1, tag: "침수흔적 시·군·구 3곳" });
    expect((b.geometry.coordinates as number[])[0]).toBeCloseTo(129.1);
    expect((b.geometry.coordinates as number[])[1]).toBeCloseTo(35.2);
    expect(b.event).toEqual({ id: B, no: 2, tag: null });
  });
  it("사건이 아닌 대상은 그대로 두고 번호도 세지 않는다", () => {
    const other = { ...ev("X"), entityType: "SLOPE", t3qRef: undefined } as MapFeature;
    const out = eventPins([other, ev(A)], new Map());
    expect(out[0]).toBe(other);
    expect(out[1].event?.no).toBe(1);
  });
  it("좌표가 없는 도형은 범위가 없다", () => expect(boundsOf([])).toBeNull());
});
