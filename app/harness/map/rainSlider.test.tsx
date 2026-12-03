// @vitest-environment jsdom
// 「비가 이만큼 오면」 강우 막대(김인건 서기관 제안 2026-11-25, 11-30 재기획, 12-01 기획 보강, 12-02 서기관 결합 방식 — components/map/RainSlider, lib/rainMatch, /api/rain/points)
// 단추는 늘 있고, 누르면 기준지역으로 우리 서버에 묻는다 — 지점 있음 = 막대, 자료 없음·오류·전국 = 안내 창.
// 지점 = 법정동·리 — 공공시설 피해·복구 기록 한 건씩 · 사유재산 피해 리별 건수([사유재산 피해 함께 보기]) · 119 신고.
// 누적 보기(막대 값 이하 모두) / 강우량별 보기(막대 바로 아래 구간만), 점 카드 = 룰셋 단계 ①~⑤, [과거 피해 상세].
// npx vitest run harness/map/rainSlider
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WINS, forWin, kindOf, litAt, litRecs, reportsOf, weakest, winMax, withoutPrv, type RainPoint } from "@/lib/rainMatch";
import { rainPointsFor } from "@/lib/server/rainSample";
import type { BaseRegion } from "@/lib/baseRegion";
import RainSlider from "@/components/map/RainSlider";

const YC: BaseRegion = { sido: { code: "47", name: "경상북도" }, sigungu: { code: "47230", name: "영천시" } };
const BUSAN: BaseRegion = { sido: { code: "26", name: "부산광역시" } };
const all = rainPointsFor({ code: "47230", name: "경상북도 영천시", level: "SIGUNGU" });
/** 처음 화면 — 사유재산 피해를 뺀 지점 */
const pub = withoutPrv(all.points);
const recsOf = (ps: RainPoint[]) => ps.flatMap((p) => p.recs);
const ev = (e: string) => recsOf(all.points).filter((r) => r.ev === e);

