// @vitest-environment jsdom
// 개발서버 12월 동기화 ② — 답변 한눈 요약을 T3Q result.summary 로(69175bf, FUN-UFR-303010) · 침수심 flood_depth_m(89081f7, FUN-UFR-603001).
// 개발서버 tests/t3qSummary.test.ts · summaryBars.test.ts 를 vitest 로 옮기고, 운영 T3Q 실측 답(2026-12-09 역량질의 BS42·IJ13·BS11·BS02)으로 화면을 본다.
// npx vitest run harness/devsync/summary1211
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ weather: null as unknown, toast: vi.fn(), cancel: vi.fn(() => Promise.resolve()), medianMs: 95_000 }));
vi.mock("@/lib/session", () => ({ useSession: () => session }));
// 답 글 표로 만드는 유사사례 카드(T3Q-04) — 붙는지만 본다
vi.mock("@/components/summary/SimilarSummary", () => ({ default: () => <p data-testid="case-cards">유사사례 카드</p>, won: (n: number) => String(n), LIFE_KO: {} }));

import AnswerCard from "@/components/answer/AnswerCard";
import CompactSummary from "@/components/summary/CompactSummary";
import PosterSummary, { sourceHasTargets } from "@/components/summary/PosterSummary";
import { clearBarsCache } from "@/components/summary/useSummary";
import { ExploreContext, type ExploreApi } from "@/components/explore/ExploreCtx";
import { clearSummaryCache, type BlockKind } from "@/lib/summary";
import { withBars, type BarLoaders } from "@/lib/summaryBars";
import { attributeText, conditionParts, fromT3qSummary, hasSummaryTargets, needsCaseCards, rowOpener, t3qSummaryOf, type T3qSummary } from "@/lib/t3qSummary";
import { fieldKo } from "@/lib/labels";
import type { AgentEnvelope, JobFull, JobSummary, T3qRef } from "@/lib/jobTypes";
import samples from "./summary1209.sample.json";

type Sample = { question: string; summary: T3qSummary; refs: T3qRef[] };
/** 실측 답 하나 — 시험마다 새 객체(막대 값은 summary 객체마다 한 번만 받아 둔다) */
const real = (k: "BS42" | "IJ13" | "BS11" | "BS02"): Sample => JSON.parse(JSON.stringify((samples as unknown as Record<string, Sample>)[k]));

/* ── 개발서버 tests/t3qSummary.test.ts 그대로 ─────────────────────────────── */

const event = {
  object_id: "T10107-20250716-0001",
  name: "2025년 7.16.~7.20. 호우",
  category: "호우",
  key_attributes: [
    { label: "재산피해", value: 1245312100000, unit: "원" },
    { label: "이재민", value: null, unit: "명" },
    { label: "사망", value: 23, unit: "명" },
  ],
  similarity: { rank: 1, score: 77.44 },
};

const summary: T3qSummary = {
  conditions: {
    region: { name: "경상북도 영천시" },
    disaster_types: [],
    period: { from: "2026-11-09T00:00:00.000Z", to: "2026-12-09T00:00:00.000Z" },
    reference_time: null,
  },
  groups: [
    { group: "SIMILAR_EVENT", label: "유사재난 사례", count: 10, unit: "건", by_category: [{ category: "호우", count: 10 }], by_grade: [], items: [event], items_truncated: false },
    {
      group: "FLOOD_TRACE",
      label: "침수흔적",
      count: 2,
      unit: "건",
      items: [
        { object_id: null, name: null, key_attributes: [] },
        {
          object_id: "FT-I_55869",
          name: "거제1동지구",
          admin_code: "2647010100",
          admin_name: "부산광역시 연제구 거제동",
          category: "침수흔적",
          key_attributes: [{ label: "침수 연도", value: 2024 }, { label: "침수 면적", value: 20027, unit: "㎡" }],
        },
      ],
    },
  ],
};

