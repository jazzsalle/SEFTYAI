// @vitest-environment jsdom
// 「비가 이만큼 오면」 강우 막대(FUN-UFR-706001~706005 · 개발서버 RainBar 와 같은 동작 — components/map/RainSlider, /api/rain/points → T3Q-37).
// 단추는 늘 있고, 누르면 기준지역으로 우리 서버에 묻는다 — 점 있음 = 막대, 전국·시·도·자료 없음·오류 = 안내 창. 요약 보기 중에는 단추를 막는다.
// 1·3·12·24시간 탭, 머리 [하천범람지도]·[도시침수지도], 산사태위험지도 1·2급 판정(T3Q-37 zone_overlap), 점 카드 ①~⑤(③ T3Q-38 관측소 강우 극값 · ④ T3Q-05 위험·취약지역), [과거 피해 상세](119 = 신고 시각·구조 유형).
// 열린 채 새 답·다른 답·[지도에서 보기]면 닫는다. npx vitest run harness/map/rainSlider
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BaseRegion } from "@/lib/baseRegion";
import type { RainPointsResult, RainRec } from "@/lib/rainTypes";
import OlMap from "ol/Map";
import View from "ol/View";
import RainSlider from "@/components/map/RainSlider";

const YC: BaseRegion = { sido: { code: "47", name: "경상북도" }, sigungu: { code: "47230", name: "영천시" } };
const BUSAN: BaseRegion = { sido: { code: "26", name: "부산광역시" } };

/** 2026-12-11 영천시 실조회(T3Q-37)에서 줄인 모양 — 값은 응답 그대로 옮긴 것 */
const rec = (o: Partial<RainRec> & { event: string }): RainRec => ({
  eventId: null, from: null, to: null, stationId: "281", station: "영천",
  v1: null, v3: null, v12: null, v24: null, total: null, nullReason: null, pub: [], prv: null, fire: [], ...o,
});
const ev2407 = { eventId: "T10107-20240708-0001", event: "2024년 7.8.~19. 호우", from: "2024-07-08", to: "2024-07-19" };
const ev2507 = { eventId: "T10107-20250716-0001", event: "2025년 7.16.~7.20. 호우", from: "2025-07-16", to: "2025-07-20" };
const DATA: RainPointsResult = {
  status: "SUCCESS",
  region: { code: "47230", name: "경상북도 영천시", level: "SIGUNGU" },
  points: [
    {
      id: "4723010200", name: "망정동", fullName: "경상북도 영천시 망정동", lon: 128.95, lat: 35.98, precision: "dong_center",
      recs: [
        rec({
          ...ev2407, v1: 42.7, v3: 99, v12: 131.7, total: 281,
          pub: [{ id: "FD-2024-1001-56-47230-7", name: "망정우로지 구거", type: "소규모시설", damageClass: "유실", what: "구거 축조블록 유실", damagedOn: "2024-07-11", addr: "경상북도 영천시 망정동", dmg: 44569000, fix: 0, amountStage: "확정" }],
          fire: [{ id: "FR-1", reportedAt: "2024-07-11T07:33:51", rescueType: "자연재해" }],
        }),
        rec({ ...ev2507, v1: 35.1, v3: 45.1, v12: 78.6, total: 200.9, prv: { n: 1, kinds: [{ kind: "농림시설", count: 1 }] } }),
      ],
    },
    {
      id: "4723012200", name: "도림동", fullName: "경상북도 영천시 도림동", lon: 128.93, lat: 36.01, precision: "dong_center",
      recs: [rec({ ...ev2507, v1: 20, v3: 30, v12: 50, total: 120, fire: [{ id: "FR-2", reportedAt: "2025-07-19T16:48:55", rescueType: "구조" }] })],
    },
    {
      id: "4723032021", name: "신녕면 치산리", fullName: "경상북도 영천시 신녕면 치산리", lon: 128.8, lat: 36.05, precision: "dong_center",
      recs: [rec({ ...ev2407, stationId: "826", station: "신녕", nullReason: "NO_OBSERVATION", pub: [{ id: "FD-9", name: "치산교" }] })],
    },
    {
      id: "4723031021", name: "청통면 대평리", fullName: "경상북도 영천시 청통면 대평리", lon: 128.85, lat: 36.0, precision: "dong_center",
      recs: [rec({ ...ev2507, v3: 20, v12: 40, prv: { n: 4, kinds: [{ kind: "주택", count: 3 }, { kind: "농경지", count: 1 }] } })],
    },
  ],
  stations: [
    { id: "281", name: "영천", kind: "ASOS", lon: 128.95, lat: 35.98 },
    { id: "826", name: "신녕", kind: "AWS", lon: 128.79, lat: 36.04 },
  ],
  unplaced: 1,
  truncated: false,
};

