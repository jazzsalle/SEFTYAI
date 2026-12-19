// 개발서버 nia_ai-frontend/tests/detailAvailable.test.ts(b624f4d) 를 vitest 로 옮김 — 단언은 node:assert 그대로, 상수 이름만 우리 것(UPPER_SNAKE). npx vitest run harness/detail
// 지도 말풍선·핀의 상세 유무 확인 — 갈래마다 맞는 API 로 묻는지. 기능분해도 FUN-UFR-702004. 실행: npm test
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { detailAvailable } from "@/lib/detailAvailable";

const entity = { ref: "r1", entity_type: null, display_name: null };

function checks(kind: "river" | "flood" | "risk", found = true) {
  const asked: string[] = [];
  return {
    asked,
    isRiver: () => kind === "river",
    isFloodTrace: () => kind === "flood",
    floodTrace: async () => (asked.push("T3Q-30"), found),
    riskObject: async () => (asked.push("T3Q-15"), found),
  };
}

describe("detailAvailable", () => {
  it("침수흔적은 T3Q-30 에만 묻는다", async () => {
    const c = checks("flood");
    assert.equal(await detailAvailable(entity, c), true);
    assert.deepEqual(c.asked, ["T3Q-30"]);
  });
  it("하천은 묻지 않고 연다", async () => {
    const c = checks("river", false);
    assert.equal(await detailAvailable(entity, c), true);
    assert.deepEqual(c.asked, []);
  });
  it("그 밖은 T3Q-15, 없으면 false", async () => {
    const c = checks("risk", false);
    assert.equal(await detailAvailable(entity, c), false);
    assert.deepEqual(c.asked, ["T3Q-15"]);
  });
});

// 재난 사건은 사건 상세(T3Q-10)가 있다 — 객체 상세를 묻지 않아 「상세 없음」이 되지 않는다(FUN-UFR-702004).
describe("detailAvailable — 재난 사건", () => {
  it("사건이면 객체 상세를 묻지 않고 참", async () => {
    const never = () => Promise.reject(new Error("묻지 않아야 한다"));
    const ok = await detailAvailable(
      { ref: "r1", entity_type: "EVENT" } as never,
      { isEvent: (e) => e.entity_type === "EVENT", isRiver: () => false, isFloodTrace: () => false, floodTrace: never, riskObject: never },
    );
    assert.equal(ok, true);
  });
});