describe("rainMatch — 영천 샘플(서기관 결합 방식)", () => {
  const s = all;
  const byName = (n: string, ps = s.points) => ps.find((p) => p.name === n)!;
  it("기준지역으로 고른다 — 법정동·리 코드 앞자리, 그 밖은 자료 없음", () => {
    expect(s.status).toBe("SUCCESS");
    expect(rainPointsFor({ code: "47", name: "경상북도", level: "SIDO" }).points).toHaveLength(s.points.length);
    const sn = rainPointsFor({ code: "47230320", name: "경상북도 영천시 신녕면", level: "EMD" });
    expect(sn.points.length).toBeGreaterThan(0);
    expect(sn.points.every((p) => p.id.startsWith("47230320"))).toBe(true);
    // 관측소는 그 지역 기록이 쓰는 곳만
    expect(sn.stations.map((x) => x.name)).toEqual(expect.arrayContaining([...new Set(recsOf(sn.points).map((r) => r.st))]));
    expect(sn.stations).toHaveLength(new Set(recsOf(sn.points).map((r) => r.st)).size);
    expect(rainPointsFor({ code: "26", name: "부산광역시", level: "SIDO" }).status).toBe("NO_RESULT");
    expect(rainPointsFor({ code: "47230999", name: "없는 곳", level: "EMD" }).status).toBe("NO_RESULT");
    // 지점 id = 법정동·리 코드 10자리, 이름은 숫자가 아니다
    expect(s.points.every((p) => /^47230\d{5}$/.test(p.id) && p.emd === p.id.slice(0, 8) && !/^\d/.test(p.name))).toBe(true);
    expect(new Set(s.points.map((p) => p.id)).size).toBe(s.points.length);
  });
  it("공공시설 피해·복구 — 2024.7 호우 64건·2025.7 호우 23건 전부, 기록마다 근거 ID·시설·피해 내용", () => {
    const n = (e: string) => ev(e).reduce((a, r) => a + (r.pub?.length ?? 0), 0);
    expect(n("2024.7.8.~19. 호우")).toBe(64);
    expect(n("2025.7.16.~20. 호우")).toBe(23);
    const p = recsOf(s.points).flatMap((r) => r.pub ?? []);
    expect(p).toHaveLength(87);
    expect(p.every((x) => x.id && x.name && x.type && x.addr)).toBe(true);
    // 2024.7 은 관측소마다 비가 달라 막대에서 차례로 켜진다
    expect(new Set(ev("2024.7.8.~19. 호우").filter((r) => r.pub).map((r) => r.v3)).size).toBeGreaterThan(3);
  });
  it("사유재산 피해 — 리별 건수·종류별 건수만(개인 지번·금액 없음)", () => {
    const n = (e: string) => ev(e).reduce((a, r) => a + (r.prv?.n ?? 0), 0);
    expect(n("2024.7.8.~19. 호우")).toBe(1536);
    expect(n("2024.9.19.~21. 호우")).toBe(1);
    for (const r of recsOf(s.points)) {
      if (!r.prv) continue;
      expect(Object.keys(r.prv).sort()).toEqual(["kinds", "n"]);
      expect(r.prv.kinds.reduce((a, [, k]) => a + k, 0)).toBe(r.prv.n);
    }
  });
  it("119 신고 6건 — 사건 ID 가 있고, 답이 다른 관측소 값으로 대신 채운 비는 쓰지 않는다", () => {
    expect(s.points.reduce((a, p) => a + reportsOf(p), 0)).toBe(6);
    expect(recsOf(s.points).filter((r) => r.n119 > 0).every((r) => r.eid)).toBe(true);
    // 2025.7 호우 — 신녕·화북이 가까운 기록은 영천 값이 아니라 자료 없음
    expect(ev("2025.7.16.~20. 호우").filter((r) => r.st !== "영천").every((r) => r.v3 == null || r.v3 !== 45.1)).toBe(true);
    // 2024.7 호우 — 신녕·화북·기계·황성·산내는 관측소를 하나씩 다시 물으니 「자료 없음」(질의기록 13·16·17·20·21·22번) → 예전 답 값은 쓰지 않는다
    const five = ev("2024.7.8.~19. 호우").filter((r) => ["신녕", "화북", "기계", "황성", "산내"].includes(r.st));
    expect(five.length).toBeGreaterThan(0);
    expect(five.every((r) => r.v3 == null && r.v12 == null && r.v24 == null && r.vt == null)).toBe(true);
  });
  it("[사유재산 피해 함께 보기] 끄면 — 사유재산뿐인 곳은 빠지고, 남은 기록으로 종류·자료 없음을 다시 정한다", () => {
    expect(recsOf(pub).some((r) => r.prv)).toBe(false);
    expect(pub.length).toBeLessThan(s.points.length);
    expect(pub.every((p) => p.recs.every((r) => r.pub?.length || r.n119))).toBe(true);
    expect(pub.every((p) => p.kind === kindOf(p.recs) && p.kind !== "prv")).toBe(true);
    // 망정동 — 2024.6.29.~7.2.(119) · 2024.7.8.~19.(공공시설 1건 + 사유재산) · 2025.7.16.~20.(사유재산뿐 — 끄면 빠짐)
    const m = byName("망정동");
    expect(m.recs.map((r) => r.ev)).toEqual(["2024.6.29.~7.2. 호우", "2024.7.8.~19. 호우", "2025.7.16.~20. 호우"]);
    expect(m.recs[1].pub!.map((x) => x.name)).toEqual(["망정우로지 구거"]);
    expect(m.recs[1].prv).toBeTruthy();
    const mp = byName("망정동", pub);
    expect(mp.recs.map((r) => r.ev)).toEqual(["2024.6.29.~7.2. 호우", "2024.7.8.~19. 호우"]);
    expect(mp.recs[1].prv).toBeUndefined();
    expect(mp.kind).toBe("dmg");
    // 신녕면 완전리 — 2024.6.29.(119)·2024.7.(사유재산) 모두 신녕 관측소 자료 없음 · 사유재산을 빼면 119 신고만
    expect(byName("신녕면 완전리").nodata).toBe("가까운 신녕 관측소의 그 기간(2024.6.29.~7.2.) 강우 자료 없음");
    expect(byName("신녕면 완전리", pub).nodata).toBe("가까운 신녕 관측소의 그 기간(2024.6.29.~7.2.) 강우 자료 없음");
    expect(byName("신녕면 완전리", pub).recs.map((r) => r.ev)).toEqual(["2024.6.29.~7.2. 호우"]);
  });
  it("한 곳에 기록이 여럿이면 가장 약한 비 — 망정동은 2024.6.29.~7.2. 호우(3시간 21.2mm)", () => {
    const p = byName("망정동");
    expect(weakest(p, "v3")).toBe(21.2);
    expect(weakest(p, "v12")).toBe(35.8);
    expect(weakest(p, "v24")).toBe(51.9);
    // 재난 기간 합계는 막대에 쓰지 않고 정보로만
    expect(p.recs.find((r) => r.v3 === 21.2)?.vt).toBe(82.9);
  });
  it("누적 보기 — 막대 값 이하만 켜진다 · 셈은 켜진 기록만 · 자료 없는 곳은 켜짐에서 빠지고 따로", () => {
    for (const ps of [s.points, pub]) {
      expect(litAt(ps, "3h", 0).on).toEqual([]);
      const at = litAt(ps, "3h", 80);
      expect(at.on.length).toBeGreaterThan(0);
      expect(at.on.every((p) => weakest(p, "v3")! <= 80)).toBe(true);
      const v = at.on.map((p) => weakest(p, "v3")!);
      expect(v).toEqual([...v].sort((a, b) => a - b));
      for (const id of at.front) expect(weakest(ps.find((p) => p.id === id)!, "v3")!).toBeGreaterThan(68);
      const lr = at.on.flatMap((p) => litRecs(p, "3h", 80));
      expect(at.pub).toBe(lr.reduce((a, r) => a + (r.pub?.length ?? 0), 0));
      expect(at.prv).toBe(lr.reduce((a, r) => a + (r.prv?.n ?? 0), 0));
      expect(at.reports).toBe(lr.reduce((a, r) => a + r.n119, 0));
      expect(at.noData).toEqual(ps.filter((p) => p.nodata));
    }
    expect(litAt(pub, "3h", 80).prv).toBe(0);
  });
  it("강우량별 보기 — 막대 바로 아래 12mm 구간(3시간)의 기록만, 사건마다 따로", () => {
    const at100 = litAt(s.points, "3h", 100, "band");
    // 2024.7 호우 영천 관측소(3시간 99mm) — 망정동은 99mm 기록만 켜지고 21.2mm 기록은 안 켜진다
    expect(at100.on.some((p) => p.name === "망정동")).toBe(true);
    expect(litRecs(byName("망정동"), "3h", 100, "band").map((r) => r.v3)).toEqual([99]);
    for (const p of at100.on) expect(litRecs(p, "3h", 100, "band").every((r) => r.v3! > 88 && r.v3! <= 100)).toBe(true);
    // 끝 칸 — 120mm 넘는 비는 없다
    expect(litAt(s.points, "3h", winMax(WINS["3h"]), "band").on).toHaveLength(0);
  });
  it("지도 119 태그 — 막대로 켜진 곳만, 건수 합은 아래 「그때 119 신고」와 같다(강우 자료 없는 기록은 늘 없음)", () => {
    // 신녕면 완전리 = 강우 자료 없는 119 신고 1건 — 태그는 뜨지 않는다
    const nd = byName("신녕면 완전리", pub);
    expect(reportsOf(nd)).toBe(1);
    expect(litAt(pub, "3h", 0).tags.size).toBe(0);
    for (const ps of [s.points, pub]) {
      for (const k of ["3h", "12h", "24h"] as const) {
        for (const mode of ["cum", "band"] as const) {
          for (let mm = 0; mm <= winMax(WINS[k]); mm += 0.5) {
            const a = litAt(ps, k, mm, mode);
            expect([...a.tags.values()].reduce((x, y) => x + y, 0)).toBe(a.reports);
            expect(a.tags.has(nd.id)).toBe(false);
            for (const id of a.tags.keys()) expect(a.on.some((p) => p.id === id)).toBe(true);
          }
        }
      }
    }
    // 강우량별 100mm — 망정동은 99mm 기록으로 켜지지만 그 비엔 신고가 없어 태그 없음
    expect(litAt(pub, "3h", 100, "band").tags.has(byName("망정동").id)).toBe(false);
    // 강우량별 24mm — 2024.6.29.~7.2. 호우(21.2mm) 신고 3곳(망정동·고경면 도암리·북안면 신촌리)
    expect(litAt(pub, "3h", 24, "band").tags.size).toBe(3);
  });
  it("끝 「그 이상」 칸 — 누적은 자료 있는 곳 모두", () => {
    for (const ps of [s.points, pub]) {
      for (const k of ["3h", "12h", "24h"] as const) {
        const a = litAt(ps, k, winMax(WINS[k]));
        expect(a.over).toBe(true);
        expect(a.on).toHaveLength(ps.filter((p) => !p.nodata && weakest(p, WINS[k].key) != null).length);
        expect(a.front.size).toBe(0);
      }
    }
  });
  it("24시간 탭 — 그 관측소·재난 기간 최대 24시간(질의기록 13~22번), 값이 없으면 이 탭에서만 강우 자료 없음", () => {
    const v = (st: string, e: string) => new Set(recsOf(s.points).filter((r) => r.st === st && r.ev === e).map((r) => r.v24));
    expect(v("영천", "2024.7.8.~19. 호우")).toEqual(new Set([158.8]));
    expect(v("영천", "2025.7.16.~20. 호우")).toEqual(new Set([98.5]));
    expect(v("영천", "2024.6.29.~7.2. 호우")).toEqual(new Set([51.9]));
    expect(v("하양", "2024.7.8.~19. 호우")).toEqual(new Set([183]));
    expect(v("죽장", "2024.7.8.~19. 호우")).toEqual(new Set([100]));
    for (const st of ["신녕", "화북", "기계", "황성", "산내"]) expect(v(st, "2024.7.8.~19. 호우")).toEqual(new Set([null]));
    // 3시간 값이 있는 기록은 모두 24시간 값도 있다 — 지금 샘플은 탭마다 자료 없는 곳이 같다
    expect(recsOf(s.points).every((r) => (r.v3 == null) === (r.v24 == null))).toBe(true);
    expect(forWin(s.points, "3h")).toEqual(s.points);
    expect(forWin(s.points, "24h")).toEqual(s.points);
    // 어떤 탭 값만 없으면 그 탭에서만 무채색(까닭 표시)
    const p0 = byName("망정동");
    const only = { ...p0, recs: p0.recs.map((r) => ({ ...r, v24: null })) };
    const [g] = forWin([only], "24h");
    expect(g.nodata).toBe("가까운 영천 관측소의 그 기간(2024.6.29.~7.2.) 24시간 강우 자료 없음");
    expect(forWin([only], "3h")[0].nodata).toBeUndefined();
    expect(litAt([g], "24h", winMax(WINS["24h"])).on).toHaveLength(0);
  });
  it("특보 기준 눈금 — 3시간 60·90, 12시간 110·180, 24시간은 없음", () => {
    expect(WINS["3h"].marks.map((m) => m.mm)).toEqual([60, 90]);
    expect(WINS["12h"].marks.map((m) => m.mm)).toEqual([110, 180]);
    expect(WINS["24h"].marks).toEqual([]);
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
    expect(sum()).toContain("공공시설 피해 0건");
    expect(sum()).not.toContain("사유재산");
    expect(sum()).toContain(`강우 자료 없는 곳 ${pub.filter((p) => p.nodata).length}곳`);
    const slider = screen.getByRole("slider", { name: "3시간 누적 강우량(mm)" });
    fireEvent.change(slider, { target: { value: "80" } });
    const a80 = litAt(pub, "3h", 80);
    expect(sum()).toContain(`켜진 곳 ${a80.on.length}곳`);
    expect(sum()).toContain(`공공시설 피해 ${a80.pub}건`);
    expect(sum()).toContain(`그때 119 신고 ${a80.reports}건`);
    fireEvent.change(slider, { target: { value: "125" } });
    expect(slider.getAttribute("aria-valuetext")).toBe("3시간 누적 120mm 이상");
    expect(sum()).toContain(`켜진 곳 ${litAt(pub, "3h", winMax(WINS["3h"])).on.length}곳`);
    // 끝까지 올려도 강우 자료 없는 기록(2025.7 신녕·화북 근처 7건 + 2024.7 신녕·화북·기계·황성·산내 근처 23건)은 켜지지 않는다
    const noRain = recsOf(pub).filter((r) => r.v3 == null).reduce((a, r) => a + (r.pub?.length ?? 0), 0);
    expect(noRain).toBe(30);
    expect(sum()).toContain(`공공시설 피해 ${87 - noRain}건`);
    expect(screen.getByRole("button", { name: "▶ 재생" })).toBeTruthy();
    expect(container.textContent).not.toMatch(/[A-Za-z]{3,}/); // 화면 글은 한국어만
  });
  it("[사유재산 피해 함께 보기] — 켜면 사유재산 리별 건수가 더해지고 범례·합계가 나온다", async () => {
    const { container } = await openYc();
    const sum = () => container.querySelector(".rain-sum")!.textContent!;
    const t = screen.getByRole("button", { name: "사유재산 피해 함께 보기" });
    expect(t.getAttribute("aria-pressed")).toBe("false");
    expect(container.querySelector(".rain-key")!.textContent).not.toContain("사유재산");
    fireEvent.change(screen.getByRole("slider"), { target: { value: "80" } });
    fireEvent.click(t);
    expect(t.getAttribute("aria-pressed")).toBe("true");
    const a80 = litAt(all.points, "3h", 80);
    expect(a80.on.length).toBeGreaterThan(litAt(pub, "3h", 80).on.length);
    expect(sum()).toContain(`켜진 곳 ${a80.on.length}곳`);
    expect(sum()).toContain(`사유재산 피해 ${a80.prv}건`);
    expect(container.querySelector(".rain-key")!.textContent).toContain("사유재산 피해(리별 건수)");
    fireEvent.click(t);
    expect(sum()).not.toContain("사유재산");
  });
  it("강우량별 보기 — 막대 바로 아래 구간만 · 구간 글", async () => {
    const { container } = await openYc();
    fireEvent.click(screen.getByRole("button", { name: "강우량별 보기" }));
    const slider = screen.getByRole("slider");
    fireEvent.change(slider, { target: { value: "100" } });
    expect(container.querySelector(".rain-sum")!.textContent).toContain(`이 구간에서 켜진 곳 ${litAt(pub, "3h", 100, "band").on.length}곳`);
    expect(container.querySelector(".rain-band-l")!.textContent).toBe("88~100mm 구간");
    expect(container.querySelector(".rain-foot")!.textContent).toContain("12mm 구간");
  });
  it("12시간 탭 — 눈금이 바뀌고 막대는 0 부터", async () => {
    const { container } = await openYc();
    fireEvent.click(screen.getByRole("button", { name: "12시간" }));
    expect(container.textContent).toContain("호우주의보 110mm");
    expect(container.textContent).toContain("호우경보 180mm");
    expect(container.querySelector(".rain-sum")!.textContent).toContain("켜진 곳 0곳");
    fireEvent.click(screen.getByRole("button", { name: "24시간" }));
    expect(container.textContent).toContain("특보 기준 눈금이 없습니다");
    expect(container.querySelector(".rain-sum")!.textContent).toContain(`강우 자료 없는 곳 ${forWin(pub, "24h").filter((p) => p.nodata).length}곳`);
  });
});