describe("T3Q 한눈 요약 연결 — 개발서버 t3qSummary(69175bf)", () => {
  it("값이 없으면 0 으로 바꾸지 않고 「—」, 연도는 끊지 않는다", () => {
    expect(attributeText(null, "명")).toBe("—");
    expect(attributeText(0, "명")).toBe("0명");
    expect(attributeText(2024)).toBe("2024");
    expect(attributeText(20027, "㎡")).toBe("20,027㎡");
    expect(attributeText(1245312100000, "원")).toBe("12,453.1억 원");
  });

  it("군 순서·전체 건수는 T3Q 값 그대로, 유사사례는 순위·점수를 담는다", () => {
    const s = fromT3qSummary(summary, [])!;
    expect(s.groups.map((g) => [g.short, g.count, g.unit])).toEqual([
      ["유사재난 사례", 10, "건"],
      ["침수흔적", 2, "건"],
    ]);
    expect(s.total).toBe(12);
    const [row] = s.groups[0].rows;
    expect([row.rank, row.score]).toEqual([1, 77.44]);
    expect(row.attrs).toEqual([
      { label: "재산피해", value: "12,453.1억 원" },
      { label: "이재민", value: "—" },
      { label: "사망", value: "23명" },
    ]);
    expect(s.groups[0].byCategory).toEqual([["호우", 10]]);
  });

  it("빈 항목은 줄을 세우지 않고 수만 알린다. 법정동·답의 ref 는 이어 둔다", () => {
    const ref = { ref: "r1", entity_type: "FLOOD_TRACE", display_name: "거제1동지구", entity_id: "FT-I_55869" };
    const g = fromT3qSummary(summary, [ref])!.groups[1];
    expect(g.rows.length).toBe(1);
    expect(g.hidden).toBe(1);
    expect(g.rows[0].adminCode).toBe("2647010100");
    expect(g.rows[0].ref).toBe(ref);
    expect(g.rows[0].f["attr:침수 면적"]).toBe("20,027㎡");
    expect(g.cols?.map((c) => c.label)).toEqual(["분류", "행정구역", "침수 연도", "침수 면적"]);
  });

  it("조건 줄 — 기준지역 · 재난유형 · 기간 · 기준시각 중 있는 것", () => {
    expect(conditionParts(summary.conditions)).toEqual(["경상북도 영천시", "2026.11.09~2026.12.09"]);
    expect(conditionParts({ disaster_types: ["호우", "태풍"], reference_time: "2026-12-09T14:00:00" })).toEqual(["호우·태풍", "2026.12.09 14:00 기준"]);
  });

  it("담긴 대상이 없으면 요약을 만들지 않고, refs 가 있어도 summary 를 따른다", () => {
    expect(fromT3qSummary({ groups: [] }, [])).toBeNull();
    expect(hasSummaryTargets({ summary: { groups: [] }, refs: [{}] })).toBe(false);
    expect(hasSummaryTargets({ summary, refs: [] })).toBe(true);
    expect(hasSummaryTargets({ refs: [{}] })).toBe(true);
    expect(hasSummaryTargets({ refs: [] })).toBe(false);
  });

  it("답 표로 만드는 유사사례 카드는 summary 에 없거나 잘렸을 때만", () => {
    expect(needsCaseCards(undefined)).toBe(true);
    expect(needsCaseCards(summary)).toBe(false);
    expect(needsCaseCards({ groups: [{ group: "SIMILAR_EVENT", items_truncated: true }] })).toBe(true);
  });

  it("(우리) 답 result 에서 summary 읽기 — 객체가 아니면 옛 답", () => {
    expect(t3qSummaryOf({ summary })).toBe(summary);
    expect(t3qSummaryOf({ summary: null })).toBeNull();
    expect(t3qSummaryOf({ summary: "요약" })).toBeNull();
    expect(t3qSummaryOf(null)).toBeNull();
  });

  it("(우리 · 개발서버 openRow) 이름 누르기 — 사건 ID 꼴이면 사건 상세, 그 밖은 ref 로 상세·지도, ref 가 없으면 누를 수 없음", () => {
    const onEntity = vi.fn();
    const onEvent = vi.fn();
    const { canOpen, onOpen } = rowOpener(onEntity, onEvent);
    const ev = { id: "T10107-20200723-0001", name: "2020년 호우", adminCode: null, grade: null, f: {} };
    const up = { id: "UP-614", name: "초량제1지하차도", ref: { ref: "r1", entity_type: "RISK_FACTOR", display_name: "초량제1지하차도" }, adminCode: null, grade: null, f: {} };
    const doc = { id: "DOC-1", name: "2020 재해연보", adminCode: null, grade: null, f: {} };
    expect([canOpen(ev), canOpen(up), canOpen(doc)]).toEqual([true, true, false]);
    onOpen(ev);
    onOpen(up);
    expect(onEvent).toHaveBeenCalledWith({ id: "T10107-20200723-0001", label: "2020년 호우" });
    expect(onEntity).toHaveBeenCalledWith(up.ref);
    expect(rowOpener(onEntity).canOpen(ev)).toBe(false);
  });
});

