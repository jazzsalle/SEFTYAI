// @vitest-environment jsdom
// 질문 모음 「추천 질문」 갈피 — T3Q-03 이 기준지역(시·도)에 맞춰 준 질문을 받은 그대로(T3Q v0.4.9 · 2026-11-20).
// 개발서버 defdc8a · 4c45685(2026-11-24)와 같게: 분류당 10건 · 안내 문구 · 받지 못함(다시 불러오기)/미제공/0건 구분 · 분류 이름이 비면 「기타」.
// npx vitest run harness/explore/suggestTab
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { baseName, basePilot, type BaseRegion } from "@/lib/baseRegion";
import { countMasks, splitMasks } from "@/lib/piiMask";

const session = vi.hoisted(() => ({ s: {} as Record<string, unknown> }));
vi.mock("@/lib/session", () => ({ useSession: () => session.s, uid: (p: string) => `${p}x` }));
const net = vi.hoisted(() => ({ calls: [] as string[], body: {} as unknown, fail: "", fails: 0 }));
vi.mock("@/lib/api", () => ({
  api: async (path: string) => {
    net.calls.push(path);
    if (path.startsWith("/api/t3q/suggested")) {
      if (net.fail || net.fails > 0) {
        net.fails = Math.max(0, net.fails - 1);
        throw new Error(net.fail || "x");
      }
      return net.body;
    }
    return {};
  },
}));

import LibraryDrawer from "@/components/explore/LibraryDrawer";
import { groupSuggested } from "@/lib/suggestedQuestions";

afterEach(() => {
  cleanup();
  net.calls = [];
  net.fail = "";
  net.fails = 0;
});

const SEOGU: BaseRegion = { sido: { code: "30", name: "대전광역시" }, sigungu: { code: "30170", name: "서구" } };
const ITEMS = [
  { question_id: "SQ-RISK-01", group: "RISK_AREA", group_label: "위험·취약지역", data_api: "T3Q-05", text: "대전광역시의 자연재해위험개선지구 중 «가» 등급 지구는 어디인가요?" },
  { question_id: "SQ-FT-01", group: "FLOOD_TRACE", group_label: "침수흔적", data_api: "T3Q-30", text: "2020년 대전광역시의 침수흔적은 어디에 있었나요?" },
  { question_id: "SQ-RISK-02", group: "RISK_AREA", group_label: "위험·취약지역", data_api: "T3Q-05", text: "대전광역시의 급경사지 가운데 붕괴위험지역으로 지정된 곳은?" },
  { question_id: "SQ-X", group: "X", group_label: "빈 글", data_api: "T3Q-05", text: "  " },
];
const drawer = (base: BaseRegion | null, onAskSuggest?: (t: string) => void) => {
  session.s = { cond: { base, region: basePilot(base) } };
  return render(<LibraryDrawer regionName={baseName(base)} onClose={() => {}} onAskDemo={() => {}} onAskSuggest={onAskSuggest} />).container;
};