describe("RainSlider — 고른 곳 패널(룰셋 단계 ①~⑤)", () => {
  it("망정동 — 오른쪽 패널에 단계 ①~⑤, ④는 정보만(홍수위험지도 보기 · 위험·취약지역 지정), 119 신고의 사건, [과거 피해 상세]는 같은 패널 다음 장", async () => {
    const { container } = await openYc();
    fireEvent.change(screen.getByRole("slider"), { target: { value: "100" } });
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
    expect(pick()).toContain("2024.7.8.~19. 호우");
    expect(pick()).toContain("이 비에서 켜짐");
    expect(pick()).toContain("21.2mm");
    expect(pick()).toContain("준비 중");
    // ⑤ — 공공시설 피해 기록 이름, 사유재산은 [사유재산 피해 함께 보기]를 켜야
    expect(pick()).toContain("공공시설 피해 1건 — 망정우로지 구거");
    expect(pick()).not.toContain("사유재산 피해");
    expect(screen.getByText("공공시설 피해", { selector: ".rain-kind" })).toBeTruthy();
    await waitFor(() => expect(pick()).toContain("급경사지 1"));
    const t05 = calls.find((c) => c.url === "/api/t3q/data")!.body as { api: string; body: { region: unknown } };
    expect(t05.api).toBe("T3Q-05");
    expect(t05.body.region).toEqual({ admin_code: "4723010200", level: "EMD" });
    // 119 신고 → 그 신고의 사건(글로만 — [재난사건 상세]는 뺐다)
    await waitFor(() => expect(pick()).toContain("사건 T10107-20240701-0001"));
    expect(calls.some((c) => c.url === "/api/rain/fire?event=T10107-20240701-0001&sgg=47230")).toBe(true);
    expect(screen.queryByRole("button", { name: "재난사건 상세" })).toBeNull();
    // [과거 피해 상세] — 119 기록이 있는 2024.6.29.~7.2. 줄(첫 번째)
    fireEvent.click(screen.getAllByRole("button", { name: "과거 피해 상세" })[0]);
    expect(screen.getByRole("heading", { name: "과거 피해 상세" })).toBeTruthy();
    expect(pick()).toContain("망정동 · 2024.6.29.~7.2. 호우");
    expect(pick()).toContain("공공시설 피해·복구");
    expect(pick()).toContain("2024.7.2. 07:33:51");
    expect(pick()).toContain("구조·자연재해");
    expect(pick()).toContain("영천 관측소");
    // Esc — 다음 장에서 카드로
    fireEvent.keyDown(panel, { key: "Escape" });
    expect(pick()).toContain("모니터링할 관측소");
    // 2024.7.8.~19. 줄(두 번째) — 공공시설 피해·복구 기록 한 건(답 그대로)
    fireEvent.click(screen.getAllByRole("button", { name: "과거 피해 상세" })[1]);
    expect(pick()).toContain("망정동 · 2024.7.8.~19. 호우");
    expect(pick()).toContain("재난 기간 2024.07.08.~07.19.");
    for (const t of ["망정우로지 구거", "소규모시설", "피해 위치", "망정동 97, 98 일원", "구거 축조블록 유실", "44,569,000원", "복구액", "0원", "근거 ID"]) expect(pick()).toContain(t);
    expect(pick()).not.toContain("준비 중");
    fireEvent.click(screen.getByRole("button", { name: "망정동 카드로" }));
    expect(pick()).toContain("모니터링할 관측소");
    // [사유재산 피해 함께 보기] — 켜면 ⑤ 에 리별 건수(지번·금액 없음)
    fireEvent.click(screen.getByRole("button", { name: "사유재산 피해 함께 보기" }));
    expect(pick()).toContain("사유재산 피해 1건 — 농경지 1");
    expect(pick()).toContain("2025.7.16.~20. 호우");
    fireEvent.click(screen.getByRole("button", { name: "사유재산 피해 함께 보기" }));
    expect(pick()).not.toContain("사유재산 피해");
    fireEvent.keyDown(panel, { key: "Escape" });
    expect(container.querySelector(".rain-panel")).toBeNull();
    expect(container.querySelector(".rain-bar")!.classList.contains("has-panel")).toBe(false);
    // 막대는 열린 채
    expect(screen.getByRole("slider")).toBeTruthy();
  });
  it("자료 없는 곳도 고를 수 있다(까닭 표시) · × 로 닫는다", async () => {
    const { container } = await openYc();
    fireEvent.change(screen.getByRole("slider"), { target: { value: "80" } });
    // 2024.7 신녕 관측소 — 다시 물으니 자료 없음
    const sn = pub.find((p) => p.nodata === "가까운 신녕 관측소의 그 기간(2024.7.8.~19.) 강우 자료 없음")!;
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${sn.name}`) }));
    const sp = screen.getByRole("complementary", { name: sn.name }).textContent!;
    expect(sp).toContain("가까운 신녕 관측소의 그 기간(2024.7.8.~19.) 강우 자료 없음");
    expect(sp).not.toContain("확인 필요");
    // 매양리 2024.9.18. 신고 — 사건(9.11.~18.)이 호우(9.19.~21.)와 달라 비를 붙이지 않는다
    fireEvent.click(screen.getByRole("button", { name: /^신녕면 매양리/ }));
    const my = screen.getByRole("complementary", { name: "신녕면 매양리" }).textContent!;
    expect(my).toContain("강우 자료 없음");
    expect(my).not.toContain("48mm");
    expect(my).toContain("119 신고 1건");
    fireEvent.click(screen.getByRole("button", { name: /^신녕면 완전리/ }));
    expect(screen.getByRole("complementary", { name: "신녕면 완전리" }).textContent).toContain("강우 자료 없음");
    fireEvent.click(screen.getByRole("button", { name: "고른 곳 닫기" }));
    expect(container.querySelector(".rain-panel")).toBeNull();
    await act(async () => {});
  });
  it("사유재산뿐인 곳을 고른 채 [사유재산 피해 함께 보기]를 끄면 패널이 닫힌다", async () => {
    const { container } = await openYc();
    fireEvent.click(screen.getByRole("button", { name: "사유재산 피해 함께 보기" }));
    fireEvent.change(screen.getByRole("slider"), { target: { value: "125" } });
    const only = all.points.find((p) => p.kind === "prv" && !p.nodata && !pub.some((q) => q.id === p.id))!;
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${only.name}`) }));
    const panel = screen.getByRole("complementary", { name: only.name });
    expect(panel.textContent).toContain("사유재산 피해");
    expect(screen.getByText("사유재산 피해", { selector: ".rain-kind" })).toBeTruthy();
    // 상세 — 사유재산은 건수·종류만(금액 칸 없음)
    fireEvent.click(screen.getAllByRole("button", { name: "과거 피해 상세" })[0]);
    expect(panel.textContent).not.toContain("피해액");
    fireEvent.click(screen.getByRole("button", { name: "사유재산 피해 함께 보기" }));
    expect(container.querySelector(".rain-panel")).toBeNull();
    await act(async () => {});
  });
});