/* ── 개발서버 tests/summaryBars.test.ts 그대로 ─────────────────────────────── */

const columns = {
  trace: [{ key: "date", label: "호우 일자" }],
  gantt: [{ key: "from", label: "사업 시작" }],
  check: [{ key: "barrier_form", label: "차단시설" }, { key: "u_shaped", label: "U형" }],
  gauge: [{ key: "l07", label: "대응수위 0.7" }],
  score: [],
  collapse: [],
  reservoir: [],
  river: [],
  names: [],
  cards: [],
} as Record<BlockKind, { key: string; label: string }[]>;

function loaders(over: Partial<BarLoaders> = {}): BarLoaders & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    columns,
    detail: async (g) => {
      for (const r of g.rows) {
        asked.push(r.id);
        if (g.block === "check") r.f.u_shaped = "Y";
        if (g.block === "gauge") r.f.l07 = 3.1;
      }
    },
    traces: async (ids) => ids.map((id) => ({ flood_trace_id: id, started_on: "2024-09-21" })),
    ...over,
  };
}

const item = (object_id: string, category: string, key_attributes: unknown[] = []) => ({ object_id, name: object_id, category, key_attributes }) as never;

const answer = fromT3qSummary(
  {
    groups: [
      {
        group: "RISK_AREA",
        label: "위험·취약지역",
        count: 12,
        by_category: [
          { category: "홍수취약지구", count: 10 },
          { category: "자연재해위험개선지구", count: 1 },
          { category: "산사태취약지역", count: 1 },
        ],
        items: [
          ...Array.from({ length: 10 }, (_, i) => item(`HZ-${i}`, "홍수취약지구")),
          item("HZ-90", "자연재해위험개선지구", [{ label: "정비 사업기간", value: "2023~2028" }]),
          item("LS-1", "산사태취약지역"),
        ],
      },
      {
        group: "FLOOD_TRACE",
        label: "침수흔적",
        count: 1,
        items: [item("FT-I_1", "침수흔적", [{ label: "침수 면적", value: 20027, unit: "㎡" }, { label: "침수심", value: 1, unit: "m" }])],
      },
    ],
  },
  [],
)!;

