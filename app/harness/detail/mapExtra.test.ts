// 개발서버 nia_ai-frontend/tests/mapExtra.test.ts(b624f4d) 를 vitest 로 옮김 — 단언은 node:assert 그대로, 상수 이름만 우리 것(UPPER_SNAKE). npx vitest run harness/detail
// 「지도에서 보기」로 얹은 객체(FUN-UFR-504001 연관 객체 · 606001 하천) — 얹은 대화·답에서만 지도에 올린다.
// 대화가 바뀌면(새 대화 · 기준지역 시·도 변경 · 대화 이력에서 열기) useConversation round 가 늘어 열쇠가 달라진다.
import { test } from "vitest";
import assert from "node:assert/strict";
import { extraInScope } from "@/lib/mapExtra";
import { mapScopeKey } from "@/lib/mapAnswerKey";

const goheung = { id: "goheung-3", name: "고흥3" };
const placed = { scope: mapScopeKey(0, "turn:1"), ref: goheung };

test("extraInScope_같은대화같은답_얹은객체를준다", () => {
  assert.equal(extraInScope(placed, mapScopeKey(0, "turn:1")), goheung);
});

test("extraInScope_다음대화의같은질문번호_앞대화에서얹은객체를거둔다", () => {
  assert.equal(extraInScope(placed, mapScopeKey(1, "turn:1")), null);
});

test("extraInScope_같은대화다른답_얹은객체를거둔다", () => {
  assert.equal(extraInScope(placed, mapScopeKey(0, "turn:2")), null);
});

test("extraInScope_얹은것없음_null", () => {
  assert.equal(extraInScope(null, mapScopeKey(0, "turn:1")), null);
});