/* ── 화면 — 우리 서버 대신 가짜 fetch ── */
type Reply = { status?: number; body: unknown };
let calls: { url: string; body: unknown }[] = [];
let pointsReply: () => Reply = () => ({ body: DATA });
const EXTREMES = {
  status: "SUCCESS",
  result: {
    items: [{
      station_id: "281", name: "영천", kind: "ASOS",
      max_1h: { value_mm: 64.5, on: "2024-07-10", source: "ASOS" },
      max_day: { value_mm: 250.1, on: "2024-07-10", source: "ASOS" },
      max_24h: { value_mm: 280.2, ended_at: "2024-07-11T03:00:00", source: "ASOS" },
      data_period: { from: "2014-01-01", to: "2025-12-31", days: 4383, continuous: true },
      official_extreme: false,
    }],
  },
};
beforeEach(() => {
  calls = [];
  pointsReply = () => ({ body: DATA });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ url, body });
    let r: Reply = { status: 404, body: { error: "없음" } };
    if (url === "/api/rain/points") r = pointsReply();
    else if (url === "/api/t3q/data" && body.api === "T3Q-38") r = { body: { api: body.api, http: 200, ms: 1, envelope: EXTREMES } };
    else if (url === "/api/t3q/data") r = { body: { api: body.api, http: 200, ms: 1, envelope: { status: "SUCCESS", result: { total_count: 1, items: [{ category: "급경사지" }] } } } };
    else if (url.startsWith("/api/map/")) r = { body: { items: [] } };
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.querySelectorAll(".is-measuring").forEach((x) => x.remove());
});

const press = () => fireEvent.click(screen.getByRole("button", { name: /^(비가 이만큼 오면|불러오는 중)/ }));
async function openYc(props: Partial<Parameters<typeof RainSlider>[0]> = {}) {
  const v = render(<RainSlider map={null} base={YC} {...props} />);
  press();
  await screen.findByRole("slider");
  return v;
}

