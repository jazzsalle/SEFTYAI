// @vitest-environment jsdom
// 사건 상세 패널(EventDetail = 개발서버 EventPane) — 녹화한 T3Q 응답으로 그려 본다.
// 개발서버 15fb1f5 · 745c72c · ab3ec91 · c60a28d 뒤 짜임: 머리(「사건 ID」·제목·칩·「주관 … · 데이터 기준 …」) → 유사도 점수·도움말 →
// 기본정보(요약 글 + 기본정보 줄) → 아코디언 넷(모두 접힘) 유사도 근거 → 피해·복구 → 사건 이력 → 보고서·근거.
// 「사건 개요」 칸은 없어졌고 「사건 타임라인」은 「사건 이력」(처음 5건 · 더보기 5건씩 · 다 보이면 다음 쪽)이다.
// npx vitest run harness/explore
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import EventDetail from "@/components/explore/EventDetail";
import { won } from "@/components/summary/SimilarSummary";

type Req = { api: string; id?: string; body?: unknown; query?: Record<string, string> };
const h = vi.hoisted(() => ({ env: new Map<string, { http: number; envelope: unknown }>(), calls: [] as { api: string; id?: string; body?: unknown; query?: Record<string, string> }[] }));

vi.mock("@/lib/api", () => {
  class ApiError extends Error {
    status: number;
    body: unknown;
    constructor(status: number, message: string, body: unknown) {
      super(message);
      this.status = status;
      this.body = body;
    }
  }
  return {
    ApiError,
    api: async (_path: string, init: { json?: Req } = {}) => {
      const req = init.json ?? { api: "" };
      h.calls.push(req);
      // 근거 조회(T3Q-19)는 ID 칸 없이 body.object_id 로 보낸다. 사건 이력 2쪽부터는 `:p{쪽}` 열쇠로만 찾는다(없으면 프록시 502)
      const key = `${req.api}:${req.id ?? (req.body as { object_id?: string } | undefined)?.object_id ?? ""}`;
      const page = req.query?.page;
      const hit = page && page !== "1" ? h.env.get(`${key}:p${page}`) : h.env.get(key);
      if (!hit) throw new ApiError(502, "정보를 불러오지 못했습니다.", null);
      return { api: req.api, http: hit.http, ms: 1, envelope: hit.envelope };
    },
  };
});

const REC = join(__dirname, "..", "recordings");
type Rec = { id: string; http: number; body: unknown; response: Record<string, unknown> };
const data = JSON.parse(readFileSync(join(REC, "data_2026-10-27T15-53-38-514Z.json"), "utf8")) as Rec[];
const rec = (k: string) => {
  const r = data.find((x) => x.id === k);
  if (!r) throw new Error(`녹화 없음: ${k}`);
  return r;
};
const a10 = JSON.parse(readFileSync(join(REC, "a10_similar_details_2026-10-27T22-21-15-740Z.json"), "utf8")) as Record<string, { path: string; response: unknown }>;

const EV = "T10107-20200728-0001"; // 2020년 7.28.~8.11. 호우 — 네 조회 모두 녹화(사건 이력 102건 중 100건)
const SAME = "T10107-20210825-0001"; // 시작 = 종료(2021-08-25)
const NONE = "T00000-00000000-0000"; // 없는 사건(NO_RESULT · 404)
const REP = "T10107-20990101-0001"; // 보고서가 이어진 사건(지어 만든 응답 — 보고서 묶음 그리기 시험용)
h.env.set(`T3Q-10:${EV}`, { http: 200, envelope: rec("T3Q-10").response });
h.env.set(`T3Q-11:${EV}`, { http: 200, envelope: rec("T3Q-11").response });
h.env.set(`T3Q-12:${EV}`, { http: 200, envelope: rec("T3Q-12").response });
h.env.set(`T3Q-13:${EV}`, { http: 200, envelope: rec("T3Q-13").response });
h.env.set(`T3Q-19:${EV}`, { http: 200, envelope: rec("T3Q-19").response });
const same = Object.values(a10).find((x) => x.path === `/events/${SAME}`);
if (!same) throw new Error("A10 녹화에 시작=종료 사건이 없음");
h.env.set(`T3Q-10:${SAME}`, { http: 200, envelope: same.response });
h.env.set(`T3Q-10:${NONE}`, { http: 404, envelope: rec("NEG-unknown-event").response });
const ctx = (rec("T3Q-11").body as { query_context: Record<string, unknown> }).query_context;
/** EV 와 같은 응답을 다른 사건 ID 로 — 공용 조회 저장소가 받은 2xx 봉투를 다시 쓰므로 다음 쪽을 다르게 줄 시험마다 ID 를 따로 쓴다 */
const clone = (id: string) => {
  for (const k of ["T3Q-10", "T3Q-11", "T3Q-12", "T3Q-13", "T3Q-19"]) h.env.set(`${k}:${id}`, h.env.get(`${k}:${EV}`)!);
  return id;
};

