// @vitest-environment jsdom
// 계획지식 상세(PlanDetail = 개발서버 PlanTab · 05e69d7) · 하천 상세(RiverDetail = RiverTab · 13d10a0 · e5374b9 · 6959901) ·
// 유사사례 0건 구분(SimilarSummary · 15fb1f5) · 데이터군 「계획지식」 목록(T3Q-06) · 답 글 하천 링크 · 탭 이름 갈래 — 녹화한 T3Q 응답으로 그려 본다.
// npx vitest run harness/detail
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

type Req = { api: string; id?: string; body?: Record<string, unknown>; query?: Record<string, string> };
const h = vi.hoisted(() => ({
  env: new Map<string, { http: number; envelope: unknown }>(),
  calls: [] as { api: string; id?: string; body?: Record<string, unknown>; query?: Record<string, string> }[],
  geo: new Map<string, unknown>(),
  geoCalls: [] as unknown[],
}));

vi.mock("@/lib/api", () => {
  class ApiError extends Error {
    status: number;
    constructor(status: number, message: string) {
      super(message);
      this.status = status;
    }
  }
  return {
    ApiError,
    api: async (path: string, init: { json?: unknown } = {}) => {
      if (path === "/api/t3q/geometry") {
        const items = (init.json as { items: { key: string; value: string }[] }).items;
        h.geoCalls.push(items);
        const g = h.geo.get(`${items[0].key}:${items[0].value}`);
        return { envelope: { status: "SUCCESS", result: { features: g ? [{ geometry: g, properties: { precision: "EXACT" } }] : [] } } };
      }
      const req = (init.json ?? { api: "" }) as Req;
      h.calls.push(req);
      // ID 칸이 없는 조회는 본문의 대상(근거 object_id · 관계 source_ids · 계획 목록 plan_ids · 유사사례 query_context.tag)으로 찾는다
      const b = req.body ?? {};
      const who = req.id ?? (b.object_id as string) ?? (b.source_ids as string[] | undefined)?.[0] ?? (b.plan_ids as string[] | undefined)?.join("|") ?? (b.query_context as { tag?: string } | undefined)?.tag ?? "";
      const hit = h.env.get(`${req.api}:${who}`);
      if (!hit) throw new ApiError(502, "정보를 불러오지 못했습니다.");
      return { api: req.api, http: hit.http, ms: 1, envelope: hit.envelope };
    },
  };
});

import { ExploreContext, type ExploreApi } from "@/components/explore/ExploreCtx";
import DetailPane from "@/components/explore/DetailPane";
import SimilarSummary from "@/components/summary/SimilarSummary";
import DataGroupTabs from "@/components/answer/DataGroupTabs";
import { linkable, mappable } from "@/lib/answerText";
import { tabTitles } from "@/lib/panelTabs";
import type { MapFeature } from "@/components/map/MapView";
import type { PanelTab } from "@/components/explore/ExploreCtx";

const REC = join(__dirname, "..", "recordings");
type Rec = { id: string; response: { status: string; result: Record<string, unknown> } };
const DATA = JSON.parse(readFileSync(join(REC, "data_2026-10-27T15-53-38-514Z.json"), "utf8")) as Rec[];
const rec = (k: string) => DATA.find((r) => r.id === k)!.response;

const PLAN_ID = "RBP-1024180202010";
const RIVER_ID = "RV-1024180";
const KG = rec("T3Q-18"); // source_ids RV-1024180 — 계획 → 묵현천(PLAN_TARGET_RIVER) · 지류 둘(TRIBUTARY_OF)
h.env.set(`T3Q-17:${PLAN_ID}`, { http: 200, envelope: rec("T3Q-17") });
h.env.set(`T3Q-18:${PLAN_ID}`, { http: 200, envelope: KG });
h.env.set(`T3Q-19:${PLAN_ID}`, {
  http: 200,
  envelope: { status: "SUCCESS", result: { total_count: 1, items: [{ evidence_ref: "EV-OBJ-RBP-1024180202010", title: "묵현천 등 12개 하천기본계획 보고서", page: "p.12", source_availability: "TITLE_ONLY" }] } },
});
h.env.set(`T3Q-16:${RIVER_ID}`, { http: 200, envelope: rec("T3Q-16") });
h.env.set(`T3Q-18:${RIVER_ID}`, { http: 200, envelope: KG });
h.env.set("T3Q-17:RBP-NOPE", { http: 404, envelope: { status: "NO_RESULT", result: null } });
h.env.set("T3Q-16:RV-NOPE", { http: 404, envelope: { status: "NO_RESULT", result: null } });

