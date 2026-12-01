// @vitest-environment jsdom
// 「비가 이만큼 오면」 강우 막대(김인건 서기관 제안 2026-11-25, 11-30 재기획 — components/map/RainSlider, lib/rainMatch)
// 영천시만 단추가 보이고, 막대를 올리면 그 비 이하에서 피해·119 신고가 났던 곳이 켜진다.
// 3시간·12시간·호우 기간 누적 탭, 끝 「그 이상」 칸, 강우 자료 없는 곳은 늘 표시, 한 곳에 여러 번이면 가장 약한 비.
// npx vitest run harness/map/rainSlider
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { WINS, isUnsure, litAt, rainSampleFor, reportsOf, weakest, winMax } from "@/lib/rainMatch";
import RainSlider from "@/components/map/RainSlider";

afterEach(() => cleanup());

describe("rainMatch — 영천 샘플", () => {
  const s = rainSampleFor("yeongcheon")!;
  const byName = (n: string) => s.points.find((p) => p.name === n)!;
  it("영천만 샘플이 있다 — 46곳(자료 없음 4곳), 관측소 3곳", () => {
    expect(rainSampleFor("busan")).toBeNull();
    expect(s.points).toHaveLength(46);
    expect(s.points.filter((p) => p.nodata)).toHaveLength(4);
    expect(s.stations.map((x) => x.name)).toEqual(["영천", "신녕", "화북"]);
    expect(s.points.reduce((a, p) => a + reportsOf(p), 0)).toBe(6);
    expect(s.points.filter(isUnsure)).toHaveLength(14);
  });
  it("한 곳에 기록이 여럿이면 가장 약한 비 — 망정동은 2024.6.29.~7.2. 호우(3시간 21.2mm)", () => {
    const p = byName("망정동");
    expect(p.recs).toHaveLength(2);
    expect(weakest(p, "v3")).toBe(21.2);
    expect(weakest(p, "v12")).toBe(35.8);
    expect(weakest(p, "vt")).toBe(82.9);
  });
  it("막대 값 이하만 켜진다 · 자료 없는 곳은 켜짐에서 빠지고 따로", () => {
    expect(litAt(s.points, "3h", 0).on).toEqual([]);
    const at62 = litAt(s.points, "3h", 62);
    expect(at62.on).toHaveLength(27);
    expect(at62.reports).toBe(5);
    expect(at62.noData).toHaveLength(4);
    expect(at62.on.every((p) => weakest(p, "v3")! <= 62)).toBe(true);
    const v = at62.on.map((p) => weakest(p, "v3")!);
    expect(v).toEqual([...v].sort((a, b) => a - b));
    // 막 켜진 곳(62 - 12 초과)
    for (const id of at62.front) expect(weakest(s.points.find((p) => p.id === id)!, "v3")!).toBeGreaterThan(50);
  });
  it("끝 「그 이상」 칸 — 끝 값을 넘으면 자료 있는 곳 모두", () => {
    for (const k of ["3h", "12h", "tot"] as const) {
      const all = litAt(s.points, k, winMax(WINS[k]));
      expect(all.over).toBe(true);
      expect(all.on).toHaveLength(42);
      expect(all.front.size).toBe(0);
    }
    expect(winMax(WINS["3h"])).toBeGreaterThan(WINS["3h"].cap);
  });
  it("특보 기준 눈금 — 3시간 60·90, 12시간 110·180, 누적은 없음", () => {
    expect(WINS["3h"].marks.map((m) => m.mm)).toEqual([60, 90]);
    expect(WINS["12h"].marks.map((m) => m.mm)).toEqual([110, 180]);
    expect(WINS.tot.marks).toEqual([]);
  });
});

describe("RainSlider — 지도 위 막대", () => {
  it("영천이 아니면 아무것도 없다", () => {
    const { container } = render(<RainSlider map={null} region="busan" />);
    expect(container.textContent).toBe("");
  });
  it("영천 — 열면 3시간 탭·특보 눈금, 올리면 켜진 곳·119 신고", () => {
    const { container } = render(<RainSlider map={null} region="yeongcheon" />);
    fireEvent.click(screen.getByRole("button", { name: "비가 이만큼 오면" }));
    const sum = () => container.querySelector(".rain-sum")!.textContent!;
    expect(container.textContent).toContain("샘플");
    expect(screen.getByRole("button", { name: "3시간" }).getAttribute("aria-pressed")).toBe("true");
    expect(container.textContent).toContain("호우주의보 60mm");
    expect(container.textContent).toContain("호우경보 90mm");
    expect(container.textContent).toContain("그 이상");
    expect(sum()).toContain("켜진 곳 0곳");
    expect(sum()).toContain("강우 자료 없는 곳 4곳");
    const slider = screen.getByRole("slider", { name: "3시간 누적 강우량(mm)" });
    fireEvent.change(slider, { target: { value: "62" } });
    expect(sum()).toContain("켜진 곳 27곳");
    expect(sum()).toContain("그때 119 신고 5건");
    // 끝 칸 — 「120mm 이상」
    fireEvent.change(slider, { target: { value: "125" } });
    expect(slider.getAttribute("aria-valuetext")).toBe("3시간 누적 120mm 이상");
    expect(sum()).toContain("켜진 곳 42곳");
    expect(container.textContent).not.toMatch(/[A-Za-z]{3,}/); // 화면 글은 한국어만
  });
  it("12시간 탭 — 눈금이 바뀌고 막대는 0 부터", () => {
    const { container } = render(<RainSlider map={null} region="yeongcheon" />);
    fireEvent.click(screen.getByRole("button", { name: "비가 이만큼 오면" }));
    fireEvent.click(screen.getByRole("button", { name: "12시간" }));
    expect(container.textContent).toContain("호우주의보 110mm");
    expect(container.textContent).toContain("호우경보 180mm");
    expect(container.querySelector(".rain-sum")!.textContent).toContain("켜진 곳 0곳");
    fireEvent.click(screen.getByRole("button", { name: "호우 기간 누적" }));
    expect(container.textContent).toContain("특보 기준 눈금이 없습니다");
  });
  it("목록에서 고르면 그 곳 기록 — 켜진 호우에 「이 비에서 켜짐」, 신녕 값은 확인 필요", () => {
    const { container } = render(<RainSlider map={null} region="yeongcheon" />);
    fireEvent.click(screen.getByRole("button", { name: "비가 이만큼 오면" }));
    fireEvent.change(screen.getByRole("slider"), { target: { value: "62" } });
    fireEvent.click(screen.getByRole("button", { name: /^망정동/ }));
    const pick = container.querySelector(".rain-pick")!;
    expect(pick.textContent).toContain("2024.6.29.~7.2. 호우");
    expect(pick.textContent).toContain("이 비에서 켜짐");
    expect(pick.textContent).toContain("21.2mm");
    fireEvent.click(screen.getByRole("button", { name: "켜진 곳 목록으로" }));
    fireEvent.click(screen.getByRole("button", { name: /^신녕면 연정리/ }));
    expect(container.querySelector(".rain-pick")!.textContent).toContain("신녕 관측소 값은 두 질의 답이 달라 확인 필요");
    // 자료 없는 곳도 고를 수 있다
    fireEvent.click(screen.getByRole("button", { name: "켜진 곳 목록으로" }));
    fireEvent.click(screen.getByRole("button", { name: /^신녕면 완전리/ }));
    expect(container.querySelector(".rain-pick")!.textContent).toContain("강우 자료 없음");
  });
});
