// @vitest-environment jsdom
// 「비가 이만큼 오면」 강우 막대(김인건 서기관 제안 2026-11-25, 11-30 재기획, 12-01 기획 보강 — components/map/RainSlider, lib/rainMatch, /api/rain/points)
// 단추는 늘 있고, 누르면 기준지역으로 우리 서버에 묻는다 — 지점 있음 = 막대, 자료 없음·오류·전국 = 안내 창.
// 누적 보기(막대 값 이하 모두) / 강우량별 보기(막대 바로 아래 구간만), 점 카드 = 룰셋 단계 ①~⑤, [과거 피해 상세] · [재난사건 상세].
// npx vitest run harness/map/rainSlider
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WINS, isUnsure, litAt, litRecs, reportsOf, weakest, winMax } from "@/lib/rainMatch";
import { rainPointsFor } from "@/lib/server/rainSample";
import type { BaseRegion } from "@/lib/baseRegion";
import RainSlider from "@/components/map/RainSlider";

const YC: BaseRegion = { sido: { code: "47", name: "경상북도" }, sigungu: { code: "47230", name: "영천시" } };
const BUSAN: BaseRegion = { sido: { code: "26", name: "부산광역시" } };
const all = rainPointsFor({ code: "47230", name: "경상북도 영천시", level: "SIGUNGU" });

describe("rainMatch — 영천 샘플", () => {
  const s = all;
  const byName = (n: string) => s.points.find((p) => p.name === n)!;
  it("기준지역으로 고른다 — 경상북도·영천시 46곳, 신녕면 6곳, 그 밖은 자료 없음", () => {
    expect(s.status).toBe("SUCCESS");
    expect(s.points).toHaveLength(46);
    expect(rainPointsFor({ code: "47", name: "경상북도", level: "SIDO" }).points).toHaveLength(46);
    expect(rainPointsFor({ code: "47230320", name: "경상북도 영천시 신녕면", level: "EMD" }).points).toHaveLength(6);
    expect(rainPointsFor({ code: "26", name: "부산광역시", level: "SIDO" }).status).toBe("NO_RESULT");
    expect(rainPointsFor({ code: "47230109", name: "경상북도 영천시 성내동", level: "EMD" }).status).toBe("NO_RESULT");
    expect(s.points.filter((p) => p.nodata)).toHaveLength(4);
    expect(s.stations.map((x) => x.name)).toEqual(["영천", "신녕", "화북"]);
    expect(s.points.reduce((a, p) => a + reportsOf(p), 0)).toBe(6);
    expect(s.points.filter(isUnsure)).toHaveLength(14);
    // 119 신고가 있는 기록은 그 신고를 찾을 사건 ID 가 있다
    expect(s.points.flatMap((p) => p.recs).filter((r) => r.n119 > 0).every((r) => r.eid)).toBe(true);
  });
  it("한 곳에 기록이 여럿이면 가장 약한 비 — 망정동은 2024.6.29.~7.2. 호우(3시간 21.2mm)", () => {
    const p = byName("망정동");
    expect(p.recs).toHaveLength(2);
    expect(weakest(p, "v3")).toBe(21.2);
    expect(weakest(p, "v12")).toBe(35.8);
    expect(weakest(p, "vt")).toBe(82.9);
  });
  it("누적 보기 — 막대 값 이하만 켜진다 · 자료 없는 곳은 켜짐에서 빠지고 따로", () => {
    expect(litAt(s.points, "3h", 0).on).toEqual([]);
    const at62 = litAt(s.points, "3h", 62);
    expect(at62.on).toHaveLength(27);
    expect(at62.reports).toBe(5);
    expect(at62.noData).toHaveLength(4);
    expect(at62.on.every((p) => weakest(p, "v3")! <= 62)).toBe(true);
    const v = at62.on.map((p) => weakest(p, "v3")!);
    expect(v).toEqual([...v].sort((a, b) => a - b));
    for (const id of at62.front) expect(weakest(s.points.find((p) => p.id === id)!, "v3")!).toBeGreaterThan(50);
    expect(litAt(s.points, "3h", 100).on).toHaveLength(42);
  });
  it("강우량별 보기 — 막대 바로 아래 12mm 구간(3시간)의 기록만, 사건마다 따로", () => {
    const at62 = litAt(s.points, "3h", 62, "band");
    expect(at62.on.map((p) => p.name).sort()).toEqual(["신녕면 부산리", "신녕면 연정리", "청통면 치일리"].sort());
    expect(at62.front.size).toBe(3);
    const at100 = litAt(s.points, "3h", 100, "band");
    expect(at100.on).toHaveLength(21);
    // 망정동은 99mm 기록만 켜지고(119 없음) 21.2mm 기록은 안 켜진다
    expect(litRecs(byName("망정동"), "3h", 100, "band").map((r) => r.v3)).toEqual([99]);
    expect(at100.reports).toBe(0);
    // 끝 칸 — 120mm 넘는 비는 없다
    expect(litAt(s.points, "3h", winMax(WINS["3h"]), "band").on).toHaveLength(0);
  });
  it("지도 119 태그 — 막대로 켜진 곳만, 건수 합은 아래 「그때 119 신고」와 같다(강우 자료 없는 곳은 늘 없음)", () => {
    // 신녕면 완전리 = 강우 자료 없는 119 신고 1건 — 점은 늘 보이지만 태그는 뜨지 않는다
    const nd = byName("신녕면 완전리");
    expect(nd.nodata).toBeTruthy();
    expect(reportsOf(nd)).toBe(1);
    expect(litAt(s.points, "3h", 0).tags.size).toBe(0);
    expect(litAt(s.points, "3h", 9, "band").tags.size).toBe(0);
    for (const k of ["3h", "12h", "tot"] as const) {
      for (const mode of ["cum", "band"] as const) {
        for (let mm = 0; mm <= winMax(WINS[k]); mm += 0.5) {
          const a = litAt(s.points, k, mm, mode);
          expect([...a.tags.values()].reduce((x, y) => x + y, 0)).toBe(a.reports);
          expect(a.tags.has(nd.id)).toBe(false);
          for (const id of a.tags.keys()) expect(a.on.some((p) => p.id === id)).toBe(true);
        }
      }
    }
    // 강우량별 100mm — 망정동은 99mm 기록으로 켜지지만 그 비엔 신고가 없어 태그 없음
    const at100 = litAt(s.points, "3h", 100, "band");
    expect(at100.on.some((p) => p.name === "망정동")).toBe(true);
    expect(at100.tags.size).toBe(0);
    // 강우량별 24mm — 2024.6.29.~7.2. 호우(21.2mm) 신고 3곳
    expect(litAt(s.points, "3h", 24, "band").tags.size).toBe(3);
  });
  it("끝 「그 이상」 칸 — 누적은 자료 있는 곳 모두", () => {
    for (const k of ["3h", "12h", "tot"] as const) {
      const a = litAt(s.points, k, winMax(WINS[k]));
      expect(a.over).toBe(true);
      expect(a.on).toHaveLength(42);
      expect(a.front.size).toBe(0);
    }
  });
  it("특보 기준 눈금 — 3시간 60·90, 12시간 110·180, 누적은 없음", () => {
    expect(WINS["3h"].marks.map((m) => m.mm)).toEqual([60, 90]);
    expect(WINS["12h"].marks.map((m) => m.mm)).toEqual([110, 180]);
    expect(WINS.tot.marks).toEqual([]);
  });
});