const ev10 = rec("T3Q-10").response as { result: Record<string, unknown> & { available_sections: Record<string, boolean> } };
h.env.set(`T3Q-10:${REP}`, {
  http: 200,
  envelope: { ...ev10, result: { ...ev10.result, available_sections: { similarity: false, timeline: false, damage_response: false, report: true, evidence: false, satellite: false } } },
});
h.env.set(`T3Q-13-reports:${REP}`, {
  http: 200,
  envelope: {
    status: "SUCCESS",
    result: {
      total_count: 3,
      reports: [
        { report_id: "R1", title: "호우 대처상황 보고(1보)", report_no: 1, as_of: "2099-01-01T06:00:00", disclosure_level: "비공개", agency: "중앙재난안전대책본부", link: { selection_criteria: "기간·지역 일치" }, headlines: ["#### □ 개요", "호우 특보 발효"], sections: [{ heading: "대응상황", lines: ["비상 1단계"] }] },
        { report_id: "R2", title: "호우 대처상황 보고(2보)", as_of: "2099-01-02", as_of_precision: "DATE", disclosure_level: "공개", headlines: ["특보 해제"] },
      ],
    },
    warnings: [],
  },
});

type Tl = { total_count: number; items: (Record<string, unknown> & { category: string; occurred_at: string; description: string })[] };
const tl = rec("T3Q-12").response.result as Tl;
const rowsOf = (el: Element | null | undefined) => [...(el?.querySelectorAll("tbody tr") ?? [])].map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent));
/** 글자로 단추 찾기(접힌 아코디언 안의 단추도) */
const btn = (c: Element, name: string) => {
  const b = [...c.querySelectorAll("button")].find((x) => x.textContent === name);
  if (!b) throw new Error(`단추 없음: ${name}`);
  return b;
};
const hasBtn = (c: Element, name: string) => [...c.querySelectorAll("button")].some((x) => x.textContent === name);

afterEach(() => cleanup());

/** 다섯 조회가 모두 그려질 때까지 */
async function full(id = EV) {
  const v = render(<EventDetail id={id} label="목록에서 받은 이름" ctx={ctx} />);
  await screen.findByText("공공시설 시설유형별 피해액");
  await screen.findByText("요인군 기여");
  await waitFor(() => expect(v.container.querySelector(".evp-tl")).not.toBeNull());
  await waitFor(() => expect(v.container.querySelector(".evp-evd")).not.toBeNull());
  return v.container;
}
const secOf = (c: Element, name: string) => [...c.querySelectorAll(".evp-sec")].find((s) => s.querySelector("h3")?.textContent === name)!;

