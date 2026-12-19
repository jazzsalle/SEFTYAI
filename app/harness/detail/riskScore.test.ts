// 개발서버 nia_ai-frontend/tests/riskScore.test.ts(b624f4d) 를 vitest 로 옮김 — 단언은 node:assert 그대로, 상수 이름만 우리 것(UPPER_SNAKE). npx vitest run harness/detail
import { test } from "vitest";
import assert from "node:assert/strict";
import { riskScoreText } from "@/lib/riskScore";

test("FUN-UFR-603002 위험도 산정: 객체로 온 점수를 글자로", () => {
  assert.equal(riskScoreText({ score: 66 }), "점수 66");
  assert.equal(riskScoreText({ score: 66 }, [{ key: "risk_score", value: 70 }]), "점수 66");
});

test("FUN-UFR-603002 위험도 산정: 속성 위험도 점수와 같으면 줄을 만들지 않는다", () => {
  assert.equal(riskScoreText({ score: 66 }, [{ key: "risk_score", value: 66 }]), null);
});

test("FUN-UFR-603002 위험도 산정: 글자는 그대로, 빈 값은 없음", () => {
  assert.equal(riskScoreText("가 등급"), "가 등급");
  assert.equal(riskScoreText({}), null);
  assert.equal(riskScoreText(null), null);
});