/* ── 화면 — 우리 서버 대신 가짜 fetch ── */
type Reply = { status?: number; body: unknown };
let calls: { url: string; body: unknown }[] = [];
let pointsReply: (base: { code: string; name: string; level: "SIDO" | "SIGUNGU" | "EMD" }) => Reply = (b) => ({ body: rainPointsFor(b) });
const fire = {
  status: "SUCCESS", event: "T10107-20240701-0001", total: 1102,
  items: [{ report_record_id: "FR-1", reported_at: "2024-07-02T07:33:51", report_area: "경상북도 영천시 망정동", rescue_types: ["구조", "자연재해"], scale: { label: "1차출동" } }],
};
beforeEach(() => {
  calls = [];
  pointsReply = (b) => ({ body: rainPointsFor(b) });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ url, body });
    let r: Reply = { status: 404, body: { error: "없음" } };
    if (url === "/api/rain/points") r = pointsReply(body.base);
    else if (url.startsWith("/api/rain/fire")) r = { body: fire };
    else if (url === "/api/t3q/data") r = { body: { api: body.api, http: 200, ms: 1, envelope: { status: "SUCCESS", result: { total_count: 1, items: [{ category: "급경사지" }] } } } };
    else if (url.startsWith("/api/map/")) r = { body: { items: [] } };
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const press = () => fireEvent.click(screen.getByRole("button", { name: "비가 이만큼 오면" }));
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
    expect(await screen.findByRole("alertdialog")).toHaveProperty("textContent", expect.stringContaining("기준지역을 고르면 볼 수 있습니다."));
    expect(calls.filter((c) => c.url === "/api/rain/points")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "확인" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
  it("자료가 없는 지역 — 「이 지역은 정보가 없습니다.」와 지역 이름", async () => {
    render(<RainSlider map={null} base={BUSAN} />);
    press();
    const d = await screen.findByRole("alertdialog");
    expect(d.textContent).toContain("이 지역은 정보가 없습니다.");
    expect(d.textContent).toContain("부산광역시");
    expect(calls.find((c) => c.url === "/api/rain/points")!.body).toEqual({ base: { code: "26", name: "부산광역시", level: "SIDO" } });
    expect(screen.queryByRole("slider")).toBeNull();
  });
  it("받지 못하면 「지금 정보를 불러오지 못했습니다.」", async () => {
    pointsReply = () => ({ status: 502, body: { error: "오류" } });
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
    expect(screen.getByText("켜진 곳", { selector: ".rain-side-h" }).textContent).toContain("0곳");
  });
  it("요약 보기 중에 누르면 지도 보기로 돌리고 묻는다 · 요약 보기를 켜면 막대를 닫는다", async () => {
    const off = vi.fn();
    const v = render(<RainSlider map={null} base={YC} summaryOn onSummaryOff={off} />);
    press();
    expect(off).toHaveBeenCalledTimes(1);
    await screen.findByRole("slider");
    v.rerender(<RainSlider map={null} base={YC} summaryOn={false} onSummaryOff={off} />);
    expect(screen.queryByRole("slider")).not.toBeNull();
    v.rerender(<RainSlider map={null} base={YC} summaryOn onSummaryOff={off} />);
    expect(screen.queryByRole("slider")).toBeNull();
    expect(screen.getByRole("button", { name: "비가 이만큼 오면" })).toBeTruthy();
  });
  it("열린 단추를 다시 누르면 닫힌다", async () => {
    await openYc();
    expect(screen.getByRole("button", { name: "비가 이만큼 오면" }).getAttribute("aria-pressed")).toBe("true");
    press();
    expect(screen.queryByRole("slider")).toBeNull();
  });
});