const mockExplore = (more: Partial<ExploreApi> = {}): ExploreApi => ({
  openCitation: vi.fn(), openDetail: vi.fn(), showOnMap: vi.fn(), openEntity: vi.fn(), openEvent: vi.fn(), selectOnMap: vi.fn(), showSummary: vi.fn(), selectedKey: null, openEvidence: vi.fn(), activeEvidence: null, retry: vi.fn(), ...more,
});
const pane = (x: ExploreApi, api: string, id: string, label: string, features?: MapFeature[]) =>
  render(<ExploreContext.Provider value={x}><DetailPane apiId={api} id={id} label={label} features={features} /></ExploreContext.Provider>);
const titles = (c: Element) => [...c.querySelectorAll(".dp-acc-item > summary")].map((s) => s.textContent);
const accOf = (c: Element, title: string) => [...c.querySelectorAll(".dp-acc-item")].find((d) => d.querySelector("summary")?.textContent === title)!;
const kv = (el: Element) => {
  const dt = [...el.querySelectorAll(":scope > dl > dt, :scope dl.dp-kv > dt")].map((x) => x.textContent);
  const dd = [...el.querySelectorAll(":scope > dl > dd, :scope dl.dp-kv > dd")].map((x) => x.textContent);
  return dt.map((t, i) => [t, dd[i]]);
};

afterEach(() => {
  cleanup();
  h.calls.length = 0;
  h.geoCalls.length = 0;
});