describe("사건 상세 패널 — 개발서버 EventPane 짜임(15fb1f5)", () => {
  it("묶음 순서 기본정보 → 유사도 근거 → 피해·복구 → 사건 이력 → 보고서·근거, 아코디언 넷은 처음에 모두 접힘 · 소제목은 평글(.evp-h)", async () => {
    const c = await full();
    expect([...c.querySelectorAll("h3")].map((x) => x.textContent)).toEqual(["기본정보", "유사도 근거", "피해·복구", "사건 이력", "보고서·근거"]);
    expect([...c.querySelectorAll("h3")].every((x) => x.className === "evp-h")).toBe(true);
    const folds = [...c.querySelectorAll("details.evp-fold")];
    expect(folds.map((f) => f.querySelector("summary h3")?.textContent)).toEqual(["유사도 근거", "피해·복구", "사건 이력", "보고서·근거"]);
    expect(folds.every((f) => !f.hasAttribute("open"))).toBe(true);
    expect(c.textContent).not.toContain("사건 개요");
    expect(c.textContent).not.toContain("사건 타임라인");
  });

  it("머리 — 「사건 ID …」 · 제목 · 칩(기간 · 재난유형 · 상태, 아이콘 없음) · 「주관 … · 데이터 기준 …」 한 줄", async () => {
    const c = await full();
    const ev = rec("T3Q-10").response as { result: { display_name: string; disaster_types: string[]; lead_agency: string; time_profile: { started_at: string; ended_at: string } }; meta: { base_time: string } };
    expect(c.querySelector(".evp-id")?.textContent).toBe(`사건 ID ${EV}`);
    expect(c.querySelector(".evp-title")?.textContent).toBe(ev.result.display_name);
    const chips = [...c.querySelectorAll(".evp-chip")].map((x) => x.textContent);
    expect(chips[0]).toBe(`${ev.result.time_profile.started_at} ~ ${ev.result.time_profile.ended_at}`);
    expect(chips.slice(1, 1 + ev.result.disaster_types.length)).toEqual(ev.result.disaster_types);
    expect(c.querySelector(".evp-chips svg")).toBeNull();
    expect(c.querySelector(".evp-sub")?.textContent).toBe(`주관 ${ev.result.lead_agency} · 데이터 기준 ${ev.meta.base_time.replace("T", " ").slice(0, 16)}`);
  });

  it("유사도 점수(FUN-UFR-404004) — 머리 아래 「유사도 (척도) 점수 [?]」, 점수·척도·도움말은 T3Q-11 값 그대로", async () => {
    const c = await full();
    const s = rec("T3Q-11").response.result as { similarity: { score: number; scale: string }; disclaimer: string };
    const sim = c.querySelector(".evp-sim")!;
    expect(sim.querySelector(".evp-sim-label")?.textContent).toBe(`유사도 (${s.similarity.scale})`);
    expect(sim.querySelector(".evp-sim-score")?.textContent).toBe(String(s.similarity.score));
    expect(sim.querySelector(".evp-help-btn")?.getAttribute("aria-label")).toBe("유사도 도움말");
    expect(sim.querySelector('[role="tooltip"]')?.textContent).toBe(s.disclaimer);
    // 점수 줄은 머리 바로 다음, 기본정보 앞
    expect(c.querySelector(".evp-head + .evp-sim")).not.toBeNull();
  });

  it("비교 조건이 없으면(유사도 근거를 묻지 않으면) 점수 줄도 없다", async () => {
    const { container } = render(<EventDetail id={SAME} label="" ctx={null} />);
    await screen.findByText(/^2021-08-25 ~ 2021-08-25$/);
    expect(container.querySelector(".evp-sim")).toBeNull();
  });

  it("기본정보(FUN-UFR-403001) — 요약 글 + 재난유형 · 진행 상태 · 발생시각 · 종료시각 · 대표지역 · 영향지역 · 주관기관 · 제공 항목", async () => {
    const c = await full();
    const sec = secOf(c, "기본정보");
    const r = ev10.result as unknown as { event_summary: string; lead_agency: string };
    expect(sec.querySelector(".evp-lead")?.textContent).toBe(r.event_summary);
    expect([...sec.querySelectorAll("dt")].map((x) => x.textContent)).toEqual(["재난유형", "진행 상태", "발생시각", "종료시각", "대표지역", "영향지역", "주관기관", "제공 항목"]);
    const dd = [...sec.querySelectorAll("dd")].map((x) => x.textContent);
    expect(dd[1]).toBe("종료");
    expect(dd[6]).toBe(r.lead_agency);
    expect(dd[7]).toContain("사건 이력 있음");
    expect(dd[7]).toContain("중대본 보고서 없음");
  });

  it("피해·복구 — 값 칸(재산피해·공공시설·사유시설 + 인명 네 칸 사망·실종·부상·이재민, 값 없으면 「—」) · 시설유형 막대 · 보고 단계 표", async () => {
    const c = await full();
    type Rcv = { report_level: string; item_count: number; damage_amount_krw: number; recovery_cost_krw: number };
    const dmg = (rec("T3Q-13").response.result as { damage: { property: { property_damage_krw: number }; facilities: { recovery: Rcv[] } } }).damage;
    const sec = secOf(c, "피해·복구");
    const labels = [...sec.querySelectorAll(".sm-value-label")].map((x) => x.textContent);
    expect(labels[0]).toBe("재산피해");
    expect(labels.slice(3)).toEqual(["사망", "실종", "부상", "이재민"]);
    const nums = [...sec.querySelectorAll(".sm-value-num")].map((x) => x.textContent);
    expect(nums.slice(3)).toEqual(["—", "—", "—", "16,767명"]);
    expect(sec.querySelector(".sm-value-num")?.textContent).toBe(won(dmg.property.property_damage_krw));
    const bars = [...sec.querySelectorAll(".sm-bar-label")].map((x) => x.textContent);
    expect(bars[0]).toBe("하수도 · 69건");
    expect(rowsOf(sec.querySelector(".evp-table"))).toEqual(dmg.facilities.recovery.map((x) => [x.report_level, String(x.item_count), won(x.damage_amount_krw), won(x.recovery_cost_krw)]));
  });

  it("유사도 근거 — 요인군 기여 막대 + 요인 표(요인 · 현재 조건 · 과거 사례 · 일치도 · 기여도)", async () => {
    const c = await full();
    const fold = secOf(c, "유사도 근거");
    expect(fold.querySelector(".sm-mod-title")?.textContent).toBe("요인군 기여");
    expect([...fold.querySelectorAll("thead th")].map((x) => x.textContent)).toEqual(["요인", "현재 조건", "과거 사례", "일치도", "기여도"]);
    expect(rowsOf(fold)[0]).toEqual(["재난유형 · 재난유형", "T10107 호우", "T10107 호우", "1", "46.6667"]);
  });
});