describe("RainSlider — 막대", () => {
  it("영천 — 3시간 탭·특보 눈금, 올리면 켜진 곳·119 신고", async () => {
    const { container } = await openYc();
    const sum = () => container.querySelector(".rain-sum")!.textContent!;
    expect(container.textContent).toContain("샘플");
    expect(screen.getByRole("button", { name: "3시간" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "누적 보기" }).getAttribute("aria-pressed")).toBe("true");
    expect(container.textContent).toContain("호우주의보 60mm");
    expect(container.textContent).toContain("호우경보 90mm");
    expect(sum()).toContain("켜진 곳 0곳");
    expect(sum()).toContain("강우 자료 없는 곳 4곳");
    const slider = screen.getByRole("slider", { name: "3시간 누적 강우량(mm)" });
    fireEvent.change(slider, { target: { value: "62" } });
    expect(sum()).toContain("켜진 곳 27곳");
    expect(sum()).toContain("그때 119 신고 5건");
    fireEvent.change(slider, { target: { value: "125" } });
    expect(slider.getAttribute("aria-valuetext")).toBe("3시간 누적 120mm 이상");
    expect(sum()).toContain("켜진 곳 42곳");
    expect(screen.getByRole("button", { name: "▶ 재생" })).toBeTruthy();
    expect(container.textContent).not.toMatch(/[A-Za-z]{3,}/); // 화면 글은 한국어만
  });
  it("강우량별 보기 — 막대 바로 아래 구간만 · 구간 글", async () => {
    const { container } = await openYc();
    fireEvent.click(screen.getByRole("button", { name: "강우량별 보기" }));
    const slider = screen.getByRole("slider");
    fireEvent.change(slider, { target: { value: "62" } });
    expect(container.querySelector(".rain-sum")!.textContent).toContain("이 구간에서 켜진 곳 3곳");
    expect(container.querySelector(".rain-band-l")!.textContent).toBe("50~62mm 구간");
    fireEvent.change(slider, { target: { value: "100" } });
    expect(container.querySelector(".rain-sum")!.textContent).toContain("이 구간에서 켜진 곳 21곳");
    expect(container.querySelector(".rain-foot")!.textContent).toContain("12mm 구간");
  });
  it("12시간 탭 — 눈금이 바뀌고 막대는 0 부터", async () => {
    const { container } = await openYc();
    fireEvent.click(screen.getByRole("button", { name: "12시간" }));
    expect(container.textContent).toContain("호우주의보 110mm");
    expect(container.textContent).toContain("호우경보 180mm");
    expect(container.querySelector(".rain-sum")!.textContent).toContain("켜진 곳 0곳");
    fireEvent.click(screen.getByRole("button", { name: "호우 기간 누적" }));
    expect(container.textContent).toContain("특보 기준 눈금이 없습니다");
  });
});