describe("계획지식 상세(SCR-UNE-206002 · FUN-UFR-604002~604006) — 개발서버 PlanTab", () => {
  it("T3Q-17 · T3Q-18(source_ids) · T3Q-19(object_id)로 묻는다", async () => {
    const { container } = pane(mockExplore(), "T3Q-17", PLAN_ID, "답의 이름");
    await waitFor(() => expect(container.querySelector(".dp-acc")).not.toBeNull());
    expect(h.calls.find((c) => c.api === "T3Q-17")?.id).toBe(PLAN_ID);
    expect(h.calls.find((c) => c.api === "T3Q-18")?.body).toEqual({ source_ids: [PLAN_ID], size: 500 });
    expect(h.calls.find((c) => c.api === "T3Q-19")?.body).toEqual({ object_id: PLAN_ID });
  });

  it("머리(계획명 · 「유형 · 대상지역」) · 계획요약 상자(없으면 숨김) · 요약 칸(값 있는 것만) · 아코디언 모두 접힘", async () => {
    const { container } = pane(mockExplore(), "T3Q-17", PLAN_ID, "답의 이름");
    await waitFor(() => expect(titles(container)).toEqual(["기본정보", "상세내용", "관련 객체", "근거"]));
    expect(container.querySelector(".dp-title")?.textContent).toBe("묵현천 하천기본계획 — 묵현천 등 12개 하천기본계획 및 하천시설관리대장 작성");
    expect(container.querySelector(".dp-sub")?.textContent).toBe("하천기본계획 · 묵현천(1024180)");
    expect(container.querySelector(".dp-summary")).toBeNull(); // plan_summary 가 null
    expect([...container.querySelectorAll(".dp-cell")].map((c) => [c.querySelector("dt")?.textContent, c.querySelector("dd")?.textContent])).toEqual([
      ["계획유형", "하천기본계획"],
      ["기준연도", "2020년"],
    ]);
    expect([...container.querySelectorAll(".dp-acc-item")].every((d) => !d.hasAttribute("open"))).toBe(true);
  });

  it("기본정보 줄 — 늘 세우는 셋 + 값 있는 것만(기준연도 「2020년 (계획 수립 기준)」 · 판)", async () => {
    const { container } = pane(mockExplore(), "T3Q-17", PLAN_ID, "");
    await waitFor(() => expect(container.querySelector(".dp-acc")).not.toBeNull());
    expect(kv(accOf(container, "기본정보"))).toEqual([
      ["계획유형", "하천기본계획"],
      ["계획명·문서명", "묵현천 하천기본계획 — 묵현천 등 12개 하천기본계획 및 하천시설관리대장 작성"],
      ["대상지역", "묵현천(1024180)"],
      ["기준연도", "2020년 (계획 수립 기준)"],
      ["판", "보고 2020.10"],
    ]);
  });

  it("상세내용 — 고유 항목 구역마다 소제목, 값 없는 줄·구역(위험)은 숨김", async () => {
    const { container } = pane(mockExplore(), "T3Q-17", PLAN_ID, "");
    await waitFor(() => expect(container.querySelector(".dp-acc")).not.toBeNull());
    const acc = accOf(container, "상세내용");
    expect([...acc.querySelectorAll(".plp-group-h")].map((x) => x.textContent)).toEqual(["문서", "구간·수계", "수문", "하도·제방"]);
    expect(acc.textContent).not.toContain("확률강우량");
    expect(acc.textContent).toContain("470 ㎥/s (0)");
  });

  it("관련 객체 — 이 계획과 직접 이은 것만(묵현천 하천), 배지 · 이름 링크 → 하천 상세. 지도에 없으면 [지도에서 보기] 없음", async () => {
    const x = mockExplore();
    const { container } = pane(x, "T3Q-17", PLAN_ID, "");
    await waitFor(() => expect(titles(container)).toContain("관련 객체"));
    const acc = accOf(container, "관련 객체");
    expect([...acc.querySelectorAll(".dp-related")].map((li) => li.textContent)).toEqual(["하천묵현천"]);
    expect(acc.textContent).not.toContain("지도에서 보기");
    fireEvent.click(screen.getByRole("button", { name: "묵현천" }));
    expect(x.openDetail).toHaveBeenCalledWith("T3Q-16", RIVER_ID, "묵현천", null);
  });

  it("관련 객체가 도형이 있고 지금 지도에 실려 있으면 [지도에서 보기] → 그 답의 그 대상", async () => {
    const kg = { status: "SUCCESS", result: { nodes: [{ id: "HZ-9", entity_type: "RISK_AREA", name: "범천2지구", has_geometry: true }], edges: [{ source_id: "RBP-MAP", target_id: "HZ-9", relation_type: "PLAN_RISK_AREA" }] } };
    h.env.set("T3Q-17:RBP-MAP", { http: 200, envelope: rec("T3Q-17") });
    h.env.set("T3Q-18:RBP-MAP", { http: 200, envelope: kg });
    const feats = [{ key: "j1:r3", ref: "r3", jobId: "j1", geometry: { type: "Point", coordinates: [0, 0] }, t3qRef: { ref: "r3", entity_id: "HZ-9" } }] as unknown as MapFeature[];
    const x = mockExplore();
    const { container } = pane(x, "T3Q-17", "RBP-MAP", "", feats);
    await waitFor(() => expect(titles(container)).toContain("관련 객체"));
    fireEvent.click(screen.getByRole("button", { name: "지도에서 보기" }));
    expect(x.showOnMap).toHaveBeenCalledWith("j1", "r3");
    fireEvent.click(screen.getByRole("button", { name: "범천2지구" }));
    expect(x.openDetail).toHaveBeenCalledWith("T3Q-15", "HZ-9", "범천2지구", { mapJob: "j1", mapRef: "r3", entityType: "RISK_AREA" });
  });

  it("근거 — 문서명 · 페이지(없는 줄 숨김), 원문 경로가 없으면 [근거 원문 보기] 없음", async () => {
    const { container } = pane(mockExplore(), "T3Q-17", PLAN_ID, "");
    await waitFor(() => expect(titles(container)).toContain("근거"));
    expect(kv(accOf(container, "근거"))).toEqual([
      ["문서명", "묵현천 등 12개 하천기본계획 보고서"],
      ["페이지", "p.12"],
    ]);
    expect(container.textContent).not.toContain("근거 원문 보기");
  });

  it("없음 · 못 받음을 가른다", async () => {
    pane(mockExplore(), "T3Q-17", "RBP-NOPE", "없는 계획");
    expect(await screen.findByText("계획 상세 정보를 찾을 수 없습니다.")).toBeTruthy();
    cleanup();
    pane(mockExplore(), "T3Q-17", "RBP-FAIL", "못 받는 계획");
    expect(await screen.findByText("계획 상세 정보를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.")).toBeTruthy();
  });
});