describe("사건 이력(FUN-UFR-501001, 개발서버 745c72c) — 처음 5건 · 더보기 5건씩 · 다 보이면 다음 쪽", () => {
  it("T3Q-12 첫 쪽은 page=1 · size=100 으로 묻는다", async () => {
    h.calls.length = 0;
    await full(clone("T10107-20200728-0005")); // 저장소에 받아 둔 쪽은 다시 묻지 않으므로 새 ID 로
    expect(h.calls.find((x) => x.api === "T3Q-12")?.query).toEqual({ page: "1", size: "100" });
  });

  it("분류별 개수 칩 · 처음 5건 · 「전체 N건 중 n건 표시」(N 은 T3Q total_count 그대로) · [사건 이력 더보기]로 5건씩", async () => {
    const c = await full();
    const sec = secOf(c, "사건 이력");
    expect(sec.querySelectorAll(".sm-count").length).toBe(new Set(tl.items.map((i) => i.category)).size);
    expect(sec.querySelectorAll(".evp-tl > li").length).toBe(5);
    expect(sec.textContent).toContain(`전체 ${tl.total_count}건 중 5건 표시`);
    expect(sec.querySelector(".evp-tl-at")?.textContent).toBe(tl.items[0].occurred_at.replace("T", " ").slice(0, 16));
    fireEvent.click(btn(sec, "사건 이력 더보기"));
    expect(sec.querySelectorAll(".evp-tl > li").length).toBe(10);
    expect(sec.textContent).toContain(`전체 ${tl.total_count}건 중 10건 표시`);
  });

  it("받은 기록을 다 보이면 다음 쪽(page=2)을 받아 이어 붙인다 — 다 받으면 단추가 사라진다", async () => {
    const id = clone("T10107-20200728-0002");
    const extra = [{ ...tl.items[0], description: "다음 쪽 기록 하나" }, { ...tl.items[1], description: "다음 쪽 기록 둘" }];
    h.env.set(`T3Q-12:${id}:p2`, { http: 200, envelope: { status: "SUCCESS", result: { total_count: tl.total_count, items: extra } } });
    const c = await full(id);
    const sec = secOf(c, "사건 이력");
    h.calls.length = 0;
    while (sec.querySelectorAll(".evp-tl > li").length < tl.items.length) fireEvent.click(btn(sec, "사건 이력 더보기"));
    expect(h.calls.some((x) => x.api === "T3Q-12")).toBe(false);
    fireEvent.click(btn(sec, "사건 이력 더보기"));
    await waitFor(() => expect(sec.querySelectorAll(".evp-tl > li").length).toBe(tl.items.length + 2));
    expect(h.calls.find((x) => x.api === "T3Q-12")?.query).toEqual({ page: "2", size: "100" });
    expect(sec.textContent).toContain(`전체 ${tl.total_count}건 중 ${tl.items.length + 2}건 표시`);
    expect(sec.textContent).toContain("다음 쪽 기록 둘");
    expect(hasBtn(sec, "사건 이력 더보기")).toBe(false);
  });

  it("다음 쪽을 못 받으면(프록시 502) 받은 만큼 두고 「사건 이력 일부를 불러오지 못했습니다.」 + [다시 시도] → 다시 받으면 이어 붙인다", async () => {
    const id = clone("T10107-20200728-0003");
    const c = await full(id);
    const sec = secOf(c, "사건 이력");
    while (sec.querySelectorAll(".evp-tl > li").length < tl.items.length) fireEvent.click(btn(sec, "사건 이력 더보기"));
    fireEvent.click(btn(sec, "사건 이력 더보기"));
    await waitFor(() => expect(sec.querySelector(".evp-alert")?.textContent).toBe("사건 이력 일부를 불러오지 못했습니다."));
    expect(sec.querySelectorAll(".evp-tl > li").length).toBe(tl.items.length);
    expect(hasBtn(sec, "사건 이력 더보기")).toBe(false);
    h.env.set(`T3Q-12:${id}:p2`, { http: 200, envelope: { status: "SUCCESS", result: { total_count: tl.total_count, items: [tl.items[0]] } } });
    fireEvent.click(btn(sec, "다시 시도"));
    await waitFor(() => expect(sec.querySelectorAll(".evp-tl > li").length).toBe(tl.items.length + 1));
    expect(sec.querySelector(".evp-alert")).toBeNull();
  });

  it("T3Q 가 실패 봉투(403 FORBIDDEN)를 주면 일시 오류가 아니라 [다시 시도] 없이 알림만", async () => {
    const id = clone("T10107-20200728-0004");
    h.env.set(`T3Q-12:${id}:p2`, { http: 403, envelope: { status: "FORBIDDEN", result: null } });
    const c = await full(id);
    const sec = secOf(c, "사건 이력");
    while (sec.querySelectorAll(".evp-tl > li").length < tl.items.length) fireEvent.click(btn(sec, "사건 이력 더보기"));
    fireEvent.click(btn(sec, "사건 이력 더보기"));
    await waitFor(() => expect(sec.querySelector(".evp-alert")).not.toBeNull());
    expect(hasBtn(sec, "다시 시도")).toBe(false);
  });
});