describe("RainSlider — 고른 곳 패널(룰셋 단계 ①~⑤)", () => {
  it("망정동 — 오른쪽 패널에 단계 ①~⑤, ④는 정보만(홍수위험지도 보기 · 위험·취약지역 지정), 119 신고의 사건, [과거 피해 상세]는 같은 패널 다음 장", async () => {
    const { container } = await openYc();
    fireEvent.change(screen.getByRole("slider"), { target: { value: "62" } });
    expect(container.querySelector(".rain-panel")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^망정동/ }));
    const panel = screen.getByRole("complementary", { name: "망정동" });
    const pick = () => panel.textContent!;
    expect(container.querySelector(".rain-bar")!.classList.contains("has-panel")).toBe(true);
    // 막대 옆 목록은 그대로 — 고른 줄 표시
    expect(screen.getByRole("button", { name: /^망정동/ }).getAttribute("aria-current")).toBe("true");
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "망정동" }));
    for (const t of ["지역", "경상북도 영천시 망정동", "모니터링할 관측소", "영천 관측소 · 종관", "기후 극값", "취약지역", "위험·취약지역 지정", "과거 피해·소방 신고"]) expect(pick()).toContain(t);
    // ④ — 우리가 판단하지 않는 겹침·거리·산사태 인접은 없다
    for (const t of ["겹침", "거리", "산사태 위험 인접", "분석 중"]) expect(pick()).not.toContain(t);
    expect(screen.getByRole("button", { name: "홍수위험지도 보기" })).toBeTruthy();
    expect(pick()).toContain("2024.6.29.~7.2. 호우");
    expect(pick()).toContain("이 비에서 켜짐");
    expect(pick()).toContain("21.2mm");
    expect(pick()).toContain("준비 중");
    await waitFor(() => expect(pick()).toContain("급경사지 1"));
    const t05 = calls.find((c) => c.url === "/api/t3q/data")!.body as { api: string; body: { region: unknown } };
    expect(t05.api).toBe("T3Q-05");
    expect(t05.body.region).toEqual({ admin_code: "4723010200", level: "EMD" });
    // 119 신고 → 그 신고의 사건(글로만 — [재난사건 상세]는 뺐다)
    await waitFor(() => expect(pick()).toContain("사건 T10107-20240701-0001"));
    expect(calls.some((c) => c.url === "/api/rain/fire?event=T10107-20240701-0001&sgg=47230")).toBe(true);
    expect(screen.queryByRole("button", { name: "재난사건 상세" })).toBeNull();
    // [과거 피해 상세] — 119 기록이 있는 2024.6.29.~7.2. 줄(두 번째)
    fireEvent.click(screen.getAllByRole("button", { name: "과거 피해 상세" })[1]);
    expect(screen.getByRole("heading", { name: "과거 피해 상세" })).toBeTruthy();
    expect(pick()).toContain("망정동 · 2024.6.29.~7.2. 호우");
    expect(pick()).toContain("복구 이력");
    expect(pick()).toContain("2024.7.2. 07:33:51");
    expect(pick()).toContain("구조·자연재해");
    expect(pick()).toContain("영천 관측소");
    // Esc — 다음 장에서 카드로, 카드에서 닫기
    fireEvent.keyDown(panel, { key: "Escape" });
    expect(pick()).toContain("모니터링할 관측소");
    fireEvent.click(screen.getAllByRole("button", { name: "과거 피해 상세" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "망정동 카드로" }));
    expect(pick()).toContain("모니터링할 관측소");
    fireEvent.keyDown(panel, { key: "Escape" });
    expect(container.querySelector(".rain-panel")).toBeNull();
    expect(container.querySelector(".rain-bar")!.classList.contains("has-panel")).toBe(false);
    // 막대는 열린 채
    expect(screen.getByRole("slider")).toBeTruthy();
  });
  it("신녕 값은 확인 필요 · 자료 없는 곳도 고를 수 있다 · × 로 닫는다", async () => {
    const { container } = await openYc();
    fireEvent.change(screen.getByRole("slider"), { target: { value: "62" } });
    fireEvent.click(screen.getByRole("button", { name: /^신녕면 연정리/ }));
    expect(container.querySelector(".rain-panel")!.textContent).toContain("신녕 관측소 값은 두 질의 답이 달라 확인 필요");
    fireEvent.click(screen.getByRole("button", { name: /^신녕면 완전리/ }));
    expect(screen.getByRole("complementary", { name: "신녕면 완전리" }).textContent).toContain("강우 자료 없음");
    fireEvent.click(screen.getByRole("button", { name: "고른 곳 닫기" }));
    expect(container.querySelector(".rain-panel")).toBeNull();
    await act(async () => {});
  });
});