describe("한눈 요약 막대·점검표 — 개발서버 bars(69175bf)", () => {
  it("막대를 그리는 분류만 앞 8곳을 묻고, 개수는 T3Q 분류별 개수", async () => {
    const l = loaders();
    const out = await withBars(answer, l);
    const parts = out.groups[0].parts!;
    expect(parts.map((p) => [p.block, p.count, p.rows.length])).toEqual([
      ["gauge", 10, 8],
      ["gantt", 1, 1],
    ]);
    expect(l.asked).not.toContain("LS-1");
    expect(l.asked).not.toContain("HZ-9");
  });

  it("사업기간은 summary 값을 쓰고, 표 칸은 summary 칸 뒤에 잇는다", async () => {
    const out = await withBars(answer, loaders());
    const gantt = out.groups[0].parts!.find((p) => p.block === "gantt")!;
    expect([gantt.rows[0].f.from, gantt.rows[0].f.to]).toEqual([2023, 2028]);
    expect(out.groups[0].cols!.some((c) => c.key === "l07")).toBe(true);
    expect(out.groups[0].rows.find((r) => r.id === "HZ-0")!.f.l07).toBe(3.1);
  });

  it("침수흔적은 면적·침수심을 summary 에서, 호우 일자를 T3Q-30 에서", async () => {
    const [part] = (await withBars(answer, loaders())).groups[1].parts!;
    expect([part.block, part.rows[0].f.area, part.rows[0].f.depth, part.rows[0].f.date]).toEqual(["trace", 20027, 1, "2024-09-21"]);
  });

  it("값을 받지 못하면 블록을 세우지 않고 목록에 둔다. summary 가 준 값만으로는 세운다", async () => {
    const out = await withBars(answer, loaders({ detail: () => Promise.reject(new Error("x")), traces: () => Promise.reject(new Error("x")) }));
    expect(out.groups[0].parts!.map((p) => p.block)).toEqual(["gantt"]);
    expect(out.groups[1].parts![0].rows[0].f.depth).toBe(1);
    expect(answer.groups[0].parts).toBeUndefined();
    expect(answer.groups[0].rows[0].f.l07).toBeUndefined();
  });

  it("(우리) summary 에 침수심이 없을 때만 T3Q-30 flood_depth_m 으로 — 있으면 summary 값", async () => {
    const s = fromT3qSummary({ groups: [{ group: "FLOOD_TRACE", label: "침수흔적", count: 2, items: [item("FT-a", "침수흔적"), item("FT-b", "침수흔적", [{ label: "침수심", value: 0.4, unit: "m" }])] }] }, [])!;
    const out = await withBars(s, loaders({ traces: async (ids) => ids.map((id) => ({ flood_trace_id: id, flood_depth_m: 1.2 })) }));
    expect(out.groups[0].parts![0].rows.map((r) => r.f.depth)).toEqual([1.2, 0.4]);
  });
});

/* ── 운영 T3Q 실측 답(2026-12-09) ─────────────────────────────────────────── */

describe("실측 summary(SUM-0.1) — 받은 값 그대로", () => {
  it("BS42 지하차도 27건 — 20건에서 잘림 · 등급별은 이름 없는 등급(null)을 빼고 받은 수 그대로 · 답의 ref 를 잇는다", () => {
    const { summary: s, refs } = real("BS42");
    const out = fromT3qSummary(s, refs)!;
    expect(out.conditions).toEqual(["부산광역시"]);
    expect(out.total).toBe(27);
    const [g] = out.groups;
    expect([g.key, g.short, g.count, g.unit, g.rows.length, g.truncated, g.tone]).toEqual(["RISK_FACTOR_FACILITY", "잠재 위험요소·취약시설", 27, "건", 20, true, "yellow"]);
    expect(g.byCategory).toEqual([["지하차도(취약시설)", 27]]);
    expect(g.byGrade).toEqual([["2", 1], ["3", 1], ["4", 20]]);
    expect(g.rows[0].ref?.ref).toBe("r1");
    expect(g.rows[0].attrs).toEqual([
      { label: "종류", value: "지하차도" },
      { label: "침수 위험 등급", value: "4" },
      { label: "차단시설", value: "차단봉" },
      { label: "하천과 거리", value: "500m 안(남천)" },
    ]);
    expect(g.rows[3].attrs?.find((a) => a.label === "차단시설")?.value).toBe("—");
  });

  it("IJ13 위험·취약지역 18건 — 개선지구·정비지구는 사업기간 간트(summary 「정비 사업기간」), 붕괴위험지역은 값을 못 받으면 목록", async () => {
    const { summary: s, refs } = real("IJ13");
    const out = await withBars(fromT3qSummary(s, refs)!, loaders({ detail: async () => undefined }));
    const parts = out.groups[0].parts!;
    expect(parts.map((p) => [p.name, p.block, p.short, p.count, p.rows.length])).toEqual([
      ["자연재해위험개선지구", "gantt", "개선지구", 14, 8],
      ["풍수해생활권 종합정비지구", "gantt", "정비지구", 2, 2],
    ]);
    expect(parts[0].rows.map((r) => [r.name, r.f.from, r.f.to]).slice(0, 2)).toEqual([["남북", 2018, 2024], ["가아", 2023, 2024]]);
  });

  it("BS11 침수흔적 — 면적·침수심은 summary 값 그대로(m)", async () => {
    const { summary: s, refs } = real("BS11");
    const out = await withBars(fromT3qSummary(s, refs)!, loaders({ traces: () => Promise.reject(new Error("x")) }));
    const trace = out.groups.find((g) => g.key === "FLOOD_TRACE")!.parts![0];
    expect(trace.rows.map((r) => [r.name, r.f.area, r.f.depth])).toEqual([
      ["동구", 9608.5, 2.453],
      ["기장군", 96355.6, 1.797],
      ["부산진구", 3890.8, 1.452],
      ["연제구", 8617.4, 1.3],
      ["동구", 70777.7, 0.806],
    ]);
  });

  it("BS02 — summary 에 유사사례가 잘리지 않고 오면 답 표 유사사례 카드는 붙이지 않는다", () => {
    const { summary: s } = real("BS02");
    expect(needsCaseCards(s)).toBe(false);
    expect(hasSummaryTargets({ summary: s, refs: [] })).toBe(true);
  });
});

