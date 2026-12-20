// @vitest-environment jsdom
// 사건 상세의 대응·침수흔적·위성영상·연관 객체와 비교 기준(개발서버 d67245b · 01e6422 · 619e765 · 3b72720 · ef4ab4c).
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import EventDetail from "@/components/explore/EventDetail";
import { ExploreContext, type ExploreApi } from "@/components/explore/ExploreCtx";
import { caseContext, eventCtx } from "@/lib/caseContext";

type Req = { api: string; id?: string; body?: Record<string, unknown> };
const h = vi.hoisted(() => ({ calls: [] as { api: string; id?: string; body?: Record<string, unknown> }[], answer: (() => null) as (r: { api: string; id?: string; body?: Record<string, unknown> }) => unknown }));
vi.mock("@/lib/api", () => {
  class ApiError extends Error {
    constructor(public status: number, message: string, public body: unknown) {
      super(message);
    }
  }
  return {
    ApiError,
    api: async (_p: string, init: { json?: Req } = {}) => {
      const req = init.json ?? { api: "" };
      h.calls.push(req);
      const result = h.answer(req);
      if (!result) throw new ApiError(502, "x", null);
      return { api: req.api, http: 200, ms: 1, envelope: { status: "SUCCESS", result } };
    },
  };
});

const BASE = "T10107-20200101-0001";
const trace = (i: number) => ({ flood_trace_id: `FT-I_${i}`, district_name: `지구${i}` });
function answerFor(id: string) {
  return (r: Req): unknown => {
    if (r.api === "T3Q-10")
      return {
        display_name: r.id === BASE ? "기준이 된 호우" : "시험 호우", disaster_types: ["호우"],
        available_sections: { similarity: true, damage_response: true, timeline: false, report: false, evidence: false },
        location: { flood_trace_bundle: { has_geometry: true, map: { key: "event_flood_trace", value: id } } },
      };
    if (r.api === "T3Q-11") return { similarity: { score: 91.6, scale: "0~100" }, factors: [] };
    if (r.api === "T3Q-13")
      return {
        damage: { facilities: { recovery_stages: [{ stage: "복구계획", record_count: 3, amount_krw: 120000000 }] } },
        response: { road_control_count: 2, road_control_breakdown: { by_source: [{ source: "ROAD_DB", label: null, count: 2 }] }, actions: [{ when: "2020-08-01T10:00:00", action: "주민 대피 안내" }] },
      };
    if (r.api === "T3Q-30") {
      const page = (r.body?.page as { page: number }).page;
      return { total_count: 12, items: Array.from({ length: page === 1 ? 10 : 2 }, (_, i) => trace((page - 1) * 10 + i)) };
    }
    if (r.api === "T3Q-18")
      return {
        nodes: [{ id: "HZ-1", entity_type: "RISK_AREA", name: "범천지구", has_geometry: true, map: { key: "hazard_zone_id", value: "1" } }],
        edges: [{ source_id: id, target_id: "HZ-1", relation_type: "EVENT_RISK_AREA", relation_type_label: "피해 지구" }],
      };
    return null;
  };
}
const open = (c: Element, name: string) => {
  const d = c.querySelector(`.evp-fold--${name}`) as HTMLDetailsElement;
  d.open = true;
  fireEvent(d, new Event("toggle"));
  return d;
};
const text = (e: Element) => e.textContent ?? "";
afterEach(() => {
  cleanup();
  h.calls.length = 0;
});