describe("하천 상세(FUN-UFR-606001~606008) — 개발서버 RiverTab", () => {
  it("T3Q-16(station_limit=500) · T3Q-18 · EXT-01(river_code)로 묻는다", async () => {
    const { container } = pane(mockExplore({ showRiverOnMap: vi.fn() }), "T3Q-16", RIVER_ID, "묵현천");
    await waitFor(() => expect(container.querySelector(".dp-acc")).not.toBeNull());
    expect(h.calls.find((c) => c.api === "T3Q-16")).toMatchObject({ id: RIVER_ID, query: { station_limit: "500" } });
    expect(h.calls.find((c) => c.api === "T3Q-18")?.body).toEqual({ source_ids: [RIVER_ID], size: 500 });
    await waitFor(() => expect(h.geoCalls).toHaveLength(1));
    expect(h.geoCalls[0]).toEqual([{ ref: `river:${RIVER_ID}`, key: "river_code", value: "1024180" }]);
  });

  it("머리(하천명 · 「구분 · 수계」) · 요약 3칸 · 아코디언 여덟(모두 접힘)", async () => {
    const { container } = pane(mockExplore(), "T3Q-16", RIVER_ID, "답의 이름");
    await waitFor(() => expect(titles(container)).toEqual(["기본정보", "하천기본계획", "확률강우량", "치수 대책", "위험구간", "측점별 제원", "하천시설", "관련 객체"]));
    expect(container.querySelector(".dp-title")?.textContent).toBe("묵현천");
    expect(container.querySelector(".dp-sub")?.textContent).toBe("지방하천 · 북한강 수계");
    expect([...container.querySelectorAll(".dp-cell")].map((c) => c.textContent)).toEqual(["하천 구분지방하천", "하천 길이10.6 km", "유역면적37 ㎢"]);
    expect([...container.querySelectorAll(".dp-acc-item")].every((d) => !d.hasAttribute("open"))).toBe(true);
  });

  it("기본정보 — 상위 하천은 하천 상세 링크, 지정 괄호 안 끝 빈칸만 걷음, 빈 값은 「—」", async () => {
    const x = mockExplore();
    const { container } = pane(x, "T3Q-16", RIVER_ID, "");
    await waitFor(() => expect(container.querySelector(".dp-acc")).not.toBeNull());
    expect(kv(accOf(container, "기본정보"))).toEqual([
      ["하천 구분", "지방하천"],
      ["수계", "북한강 수계"],
      ["상위 하천", "북한강"],
      ["하천 길이", "10.6 km"],
      ["유역면적", "37 ㎢"],
      ["지정", "경기3148호 (1965.03.01)"],
      ["관리기관", "—"],
      ["지나는 행정구역", "—"],
    ]);
    fireEvent.click(screen.getByRole("button", { name: "북한강" }));
    expect(x.openDetail).toHaveBeenCalledWith("T3Q-16", "RV-1002710", "북한강");
  });

  it("하천기본계획 — 계획명은 계획지식 상세 링크 · 기준연도", async () => {
    const x = mockExplore();
    const { container } = pane(x, "T3Q-16", RIVER_ID, "");
    await waitFor(() => expect(container.querySelector(".dp-acc")).not.toBeNull());
    const acc = accOf(container, "하천기본계획");
    expect(kv(acc)).toEqual([
      ["계획명", "묵현천 등 12개 하천기본계획 및 하천시설관리대장 작성"],
      ["기준연도", "2020년"],
    ]);
    fireEvent.click(screen.getByRole("button", { name: "묵현천 등 12개 하천기본계획 및 하천시설관리대장 작성" }));
    expect(x.openDetail).toHaveBeenCalledWith("T3Q-17", PLAN_ID, "묵현천 등 12개 하천기본계획 및 하천시설관리대장 작성");
  });

  it("측점별 제원 — 값이 온 칸만 열, 받은 측점 수 · 출처 / 관련 객체 — 계획(대상 하천) · 지류 둘", async () => {
    const x = mockExplore();
    const { container } = pane(x, "T3Q-16", RIVER_ID, "");
    await waitFor(() => expect(titles(container)).toContain("관련 객체"));
    const st = accOf(container, "측점별 제원");
    const cols = [...st.querySelectorAll("thead th")].map((th) => th.textContent);
    expect(cols[0]).toBe("측점");
    expect(cols).not.toContain("계획하폭(m)"); // 모두 null
    expect(st.querySelector(".rvp-src")?.textContent).toMatch(/곳 · 출처 · 묵현천 등 12개 하천기본계획 및 하천시설관리대장 작성\(2020년\)$/);
    const rel = accOf(container, "관련 객체");
    expect([...rel.querySelectorAll(".dp-related")].map((li) => li.textContent)).toEqual([
      "계획묵현천 하천기본계획 — 묵현천 등 12개 하천기본계획 및 하천시설관리대장 작성대상 하천",
      "하천마석우천지류",
      "하천맹동천지류",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "마석우천" }));
    expect(x.openDetail).toHaveBeenCalledWith("T3Q-16", "RV-1024190", "마석우천");
  });

  // 도형 조회는 하천 코드마다 한 번만(모듈 저장소) — 시험마다 다른 하천 코드를 쓴다
  const riverAs = (code: string) => {
    const env = rec("T3Q-16");
    h.env.set(`T3Q-16:RV-${code}`, { http: 200, envelope: { ...env, result: { ...env.result, river_id: `RV-${code}`, river_code: code } } });
    return `RV-${code}`;
  };

  it("[지도에서 보기]는 EXT-01 도형이 있을 때만 — 누르면 그 도형과 함께 지도에 짚기를 맡긴다", async () => {
    const id = riverAs("9000001");
    h.geo.set("river_code:9000001", { type: "LineString", coordinates: [[127.2, 37.6], [127.3, 37.7]] });
    const showRiverOnMap = vi.fn();
    pane(mockExplore({ showRiverOnMap }), "T3Q-16", id, "");
    fireEvent.click(await screen.findByRole("button", { name: "지도에서 보기" }));
    expect(showRiverOnMap).toHaveBeenCalledWith({ id, name: "묵현천", code: "9000001", geometry: { type: "LineString", coordinates: [[127.2, 37.6], [127.3, 37.7]] }, precision: "EXACT" });
  });

  it("도형이 없거나 지도에 짚을 길(showRiverOnMap)이 없으면 [지도에서 보기]가 서지 않는다", async () => {
    const none = riverAs("9000002");
    const { container } = pane(mockExplore({ showRiverOnMap: vi.fn() }), "T3Q-16", none, "");
    await waitFor(() => expect(h.geoCalls).toHaveLength(1));
    await waitFor(() => expect(container.querySelector(".dp-acc")).not.toBeNull());
    expect(screen.queryByRole("button", { name: "지도에서 보기" })).toBeNull();
    cleanup();
    h.geo.set("river_code:9000003", { type: "Point", coordinates: [127, 37] });
    const noWay = riverAs("9000003");
    const v = pane(mockExplore(), "T3Q-16", noWay, "");
    await waitFor(() => expect(h.geoCalls).toHaveLength(2));
    await waitFor(() => expect(v.container.querySelector(".dp-acc")).not.toBeNull());
    expect(screen.queryByRole("button", { name: "지도에서 보기" })).toBeNull();
  });

  it("못 찾으면 「하천 정보를 찾을 수 없습니다.」 · 못 받으면 「하천 정보를 불러오지 못했습니다. …」 — 머리 없이 빈 상태 하나", async () => {
    const { container } = pane(mockExplore(), "T3Q-16", "RV-NOPE", "없는 하천");
    expect(await screen.findByText("하천 정보를 찾을 수 없습니다.")).toBeTruthy();
    expect(container.querySelector(".dp-head")).toBeNull();
    cleanup();
    pane(mockExplore(), "T3Q-16", "RV-FAIL", "못 받는 하천");
    expect(await screen.findByText("하천 정보를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.")).toBeTruthy();
  });
});