/* ── 화면 ─────────────────────────────────────────────────────────────────── */

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const calls: { api?: string; id?: string; url: string }[] = [];

beforeEach(() => {
  clearSummaryCache();
  clearBarsCache();
  calls.length = 0;
  vi.stubGlobal("fetch", async (url: string, init?: { body?: string }) => {
    const u = String(url);
    const b = init?.body ? JSON.parse(init.body) : {};
    calls.push({ ...b, url: u });
    if (u.startsWith("/api/regions")) return reply({ items: [{ code: "26290", name: "남구" }, { code: "26170", name: "동구" }] });
    if (u === "/api/t3q/data" && b.api === "T3Q-15") return reply({ envelope: { status: "SUCCESS", result: { risk: { attributes: [{ key: "u_shaped", value: "예" }, { key: "near_river_500m", value: "예" }] } } } });
    return reply({ error: "없음" }, 404);
  });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("대화창 카드(CompactSummary) — summary 로 그림", () => {
  it("BS42 — 조건 줄·군 카드(건)·등급별 줄은 summary 그대로, 다시 세지 않고 T3Q-05 를 부르지 않는다. 점검표는 앞 8곳만 T3Q-15", async () => {
    const { summary: s, refs } = real("BS42");
    const onEntity = vi.fn();
    const { container } = render(<CompactSummary refs={refs} summary={s} regionName="다른 이름" basisAt="2026.12.09 10:00" onEntity={onEntity} />);
    expect(screen.getByText("부산광역시 · 대상 27건 · 2026.12.09 10:00 기준")).toBeTruthy();
    expect(screen.getByLabelText("구분별 개수").textContent).toBe("잠재 위험요소·취약시설27");
    expect(container.querySelector(".sm-mod-title")?.textContent).toBe("잠재 위험요소·취약시설 27건");
    expect(screen.getByText("분류별 · 지하차도(취약시설) (27건)")).toBeTruthy();
    expect(screen.getByText("등급별 · 2 (1건) · 3 (1건) · 4 (20건)")).toBeTruthy();
    // 점검표 블록(지하차도 27곳)이 앞 8곳을 그리면 목록에서 그 8곳을 뺀다 — 남은 12 중 8, 「외 27-8-8건」
    await waitFor(() => expect(screen.getByRole("button", { name: "외 11건 더 보기" })).toBeTruthy());
    expect([...container.querySelectorAll(".sm-mod-title")].map((e) => e.textContent)).toContain("지하차도 27곳위험 요소");
    expect(container.querySelectorAll(".sm-cards > li").length).toBe(8);
    expect(calls.filter((c) => c.api === "T3Q-05" || c.api === "T3Q-30")).toEqual([]);
    expect(calls.filter((c) => c.api === "T3Q-15").map((c) => c.id)).toEqual(["UP-609", "UP-610", "UP-614", "UP-1821", "UP-1822", "UP-620", "UP-622", "UP-623"]);
    // 더 보기 — 받은 것 모두, 잘린 군은 「요약에는 20건까지」
    fireEvent.click(screen.getByRole("button", { name: "외 11건 더 보기" }));
    expect(container.querySelectorAll(".sm-cards > li").length).toBe(12);
    expect(screen.getByText("요약에는 20건까지 담겨 있습니다.")).toBeTruthy();
    // 이름을 누르면 답의 ref 로 상세·지도
    fireEvent.click(screen.getAllByRole("button", { name: "봉림지하차도" })[0]);
    expect(onEntity).toHaveBeenCalledWith(expect.objectContaining({ entity_id: "UP-626" }));
    // 표로 보기 — summary 칸 뒤에 점검표 칸(이름이 같은 「차단시설」은 한 번)
    const head = [...container.querySelectorAll(".sm-table thead th")].map((e) => e.textContent);
    expect(head).toEqual(["이름", "등급", "분류", "행정구역", "종류", "침수 위험 등급", "차단시설", "하천과 거리", "U형", "하천 500m 이내", "인명피해우려", "통제 수심(cm)"]);
  });

  it("BS02 — 재난 사건은 순위 없이 받은 속성 그대로(억 원·「—」), 이름을 누르면 사건 상세", async () => {
    const { summary: s, refs } = real("BS02");
    const onEvent = vi.fn();
    const { container } = render(<CompactSummary refs={refs} summary={s} basisAt="2026.12.09 10:00" onEntity={() => {}} onEvent={onEvent} />);
    const card = container.querySelector(".sm-tone--blue .sm-cards")!;
    expect(card.textContent).toContain("재산피해210.6억 원");
    expect(card.textContent).toContain("이재민699명");
    expect(card.textContent).toContain("사망—");
    fireEvent.click(screen.getAllByRole("button", { name: "2020년 7.23.~25. 호우, 강풍, 풍랑" })[0]);
    expect(onEvent).toHaveBeenCalledWith({ id: "T10107-20200723-0001", label: "2020년 7.23.~25. 호우, 강풍, 풍랑" });
    await waitFor(() => expect(calls.some((c) => c.api === "T3Q-15")).toBe(true));
  });

  it("BS11 — 침수흔적 침수심 막대는 summary 「침수심」(m) 깊은 순", async () => {
    const { summary: s, refs } = real("BS11");
    const { container } = render(<CompactSummary refs={refs} summary={s} basisAt="" onEntity={() => {}} />);
    // 제목 「침수심」(군 카드 속성 이름·표 칸 이름에도 같은 글이 있어 제목 칸으로 찾는다)
    const title = await waitFor(() => {
      const t = [...container.querySelectorAll(".sm-mod-title")].find((e) => e.firstChild?.textContent === "침수심");
      if (!t) throw new Error("침수심 막대가 아직 없다");
      return t;
    });
    const mod = title.closest("article")!;
    expect(mod.querySelector(".sm-mod-sub")?.textContent).toBe("깊은 순 (m)");
    expect([...mod.querySelectorAll(".sm-bar-val")].map((e) => e.textContent)).toEqual(["2.453m", "1.797m", "1.452m", "1.3m", "0.806m"]);
  });

  it("summary 가 있는데 담긴 대상이 없으면 카드를 내지 않는다(refs 가 있어도 다시 묻지 않는다)", () => {
    const { refs } = real("BS42");
    const { container } = render(<CompactSummary refs={refs} summary={{ groups: [] }} basisAt="" onEntity={() => {}} />);
    expect(container.innerHTML).toBe("");
    expect(calls).toEqual([]);
  });
});

describe("패널 탭(PosterSummary) — summary 로 그림", () => {
  it("IJ13 — 군 카드 아래 개선지구·정비지구 사업기간(간트)", async () => {
    const { summary: s, refs } = real("IJ13");
    const { container } = render(<PosterSummary source={{ jobId: "j", refs, t3q: s, regionName: "인제군", basisAt: "2026.12.09 10:00" }} onEntity={() => {}} />);
    expect(screen.getByText("강원특별자치도 인제군 · 대상 18건 · 2026.12.09 10:00 기준")).toBeTruthy();
    await waitFor(() => expect([...container.querySelectorAll(".sm-mod-title")].map((e) => e.textContent)).toContain("개선지구 14곳사업기간"));
    expect([...container.querySelectorAll(".sm-mod-title")].map((e) => e.textContent)).toContain("정비지구 2곳사업기간");
  });

  it("묶을 대상 — summary 가 있으면 그것만 본다(refs 가 없어도 대상이 있고, 비어 있으면 refs 가 있어도 없음)", () => {
    const { summary: s, refs } = real("BS02");
    expect(sourceHasTargets({ jobId: "j", refs: [], t3q: s, basisAt: "" })).toBe(true);
    expect(sourceHasTargets({ jobId: "j", refs, t3q: { groups: [] }, basisAt: "" })).toBe(false);
    expect(sourceHasTargets({ jobId: "j", refs, basisAt: "" })).toBe(true);
    expect(sourceHasTargets(null)).toBe(false);
    render(<PosterSummary source={{ jobId: "j", refs, t3q: { groups: [] }, basisAt: "" }} onEntity={() => {}} />);
    expect(screen.getByText(/묶을 대상이 없습니다/)).toBeTruthy();
  });
});

describe("답 카드(AnswerCard) — summary 연결", () => {
  const job = (): JobSummary => ({
    id: "job-s", account_id: "a", conv_id: "c", turn_no: 1, source: "USER", library_id: null, question_user: "2020년 부산 호우 피해", question_sent: "2020년 부산 호우 피해",
    state: "DONE", t3q_status: "SUCCESS", http_status: 200, cached_from: null, retry_of: null, error_code: null,
    created_at: "2026-12-09T01:00:00Z", submitted_at: "2026-12-09T01:00:00Z", finished_at: "2026-12-09T01:01:00Z", elapsed_ms: 60_000, t3q_conversation_id: null, source_finished_at: null, wx_seen: [], source_wx_seen: null,
  });
  const QC = { region: { admin_code: "2600000000", name: "부산광역시" } };
  const full = (s: T3qSummary): JobFull => {
    const { refs } = real("BS02");
    const raw: AgentEnvelope = { status: "SUCCESS", result: { answer: "2020년 7월 호우 사례입니다.", refs, summary: s, context_used: { similarity_ranking: {} } }, warnings: [] };
    return { ...job(), request: { query_context: QC }, raw, preview: null, geo: null };
  };
  let x: ExploreApi;
  const wrap = (ui: ReactNode) => render(<ExploreContext.Provider value={x}>{ui}</ExploreContext.Provider>);
  beforeEach(() => {
    x = { openCitation: vi.fn(), openDetail: vi.fn(), showOnMap: vi.fn(), openEntity: vi.fn(), selectOnMap: vi.fn(), showSummary: vi.fn(), selectedKey: null, openEvidence: vi.fn(), activeEvidence: null, retry: vi.fn() };
  });

  it("summary 에 유사사례가 오면 한눈 요약 카드가 그리고 답 표 유사사례 카드는 없다 — 사건을 누르면 사건 상세(유사 조건과 함께)", async () => {
    const { summary: s } = real("BS02");
    const { container } = wrap(<AnswerCard job={job()} full={full(s)} />);
    expect(container.querySelector(".sm-card")).not.toBeNull();
    expect(screen.queryByTestId("case-cards")).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "2020년 7.23.~25. 호우, 강풍, 풍랑" })[0]);
    expect(x.openDetail).toHaveBeenCalledWith("T3Q-10", "T10107-20200723-0001", "2020년 7.23.~25. 호우, 강풍, 풍랑", QC, "job-s");
    await waitFor(() => expect(calls.some((c) => c.api === "T3Q-15")).toBe(true));
  });

  it("유사사례가 20건에서 잘려 오면(items_truncated) 답 표 유사사례 카드도 붙인다", () => {
    const { summary: s } = real("BS02");
    s.groups![0].items_truncated = true;
    wrap(<AnswerCard job={job()} full={full(s)} />);
    expect(screen.getByTestId("case-cards")).toBeTruthy();
  });
});

describe("침수심 칸 이름 — 개발서버 89081f7", () => {
  it("flood_depth_m 은 「평균 침수심(m)」", () => {
    expect(fieldKo("flood_depth_m")).toBe("평균 침수심(m)");
  });
});