describe("사건 상세 — 새 영역", () => {
  it("펼치기 전에는 침수흔적·연관 객체를 묻지 않는다(위성영상은 상세에 없다 — 지도에서 본다). 침수흔적은 5건씩, 받은 것을 넘으면 다음 쪽", async () => {
    const id = "T10107-20200801-0001";
    h.answer = answerFor(id);
    const { container } = render(<EventDetail id={id} label="" ctx={null} />);
    await screen.findByText("시험 호우");
    expect(h.calls.some((c) => ["T3Q-30", "T3Q-18", "T3Q-32"].includes(c.api))).toBe(false);
    const d = open(container, "trace");
    await waitFor(() => expect(d.querySelectorAll(".evp-cards li")).toHaveLength(5));
    expect(h.calls.find((c) => c.api === "T3Q-30")?.body).toEqual({ event_master_id: id, page: { page: 1, size: 10 } });
    fireEvent.click(d.querySelector(".sim-more")!);
    expect(d.querySelectorAll(".evp-cards li")).toHaveLength(10);
    expect(text(d)).toContain("2건 더보기");
    fireEvent.click(d.querySelector(".sim-more")!);
    await waitFor(() => expect(d.querySelectorAll(".evp-cards li")).toHaveLength(12));
    expect(d.querySelector(".sim-more")).toBeNull();
  });

  it("대응 — 출처 이름이 없으면 원천 코드를 적지 않는다. 복구는 번호 단계", async () => {
    const id = "T10107-20200801-0002";
    h.answer = answerFor(id);
    const { container } = render(<EventDetail id={id} label="" ctx={null} />);
    await screen.findByText("복구계획");
    expect(text(container.querySelector(".evp-steps")!)).toContain("3건");
    const d = open(container, "rsp");
    expect(text(d)).toContain("통제 2건");
    expect(text(d)).toContain("주민 대피 안내");
    expect(text(d)).not.toContain("ROAD_DB");
  });

  it("연관 객체 — 이름은 상세, [지도에서 보기]는 도형 열쇠로. 머리의 사건 위치도 같은 길", async () => {
    const id = "T10107-20200801-0003";
    h.answer = answerFor(id);
    const x = { openDetail: vi.fn(), showRefOnMap: vi.fn() };
    const { container } = render(
      <ExploreContext.Provider value={x as unknown as ExploreApi}>
        <EventDetail id={id} label="" ctx={null} />
      </ExploreContext.Provider>,
    );
    await screen.findByText("시험 호우");
    fireEvent.click(container.querySelector(".evp-chips .lnk")!);
    expect(x.showRefOnMap).toHaveBeenLastCalledWith(expect.objectContaining({ map: expect.objectContaining({ key: "event_flood_trace", value: id }) }));
    open(container, "rel");
    fireEvent.click(await screen.findByText("범천지구"));
    expect(x.openDetail).toHaveBeenCalledWith("T3Q-15", "HZ-1", "범천지구");
    fireEvent.click(container.querySelector(".evp-related-map")!);
    expect(x.showRefOnMap).toHaveBeenLastCalledWith(expect.objectContaining({ map: expect.objectContaining({ key: "hazard_zone_id", value: "1" }) }));
    expect(h.calls.find((c) => c.api === "T3Q-18")?.body).toMatchObject({ source_ids: [id], page: 1, size: 20 });
  });

  it("기준 사건으로 순위를 매긴 답이면 그 사건과 견주고 이름을 적는다", async () => {
    const id = "T10107-20200801-0004";
    h.answer = answerFor(id);
    render(<EventDetail id={id} label="" ctx={{ reference_event_id: BASE }} />);
    await screen.findByText("기준 사건: 기준이 된 호우");
    expect(h.calls.find((c) => c.api === "T3Q-11")?.body).toEqual({ reference_event_id: BASE });
  });
});

describe("비교 기준(lib/caseContext)", () => {
  const qc = { region: { code: "26" } };
  const src = (context_used: unknown, question = "비슷한 사례") => ({ result: { answer: "답", context_used }, request: { query_context: qc }, question });
  it("기준 사건 > 질의 조건 > 없음", () => {
    expect(eventCtx(src({ similarity_ranking: { base_event_master_id: BASE } }))).toEqual({ reference_event_id: BASE });
    expect(caseContext({ result: null, request: null, question: "" })).toBeNull();
    expect(eventCtx({ result: { answer: "답" }, request: { query_context: qc }, question: "대피소 위치" })).toBeNull();
  });
});