describe("RainSlider — 단추 · 요청 · 안내 창", () => {
  it("전국이면 묻지 않고 「기준지역을 고르면 볼 수 있습니다.」", async () => {
    render(<RainSlider map={null} base={null} />);
    press();
    expect((await screen.findByRole("alertdialog")).textContent).toContain("기준지역을 고르면 볼 수 있습니다.");
    expect(calls.filter((c) => c.url === "/api/rain/points")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "확인" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
  it("시·도 — 서버가 REGION_TOO_WIDE 면 「시·군·구나 읍·면·동을 고르면 볼 수 있습니다.」", async () => {
    pointsReply = () => ({ body: { status: "REGION_TOO_WIDE", region: null, points: [], stations: [], unplaced: 0, truncated: false } });
    render(<RainSlider map={null} base={BUSAN} />);
    press();
    const d = await screen.findByRole("alertdialog");
    expect(d.textContent).toContain("시·군·구나 읍·면·동을 고르면 볼 수 있습니다.");
    expect(d.textContent).toContain("시·도 전체는 한 번에 볼 수 없습니다.");
    expect(calls.find((c) => c.url === "/api/rain/points")!.body).toEqual({ base: { code: "26", name: "부산광역시", level: "SIDO" } });
  });
  it("자료가 없는 지역 — 「이 지역은 정보가 없습니다.」와 지역 이름", async () => {
    pointsReply = () => ({ body: { status: "NO_RESULT", region: null, points: [], stations: [], unplaced: 0, truncated: false } });
    render(<RainSlider map={null} base={YC} />);
    press();
    const d = await screen.findByRole("alertdialog");
    expect(d.textContent).toContain("이 지역은 정보가 없습니다.");
    expect(d.textContent).toContain("경상북도 영천시");
    expect(screen.queryByRole("slider")).toBeNull();
  });
  it.each([
    ["서버가 FAILED", () => ({ body: { status: "FAILED", region: null, points: [], stations: [], unplaced: 0, truncated: false } })],
    ["응답 오류", () => ({ status: 502, body: { error: "오류" } })],
  ])("받지 못하면 「지금 정보를 불러오지 못했습니다.」 — %s", async (_, reply) => {
    pointsReply = reply as () => Reply;
    render(<RainSlider map={null} base={YC} />);
    press();
    const d = await screen.findByRole("alertdialog");
    expect(d.textContent).toContain("지금 정보를 불러오지 못했습니다.");
    expect(d.textContent).toContain("잠시 뒤 다시 눌러 주세요.");
  });
  it("기준지역 3단계를 그대로 보낸다 — 읍·면·동", async () => {
    const emd: BaseRegion = { ...YC, emd: { code: "47230320", name: "신녕면" } };
    render(<RainSlider map={null} base={emd} />);
    press();
    await screen.findByRole("slider");
    expect(calls.find((c) => c.url === "/api/rain/points")!.body).toEqual({ base: { code: "47230320", name: "경상북도 영천시 신녕면", level: "EMD" } });
  });
  it("요약 보기 중에는 단추를 막는다 · 열린 채 요약 보기를 켜면 막대를 닫는다", async () => {
    const shown = vi.fn();
    const v = render(<RainSlider map={null} base={YC} disabled onShownChange={shown} />);
    const b = screen.getByRole("button", { name: "비가 이만큼 오면" }) as HTMLButtonElement;
    expect(b.disabled).toBe(true);
    expect(b.title).toBe("요약 보기를 끄면 쓸 수 있습니다.");
    v.rerender(<RainSlider map={null} base={YC} onShownChange={shown} />);
    press();
    await screen.findByRole("slider");
    expect(shown).toHaveBeenLastCalledWith(true, false);
    v.rerender(<RainSlider map={null} base={YC} disabled onShownChange={shown} />);
    expect(screen.queryByRole("slider")).toBeNull();
    expect(shown).toHaveBeenLastCalledWith(false, false);
  });
  it("열린 단추를 다시 누르면 닫힌다 — 사람이 닫음(byUser)", async () => {
    const shown = vi.fn();
    await openYc({ onShownChange: shown });
    expect(screen.getByRole("button", { name: /^비가 이만큼 오면/ }).getAttribute("aria-pressed")).toBe("true");
    press();
    expect(screen.queryByRole("slider")).toBeNull();
    expect(shown).toHaveBeenLastCalledWith(false, true);
  });
  it("열린 채 새 답이 오거나 다른 답을 고르면 닫는다 — 보여 줄 답이 없는 것('')은 닫지 않는다", async () => {
    const shown = vi.fn();
    const v = await openYc({ answerKey: "t:j1", onShownChange: shown });
    v.rerender(<RainSlider map={null} base={YC} answerKey="" onShownChange={shown} />);
    expect(screen.queryByRole("slider")).not.toBeNull();
    v.rerender(<RainSlider map={null} base={YC} answerKey="t:j2" onShownChange={shown} />);
    expect(screen.queryByRole("slider")).toBeNull();
    expect(shown).toHaveBeenLastCalledWith(false, false);
  });
  it("열린 채 [지도에서 보기](focusAt)를 누르면 닫는다", async () => {
    const v = await openYc({ focusAt: 3 });
    v.rerender(<RainSlider map={null} base={YC} focusAt={4} />);
    expect(screen.queryByRole("slider")).toBeNull();
  });
});

describe("RainSlider — 막대", () => {
  it("3시간 탭·특보 눈금, 올리면 켜진 곳·119 신고 · 24시간 탭도 열림 · 화면 글은 한국어만", async () => {
    const { container } = await openYc();
    const sum = () => container.querySelector(".rain-sum")!.textContent!;
    expect(screen.getByRole("button", { name: "3시간" }).getAttribute("aria-pressed")).toBe("true");
    const d24 = screen.getByRole("button", { name: /^24시간/ }) as HTMLButtonElement;
    expect(d24.disabled).toBe(false);
    expect(d24.textContent).not.toContain("준비 중");
    expect(container.textContent).toContain("호우주의보 60mm");
    expect(container.textContent).toContain("호우경보 90mm");
    expect(sum()).toContain("켜진 곳 0곳");
    expect(screen.getByRole("group", { name: "범례" }).textContent).toContain("강우 자료 없음 1곳");
    expect(screen.getByRole("button", { name: "1시간" })).toBeTruthy();
    const slider = screen.getByRole("slider", { name: "3시간 누적 강우량(mm)" });
    fireEvent.change(slider, { target: { value: "50" } });
    // 도림동(30)만 — 망정동의 45.1mm 기록·청통면 대평리는 사유재산뿐이라 처음에는 빠진다(망정동은 99mm 기록으로 남음)
    expect(sum()).toContain("켜진 곳 1곳");
    expect(sum()).toContain("119 신고 1건");
    fireEvent.change(slider, { target: { value: "125" } });
    expect(slider.getAttribute("aria-valuetext")).toBe("3시간 누적 120mm 이상");
    expect(sum()).toContain("공공시설 피해 1건");
    expect(sum()).toContain("119 신고 2건");
    expect(sum()).not.toContain("앞쪽 일부만");
    expect(container.querySelector(".rain-foot, .rain-key")).toBeNull();
    // 범례 — 관측소는 지도 표식과 같은 우량계 그림
    expect(container.querySelector(".rain-lg .k-st svg .st-box")).not.toBeNull();
    expect(container.querySelector(".rain-lg")!.textContent).toContain("기상관측소");
    expect(container.textContent).not.toMatch(/[A-Za-z]{3,}/);
  });
  it("기록이 많아 서버가 앞쪽만 받았으면 「기록이 많아 앞쪽 일부만 표시」", async () => {
    pointsReply = () => ({ body: { ...DATA, truncated: true } });
    const { container } = await openYc();
    expect(container.querySelector(".rain-sum")!.textContent).toContain("기록이 많아 앞쪽 일부만 표시");
  });
  it("[사유재산 피해 함께 보기] — 켜면 사유재산 건수가 더해진다", async () => {
    const { container } = await openYc();
    const sum = () => container.querySelector(".rain-sum")!.textContent!;
    fireEvent.change(screen.getByRole("slider"), { target: { value: "50" } });
    fireEvent.click(screen.getByRole("button", { name: "사유재산 피해 함께 보기" }));
    expect(sum()).toContain("켜진 곳 3곳");
    expect(sum()).toContain("사유재산 피해 5건");
    expect(container.querySelector(".rain-lg")!.textContent).toContain("사유재산 피해(리별)");
  });
});

describe("RainSlider — 점 카드(①~⑤) · 과거 피해 상세", () => {
  it("망정동 — ① 지역 ② 관측소 ③ T3Q-38 비 기록 ④ 취약지역 ⑤ 과거 피해, [과거 피해 상세]는 같은 패널 다음 장 · Esc 로 한 장씩 닫는다", async () => {
    const { container } = await openYc();
    fireEvent.change(screen.getByRole("slider"), { target: { value: "100" } });
    fireEvent.click(screen.getByRole("button", { name: /^망정동/ }));
    const panel = screen.getByRole("complementary", { name: "망정동" });
    const pick = () => panel.textContent!;
    expect(container.querySelector(".rain-bar")!.classList.contains("has-panel")).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "망정동" }));
    for (const t of ["지역", "경상북도 영천시 망정동", "위치는 리·동 중심점입니다 — 정확한 피해 지점이 아닙니다.", "모니터링할 관측소", "영천 관측소 · 종관", "그 관측소의 비 기록", "취약지역", "과거 피해·소방 신고"]) {
      expect(pick()).toContain(t);
    }
    // ③ — 보유 자료 안의 최댓값(기상청 공식 극값 아님)
    await waitFor(() => expect(pick()).toContain("최대 1시간 64.5mm(2024.7.10.) · 최대 일강수 250.1mm(2024.7.10.) · 최대 24시간 280.2mm(2024.7.11.)"));
    expect(pick()).toContain("보유 자료(2014.1.1.~2025.12.31.) 안의 최댓값 — 기상청 공식 기후 극값이 아닙니다.");
    const t38 = calls.find((c) => c.url === "/api/t3q/data" && (c.body as { api: string }).api === "T3Q-38")!.body;
    expect(t38).toEqual({ api: "T3Q-38", query: { station_ids: "281" } });
    // ④ — 이 읍·면·동 위험·취약지역 지정(T3Q-05)
    expect(screen.queryByRole("button", { name: "홍수위험지도 보기" })).toBeNull(); // 막대 머리로 옮김
    await waitFor(() => expect(pick()).toContain("급경사지 1"));
    expect(pick()).toContain("위험·취약지역 지정(이 읍·면·동)");
    const t05 = calls.find((c) => c.url === "/api/t3q/data" && (c.body as { api: string }).api === "T3Q-05")!.body as { body: { region: unknown } };
    expect(t05.body.region).toEqual({ admin_code: "4723010200", level: "EMD" });
    // ⑤
    expect(pick()).toContain("2024.7.8.~7.19.");
    expect(pick()).toContain("이 비에서 켜짐");
    expect(pick()).toContain("가까운 관측소 영천");
    expect(pick()).toContain("재난 기간 합계 281mm");
    expect(pick()).toContain("119 신고 1건");
    expect(pick()).toContain("공공시설 피해 1건 — 망정우로지 구거");
    expect(pick()).not.toContain("준비 중"); // 최대 24시간 — T3Q v1.1
    // [과거 피해 상세] — 첫 기록(2024.7)
    fireEvent.click(screen.getAllByRole("button", { name: "과거 피해 상세" })[0]);
    expect(screen.getByRole("heading", { name: "과거 피해 상세" })).toBeTruthy();
    expect(pick()).toContain("망정동 · 2024년 7.8.~19. 호우");
    for (const t of ["공공시설 피해·복구", "망정우로지 구거", "소규모시설 · 유실", "피해 위치", "경상북도 영천시 망정동", "구거 축조블록 유실", "2024.7.11.", "44,569,000원", "복구액", "0원", "근거 ID", "FD-2024-1001-56-47230-7"]) {
      expect(pick()).toContain(t);
    }
    // 119 — 신고 시각 · 구조 유형
    expect(pick()).toContain("2024.7.11. 07:33:51 · 자연재해");
    expect(pick()).toContain("그때 내린 비");
    expect(pick()).toContain("영천 관측소");
    expect(pick()).toContain("42.7mm");
    // Esc — 다음 장에서 카드로, 카드에서 패널 닫기
    fireEvent.keyDown(panel, { key: "Escape" });
    expect(pick()).toContain("모니터링할 관측소");
    fireEvent.keyDown(panel, { key: "Escape" });
    expect(container.querySelector(".rain-panel")).toBeNull();
    // 막대는 열린 채
    expect(screen.getByRole("slider")).toBeTruthy();
  });
  it("강우 자료 없는 곳도 고를 수 있다(까닭 표시) · × 로 닫는다", async () => {
    const { container } = await openYc();
    fireEvent.click(screen.getByRole("button", { name: /^신녕면 치산리/ }));
    const p = screen.getByRole("complementary", { name: "신녕면 치산리" }).textContent!;
    expect(p).toContain("가까운 신녕 관측소의 그 기간(2024년 7.8.~19.) 강우 자료 없음");
    expect(p).toContain("관측소 신녕 — 그 기간 강우 자료 없음");
    expect(p).toContain("신녕 관측소 · 방재");
    fireEvent.click(screen.getByRole("button", { name: "고른 곳 닫기" }));
    expect(container.querySelector(".rain-panel")).toBeNull();
    await act(async () => {});
  });
  it("지도를 재는 중이면 Esc 는 재기의 것 — 패널을 닫지 않는다", async () => {
    const { container } = await openYc();
    fireEvent.change(screen.getByRole("slider"), { target: { value: "100" } });
    fireEvent.click(screen.getByRole("button", { name: /^망정동/ }));
    const measuring = document.createElement("div");
    measuring.className = "sa-map-canvas is-measuring";
    document.body.append(measuring);
    fireEvent.keyDown(screen.getByRole("complementary", { name: "망정동" }), { key: "Escape" });
    expect(container.querySelector(".rain-panel")).not.toBeNull();
    measuring.remove();
    await act(async () => {});
  });
});