describe("질문 모음 「추천 질문」", () => {
  it("받은 차례대로 묶음 이름별로 모으고 빈 글은 뺀다", () => {
    expect(groupSuggested(ITEMS).map((g) => [g.label, g.items.map((q) => q.question_id)])).toEqual([
      ["위험·취약지역", ["SQ-RISK-01", "SQ-RISK-02"]],
      ["침수흔적", ["SQ-FT-01"]],
    ]);
  });

  it("갈피를 열면 기준지역 코드를 넘겨 받고, 누르면 받은 글 그대로 묻는다", async () => {
    net.body = { envelope: { result: { capability_set_version: "CQS-152-v0.3", items: ITEMS } } };
    const ask = vi.fn();
    const c = drawer(SEOGU, ask);
    // 추천 질문이 첫 갈피이자 처음 열리는 갈피(사용자 지시 2026-11-24) — 열자마자 부른다
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["추천 질문", "한눈 요약 질의"]);
    fireEvent.click(screen.getByRole("tab", { name: "추천 질문" }));
    await waitFor(() => expect(c.querySelectorAll(".qlib-q")).toHaveLength(3));
    expect(net.calls).toContain("/api/t3q/suggested?region=30170");
    expect([...c.querySelectorAll(".qlib-stage")].map((h) => h.textContent)).toEqual(["위험·취약지역", "침수흔적"]);
    expect(c.querySelector(".qlib-note")?.textContent).toBe("대전광역시 서구 기준(시·도 단위) 추천 질문입니다. 질문을 하나 누르면 그 질문만 바로 묻습니다.");
    // 개발서버에 없는 아래 줄(「지역에 따라 해당 자료가 없으면…」)은 뺐다
    expect(c.querySelector(".qlib-foot")).toBeNull();
    fireEvent.click(c.querySelectorAll(".qlib-q")[1]);
    expect(ask).toHaveBeenCalledWith("대전광역시의 급경사지 가운데 붕괴위험지역으로 지정된 곳은?");
  });

  it("기준지역이 전국이면 지역 코드 없이 받고 「지역을 정하지 않은 추천 질문」", async () => {
    net.body = { envelope: { result: { items: ITEMS.slice(0, 1) } } };
    const c = drawer(null, () => {});
    fireEvent.click(screen.getByRole("tab", { name: "추천 질문" }));
    await waitFor(() => expect(c.querySelectorAll(".qlib-q")).toHaveLength(1));
    expect(net.calls).toContain("/api/t3q/suggested");
    expect(c.querySelector(".qlib-note")?.textContent).toBe("지역을 정하지 않은 추천 질문입니다. 질문을 하나 누르면 그 질문만 바로 묻습니다.");
    expect(c.querySelector(".qlib-foot")).toBeNull();
  });

  it("받지 못함은 [다시 불러오기], 미제공(DATA_NOT_AVAILABLE)과 정상 0건은 따로 알린다(개발서버 4c45685)", async () => {
    net.fails = 1;
    net.body = { envelope: { status: "SUCCESS", result: { items: ITEMS.slice(0, 1) } } };
    const c = drawer(SEOGU, () => {});
    fireEvent.click(screen.getByRole("tab", { name: "추천 질문" }));
    await waitFor(() => expect(c.querySelector(".qlib-empty")?.textContent).toBe("추천 질문을 받지 못했습니다. 다시 불러오기"));
    fireEvent.click(screen.getByRole("button", { name: "다시 불러오기" }));
    await waitFor(() => expect(c.querySelectorAll(".qlib-q")).toHaveLength(1));
    cleanup();
    net.body = { envelope: { status: "DATA_NOT_AVAILABLE", result: { items: [] } } };
    const c2 = drawer(SEOGU, () => {});
    fireEvent.click(screen.getByRole("tab", { name: "추천 질문" }));
    await waitFor(() => expect(c2.querySelector(".qlib-empty")?.textContent).toBe("추천 질문이 아직 제공되지 않습니다."));
    cleanup();
    net.body = { envelope: { status: "NO_RESULT", result: { items: [] } } };
    const c3 = drawer(SEOGU, () => {});
    fireEvent.click(screen.getByRole("tab", { name: "추천 질문" }));
    await waitFor(() => expect(c3.querySelector(".qlib-empty")?.textContent).toBe("이 기준지역에 맞는 추천 질문이 없습니다."));
  });

  it("보낼 길(onAskSuggest)이 없으면 갈피를 내지 않는다", () => {
    drawer(SEOGU);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["한눈 요약 질의"]);
  });
});

describe("재난문자 제목의 가림(T3Q 11/20 — «실종유괴(***)»)", () => {
  it("제목·본문·주소 꼬리의 *** 를 모두 가림으로 센다", () => {
    expect(countMasks("실종유괴(***)")).toBe(1);
    expect(countMasks("실종유괴2(***)")).toBe(1);
    expect(splitMasks("관악구에서 주민인 ***(***)을 찾습니다 - *** vo.la/*** /☎182")).toHaveLength(5);
  });
});
