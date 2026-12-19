// 개발서버 tests/mapViewMemory.test.ts(b624f4d)의 이동 요청 두 건 — 우리 것은 요청을 번호로 센다. npx vitest run harness/map/mapMemory.test
import { beforeEach, describe, expect, it } from "vitest";
import { forgetMap, keepBasemap, keepView, keptBasemap, keptView, nextFocusRequest, takeFocusRequest } from "@/lib/mapMemory";

beforeEach(() => {
  forgetMap();
  keepView("t1", [1, 2], 9);
});

describe("takeFocusRequest — 접어 둔 채 누른 지도 이동", () => {
  it("새 이동 요청이면 보던 자리를 버리고 위성은 남긴다", () => {
    keepBasemap("Satellite");
    expect(takeFocusRequest(nextFocusRequest())).toBe(true);
    expect(keptView("t1")).toBeNull();
    expect(keptBasemap()).toBe("Satellite");
  });
  it("이미 처리한 요청·요청 없음이면 보던 자리가 먼저다", () => {
    const t = nextFocusRequest();
    takeFocusRequest(t);
    keepView("t1", [1, 2], 9);
    for (const v of [t, 0, undefined]) expect(takeFocusRequest(v)).toBe(false);
    expect(keptView("t1")).toMatchObject({ zoom: 9 });
  });
});
