// 지도가 보여 주는 답의 열쇠 — 강우막대를 열어 둔 채 새 답이 오거나 다른 답을 고르면 막대를 닫는다(정의서 UFR-004-002-03).
// 개발서버 tests/mapAnswerKey.test.ts 와 같은 경우를 우리 지도 범위(explore page mapScope — 턴 jobId · 브리핑 "b:묶음")로 옮김.
// npx vitest run harness/map/mapAnswerKey
import { expect, test } from "vitest";
import { mapAnswerKey } from "@/lib/mapAnswerKey";

const turn = (jobId: string) => ({ key: jobId, jobs: [jobId] });
const brief = (id: string, jobs: string[]) => ({ key: `b:${id}`, jobs });
const answeredOf = (done: string[]) => (jobId: string) => done.includes(jobId);

test("보여 줄 답이 없으면 빈 열쇠", () => {
  expect(mapAnswerKey({ key: "", jobs: [] }, answeredOf([]))).toBe("");
  expect(mapAnswerKey(turn("j1"), answeredOf([]))).toBe("");
});

test("새 질문을 보내고 기다리는 동안에는 열쇠가 그대로다(지도 범위는 답이 온 마지막 턴에 머문다)", () => {
  const before = mapAnswerKey(turn("j1"), answeredOf(["j1"]));
  expect(mapAnswerKey(turn("j1"), answeredOf(["j1"]))).toBe(before);
});

test("새 답이 오거나 다른 답을 고르면 열쇠가 바뀐다", () => {
  const first = mapAnswerKey(turn("j1"), answeredOf(["j1", "j2"]));
  const second = mapAnswerKey(turn("j2"), answeredOf(["j1", "j2"]));
  expect(second).not.toBe(first);
  expect(second).not.toBe("");
});

test("브리핑은 답이 하나 올 때마다 바뀐다", () => {
  const b = brief("g1", ["a", "b"]);
  const none = mapAnswerKey(b, answeredOf([]));
  const one = mapAnswerKey(b, answeredOf(["a"]));
  const two = mapAnswerKey(b, answeredOf(["a", "b"]));
  expect(none).toBe("");
  expect(one).not.toBe("");
  expect(two).not.toBe(one);
  // 브리핑 항목 하나를 고르면(그 턴의 jobId) 또 바뀐다
  expect(mapAnswerKey(turn("a"), answeredOf(["a", "b"]))).not.toBe(two);
  // 고른 항목의 답이 아직 없으면 빈 열쇠
  expect(mapAnswerKey(turn("b"), answeredOf(["a"]))).toBe("");
});