describe("유사사례 0건 구분(FUN-UFR-401002) — 개발서버 SimilarSummary 15fb1f5", () => {
  const card = async (tag: string, envelope: unknown | null) => {
    if (envelope) h.env.set(`T3Q-04:${tag}`, { http: 200, envelope });
    const v = render(<SimilarSummary ctx={{ tag, region: { name: "부산광역시" } }} answer="답" regionName="부산광역시" />);
    await waitFor(() => expect(v.container.querySelector(".sim-card")).not.toBeNull());
    return v.container;
  };

  it("정상 0건 — 카드를 두고 「유사사례 0건」 + 「조건에 맞는 유사사례가 없습니다.」", async () => {
    const c = await card("empty", { status: "NO_RESULT", result: { total_count: 0, items: [] }, data_gaps: [] });
    expect(c.querySelector(".sm-cond")?.textContent).toBe("부산광역시 · 유사사례 0건");
    expect(c.textContent).toContain("조건에 맞는 유사사례가 없습니다.");
  });

  it("미제공 — 「제공된 데이터가 없습니다.」(건수 줄은 지역만)", async () => {
    const c = await card("none", { status: "DATA_NOT_AVAILABLE", result: null, data_gaps: [{ component: "similar", reason: "NOT_IN_SOURCE" }] });
    expect(c.querySelector(".sm-cond")?.textContent).toBe("부산광역시");
    expect(c.textContent).toContain("제공된 데이터가 없습니다.");
  });

  it("연계오류 — 「유사사례 검색을 불러오지 못했습니다.」", async () => {
    const c = await card("fail", null);
    expect(c.textContent).toContain("유사사례 검색을 불러오지 못했습니다.");
    expect(c.textContent).not.toContain("조건에 맞는 유사사례가 없습니다.");
  });
});