describe("보고서·근거(FUN-UFR-503001, 개발서버 ab3ec91)", () => {
  it("제공 항목에 보고서가 없다고 한 사건은 묻지 않고 「연결된 보고서 요약이 없습니다.」", async () => {
    h.calls.length = 0;
    const c = await full();
    const sec = secOf(c, "보고서·근거");
    expect(h.calls.some((x) => x.api === "T3Q-13-reports")).toBe(false);
    expect([...sec.querySelectorAll("h4.dp-h")].map((x) => x.textContent)).toEqual(["중대본보고서", "근거"]);
    expect(sec.textContent).toContain("연결된 보고서 요약이 없습니다.");
  });

  it("보고서가 이어진 사건 — T3Q-13 reports(size=50) · 처음 1건(제목 · 공개등급 · 기준 시각 · 보고 차수 · 발행기관 · 연결 기준 · 요약) + 「N건 더보기」", async () => {
    h.calls.length = 0;
    const { container } = render(<EventDetail id={REP} label="" ctx={null} />);
    await waitFor(() => expect(container.querySelector(".dp-text")).not.toBeNull());
    expect(h.calls.find((x) => x.api === "T3Q-13-reports")).toMatchObject({ id: REP, query: { size: "50" } });
    const sec = secOf(container, "보고서·근거");
    expect(sec.querySelectorAll(".dp-text").length).toBe(1);
    const first = sec.querySelector(".dp-text")!;
    expect(first.querySelector(".dp-text-strong")?.textContent).toBe("호우 대처상황 보고(1보)");
    expect(first.querySelector(".dp-badge--warn")?.textContent).toBe("비공개");
    expect(first.querySelector(".dp-text-meta")?.textContent).toBe("기준 시각 2099.01.01 06:00보고 차수 1발행기관 중앙재난안전대책본부");
    expect(first.textContent).toContain("연결 기준 · 기간·지역 일치");
    expect(first.textContent).toContain("□ 개요");
    expect(first.textContent).not.toContain("####");
    expect(sec.textContent).toContain("전체 3건 중 2건만 받았습니다.");
    expect(sec.textContent).toContain("요약은 보고서 원문 발췌이고, 수치는 보고 시각의 잠정 집계입니다.");
    fireEvent.click(btn(sec, "1건 더보기 ▾"));
    const all = [...sec.querySelectorAll(".dp-text")];
    expect(all.length).toBe(2);
    // 날짜까지만 아는 보고서는 00:00 을 붙이지 않고, 공개는 주의 색이 아니다
    expect(all[1].querySelector(".dp-text-meta")?.textContent).toBe("기준 시각 2099.01.02");
    expect(all[1].querySelector(".dp-badge--warn")).toBeNull();
  });

  it("근거 — 받은 항목마다 한 줄 「제목 쪽」 굵게 · 장 경로", async () => {
    type EvdEnv = { result: { items: { title: string | null; page: string | null; section_path: string | null }[] } };
    const evd = rec("T3Q-19").response as unknown as EvdEnv;
    const sec = secOf(await full(), "보고서·근거");
    const lines = [...sec.querySelectorAll("ul.evp-evd > li")].map((li) => li.textContent);
    expect(lines).toEqual(evd.result.items.map((it) => [it.title, it.page].filter(Boolean).join(" ") + (it.section_path ? ` · ${it.section_path}` : "")));
  });

  it("근거를 받지 못하면 「불러오지 못했습니다.」", async () => {
    const { container } = render(<EventDetail id={SAME} label="" ctx={null} />);
    await waitFor(() => expect(secOf(container, "보고서·근거")?.textContent).toContain("근거불러오지 못했습니다."));
  });

  it("근거 조회는 사건 ID 로(실측과 같은 요청 모양 — 호출자 칸은 서버 쪽)", async () => {
    h.calls.length = 0;
    render(<EventDetail id={SAME} label="" ctx={null} />);
    await waitFor(() => expect(h.calls.some((x) => x.api === "T3Q-19")).toBe(true));
    const call = h.calls.find((x) => x.api === "T3Q-19");
    expect(call?.id).toBeUndefined();
    const shape = { ...(rec("T3Q-19").body as Record<string, unknown>) };
    delete shape.caller;
    expect(call?.body).toEqual({ ...shape, object_id: SAME });
  });
});