/** 판정된 공공시설 피해 — 개발서버 시험의 괴산군 실조회 모양 */
const LS = "산사태위험지도 1·2급 위험구역(2025)";
const judged: RainPointsResult = {
  ...DATA,
  points: [{
    ...DATA.points[1],
    recs: [rec({
      ...ev2507, v1: 20, v3: 30, v12: 50, fire: [{ id: "FR-2" }],
      pub: [
        { id: "FD-1", name: "사담교", precision: "jibun", lon: 128.94, lat: 36.02, zone: { status: "JUDGED", layers: [{ layer: "LANDSLIDE_RISK_MAP", label: LS, inside: true, grade: 2 }, { layer: "RIVER_FLOOD_MAP", label: "하천범람지도(100년 빈도)", inside: true }] } },
        { id: "FD-2", name: "도림로", precision: "dong_center", lon: 128.93, lat: 36.01, zone: { status: "UNDETERMINED", reason: "정확한 좌표를 찾지 못함", layers: [] } },
      ],
    })],
  }],
};

describe("RainSlider — 위험지도 판정 · 홍수위험지도 켜기·끄기", () => {
  it("1시간 탭에서 켜지고, 산사태 1·2급·판정 불가를 합계·목록·카드·상세에 T3Q 판정 그대로 보인다", async () => {
    pointsReply = () => ({ body: judged });
    const { container } = await openYc();
    fireEvent.click(screen.getByRole("button", { name: "1시간" }));
    expect(container.querySelector(".rain-lg")!.textContent).toContain("1시간은 특보 기준 없음");
    fireEvent.change(screen.getByRole("slider", { name: "1시간 누적 강우량(mm)" }), { target: { value: "19" } });
    expect(container.querySelector(".rain-sum")!.textContent).toContain("산사태 1·2급 0건");
    fireEvent.change(screen.getByRole("slider"), { target: { value: "20" } });
    expect(container.querySelector(".rain-sum")!.textContent).toContain("산사태 1·2급 1건위험지도 판정 불가 1건");
    expect(container.querySelector(".rain-li-ts")!.textContent).toBe("119 11·2급 1");
    fireEvent.click(screen.getByRole("button", { name: /^도림동/ }));
    expect(container.querySelector(".rain-rec .rain-zb")!.textContent).toBe(`위험지도${LS} 안 1건하천범람지도(100년 빈도) 안 1건판정 불가 1건`);
    fireEvent.click(screen.getByRole("button", { name: "과거 피해 상세" }));
    const pubs = [...container.querySelectorAll(".rain-pub")];
    expect(pubs[0].textContent).toContain("산사태위험지도 2등급 · 1·2급 위험구역 안");
    expect(pubs[0].textContent).toContain("위치 기준지번 좌표");
    expect(pubs[1].textContent).toContain("위험지도 판정 불가");
    expect(pubs[1].textContent).toContain("위치 기준리·동 중심점");
    // 제 좌표로 판정된 시설만 자리 보기 — 누르면 그 시설을 짚는다
    const go = screen.getAllByRole("button", { name: "지도에서 이 시설 자리 보기" });
    expect(go).toHaveLength(1);
    fireEvent.click(go[0]);
    expect(pubs[0].classList.contains("is-pick")).toBe(true);
    await act(async () => {});
  });

  it("실제 지도 — 이름표 두 칸 · 시설 자리 표식 · [하천범람지도]는 그 구분만 받아 그리고, 기준지역을 바꾸면 끈다", async () => {
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    pointsReply = () => ({ body: judged });
    const base = globalThis.fetch;
    const geo: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      const b = init?.body ? JSON.parse(String(init.body)) : null;
      const reply = (x: unknown) => new Response(JSON.stringify(x), { status: 200, headers: { "content-type": "application/json" } });
      if (b?.api === "T3Q-36") {
        const items = ["RIVER_FLOOD_LOCAL", "RIVER_FLOOD_NATIONAL", "URBAN_FLOOD"].map((t) => ({ flood_map_id: t, map_type: t, depth_grade: { code: "D1", label: "0.5m 이하" } }));
        return reply({ api: b.api, http: 200, ms: 1, envelope: { status: "SUCCESS", result: { items } } });
      }
      if (url === "/api/t3q/geometry") {
        geo.push(b.items[0].value);
        return reply({ envelope: { result: { features: [{ geometry: { type: "Polygon", coordinates: [[[128.9, 36], [128.91, 36], [128.91, 36.01], [128.9, 36]]] } }] } } });
      }
      return base(url, init);
    }));
    const map = new OlMap({ view: new View({ center: [0, 0], zoom: 10 }) });
    map.setSize([1000, 700]);
    const v = await openYc({ map });
    const els = () => map.getOverlays().getArray().map((o) => o.getElement()!);
    fireEvent.change(screen.getByRole("slider"), { target: { value: "40" } });
    const tag = els().map((e) => e.querySelector(".rp-tag")).find(Boolean)!;
    expect([...tag.children].map((c) => c.textContent)).toEqual(["119 신고 1건", "산사태 1·2급 1건"]);
    // 시설 자리 — 상세를 연 동안만
    expect(els().some((e) => e.classList.contains("rp-own"))).toBe(false);
    fireEvent.click(v.container.querySelector(".rain-li")!);
    fireEvent.click(screen.getByRole("button", { name: "과거 피해 상세" }));
    const own = els().filter((e) => e.classList.contains("rp-own"));
    expect(own.map((e) => e.textContent)).toEqual(["산사태 2등급 · 하천범람지도(100년 빈도)"]);
    expect(own[0].classList.contains("is-ls")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "고른 곳 닫기" }));
    expect(els().some((e) => e.classList.contains("rp-own"))).toBe(false);
    // 홍수위험지도
    const before = map.getLayers().getLength();
    const river = () => screen.getByRole("button", { name: "하천범람지도" });
    fireEvent.click(river());
    await waitFor(() => expect(v.container.querySelector(".rain-lg-fm")!.textContent).toContain("2건 중 2건 표시"));
    expect(geo.sort()).toEqual(["RIVER_FLOOD_LOCAL", "RIVER_FLOOD_NATIONAL"]);
    expect(map.getLayers().getLength()).toBe(before + 1);
    expect(river().getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "도시침수지도" }).getAttribute("aria-pressed")).toBe("false");
    v.rerender(<RainSlider map={map} base={{ sido: { code: "47", name: "경상북도" }, sigungu: { code: "47111", name: "포항시 남구" } }} />);
    await waitFor(() => expect(v.container.querySelector(".rain-lg-fm")).toBeNull());
    expect(map.getLayers().getLength()).toBe(before);
    await act(async () => {});
  });
});