describe("데이터군 「계획지식」 — T3Q-06 계획명 + 「유형 · 대상지역 · 기준연도년」(FUN-UFR-604002)", () => {
  it("계획 ID 들로 T3Q-06 을 묻고, 이름·작은 글을 목록 값으로. 누르면 상세 탭 이름도 목록과 같게", async () => {
    const ids = ["RBP-1024180202010", "HZP-NDIZ"];
    h.env.set(`T3Q-06:${ids.join("|")}`, { http: 200, envelope: rec("T3Q-06") });
    const onEntity = vi.fn();
    const items = ids.map((id, i) => ({ key: id, name: `답의 이름 ${i}`, ref: { ref: `r${i}`, entity_type: "PLAN", entity_id: id, display_name: `답의 이름 ${i}` }, meta: [], marks: [] }));
    const { container } = render(<DataGroupTabs id="dg" groups={[{ key: "PLAN", label: "계획지식", count: 2, unit: "건", items }]} selected={null} onSelect={vi.fn()} onEntity={onEntity} />);
    await waitFor(() => expect(container.querySelectorAll(".dg-meta").length).toBe(2));
    expect(h.calls.find((c) => c.api === "T3Q-06")?.body).toEqual({ plan_ids: ids, page: { page: 1, size: 2 } });
    expect([...container.querySelectorAll(".dg-name")].map((x) => x.textContent)).toEqual(["묵현천 하천기본계획 — 묵현천 등 12개 하천기본계획 및 하천시설관리대장 작성", "자연재해위험개선지구 중기정비계획"]);
    expect([...container.querySelectorAll(".dg-meta")].map((x) => x.textContent)).toEqual(["하천기본계획 · 묵현천(1024180) · 2020년 · RBP-1024180202010 · 계획홍수량 최대 470㎥/s", "위험지구 정비계획 · 전국 · - · HZP-NDIZ · 자연재해위험개선지구 2,848곳(원천 표 «자연재해위험개선지구_중기정비계획_총괄조서»)"]);
    fireEvent.click(screen.getByRole("button", { name: "자연재해위험개선지구 중기정비계획" }));
    expect(onEntity).toHaveBeenCalledWith(expect.objectContaining({ entity_id: "HZP-NDIZ", display_name: "자연재해위험개선지구 중기정비계획" }));
  });
});

describe("답 글 하천 링크 · 탭 이름 갈래", () => {
  it("하천은 도형이 없다고 짚혀 와도 링크(하천 상세가 열린다), 그 밖은 도형 없으면 글자", () => {
    const river = { ref: "r1", entity_type: "RIVER", entity_id: "RV-1", map: { key: "river_code", value: "1", has_geometry: false } };
    const area = { ref: "r2", entity_type: "RISK_AREA", entity_id: "HZ-1", map: { key: "hazard_zone_id", value: "1", has_geometry: false } };
    expect(mappable(river as never)).toBe(false);
    expect(linkable(river as never)).toBe(true);
    expect(linkable(area as never)).toBe(false);
  });

  it("이름이 같은 계획·하천 탭은 갈래(계획지식 · 하천)를 붙여 가른다", () => {
    const tabs: PanelTab[] = [
      { key: "d:T3Q-16:RV-1", kind: "detail", title: "동천", detail: { api: "T3Q-16", id: "RV-1", label: "동천" } },
      { key: "d:T3Q-17:RBP-1", kind: "detail", title: "동천", detail: { api: "T3Q-17", id: "RBP-1", label: "동천" } },
    ];
    expect([...tabTitles(tabs).values()]).toEqual(["동천 · 하천", "동천 · 계획지식"]);
  });
});