describe("사건 상세 패널 — 비어 있음·실패", () => {
  it("없는 사건 — 「사건 상세를 불러오지 못했습니다.」", async () => {
    render(<EventDetail id={NONE} label="없는 사건" ctx={null} />);
    expect(await screen.findByText("사건 상세를 불러오지 못했습니다.")).toBeTruthy();
  });

  it("비교 조건이 없으면 유사도 근거를 조회하지 않는다 — 「해당 정보가 제공되지 않습니다.」", async () => {
    h.calls.length = 0;
    const { container } = render(<EventDetail id={SAME} label="" ctx={null} />);
    await screen.findByText(/^2021-08-25 ~ 2021-08-25$/);
    expect(h.calls.some((x) => x.api === "T3Q-11")).toBe(false);
    expect(secOf(container, "유사도 근거").textContent).toBe("유사도 근거해당 정보가 제공되지 않습니다.");
  });

  it("제공처가 주지 않는 묶음(사건 이력 없음)은 「해당 정보가 제공되지 않습니다.」, 받은 사실은 제공 항목 줄에", async () => {
    const { container } = render(<EventDetail id={SAME} label="" ctx={null} />);
    await screen.findByText(/^2021-08-25 ~ 2021-08-25$/);
    expect(secOf(container, "사건 이력").textContent).toBe("사건 이력해당 정보가 제공되지 않습니다.");
    expect(container.textContent).toContain("사건 이력 없음");
  });
});
