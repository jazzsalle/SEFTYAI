// @vitest-environment jsdom
// 개발서버 따라잡기(12/11) 화면 쪽 — 세션은 흉내(특보·기준지역·AI 모드 켜짐만), 서버 응답도 흉내.
//  · AI 모드 경보 창 자동 표출 — 새 특보·특보 변경·모두 해제일 때만, 1분 확인(세션 특보 재조회)으로 바로. 바뀐 특보 카드부터 · 사유 배지는 닫을 때까지(f8956b7 · ca38eb2)
//  · 창 글 — 「점검하고 있습니다」 · 보조 줄 「구역 · HH:MM 발효」 · 「이 특보에 대한 AI 안내가 없습니다.」 · 특보 조회 실패 회색 카드 · 특보 없음 「…1분마다 다시 확인합니다.」 · 아래 줄
//  · 특보 띠 「기상청 HH:MM 갱신 · N분 지연」 · 실패 「최종 갱신 HH:MM · 자동으로 다시 확인합니다.」(ca38eb2)
//  · 통보문 카드 기준지역 굵게(a65bfea · fc6ca3f) · 재난상황 조건 피해 현황·예비특보(a65bfea · b15d2bd)
// npx vitest run harness/explore/aimSync1211
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Advisory, WeatherResponse } from "@/lib/contract/agent";
import type { BaseRegion } from "@/lib/baseRegion";
import type { AimResponse, AimView } from "@/lib/aiMode";
import type { WxBulletin } from "@/lib/wxBulletin";

const session = vi.hoisted(() => ({ s: {} as Record<string, unknown> }));
vi.mock("@/lib/session", () => ({ useSession: () => session.s, uid: (p: string) => `${p}x`, isLocalWxFail: () => false }));
const nav = vi.hoisted(() => ({ path: "/explore" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => nav.path }));
vi.mock("@/lib/briefing", async (orig) => ({
  ...(await orig<typeof import("@/lib/briefing")>()),
  useBriefItems: () => [],
  useBriefingSet: () => ({
    items: [],
    checked: ["1", "2", "3", "4", "5", "6"].map((n) => ({ id: `b${n}`, label: `항목 ${n}`, question: `질문 ${n}` })),
    loaded: true,
  }),
}));
const srv = vi.hoisted(() => ({ resp: null as unknown, calls: [] as string[] }));
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  api: async (path: string) => {
    srv.calls.push(path.split("?")[0]);
    return srv.resp;
  },
}));

import AiModeModal from "@/components/explore/AiModeModal";
import { WxBar } from "@/components/AppShell";
import BulletinCard from "@/components/wx/BulletinCard";
import CondModal from "@/components/explore/CondModal";
import { autoDemoBus } from "@/lib/autoDemoBus";

afterEach(() => cleanup());
beforeEach(() => {
  nav.path = "/explore";
  srv.calls = [];
  autoDemoBus.clear();
});

const now = new Date().toISOString();
const BUSAN: BaseRegion = { sido: { code: "26", name: "부산광역시" } };
const A1: Advisory = { id: "KMA-강풍주의보-부산", type: "강풍", level: "주의보", area: "부산", areaName: "부산", regionId: "busan", issuedAt: now, status: "발효" };
const A2: Advisory = { id: "KMA-호우경보-부산", type: "호우", level: "경보", area: "부산", areaName: "부산", regionId: "busan", issuedAt: now, status: "발효" };
const A2W: Advisory = { ...A2, id: "KMA-호우주의보-부산", level: "주의보" };
const live = (advisories: Advisory[] = [], ok = true): WeatherResponse => ({ mode: "live", status: { ok, fetchedAt: now, message: "" }, advisories, preliminary: [] });
const warn = (a: Advisory) => ({ warningKey: a.id, kind: a.type, level: a.level, areaName: a.areaName ?? a.area, effectiveDe: a.issuedAt, changeType: null });
const viewOf = (warnings: Advisory[], guides: { key: string; message: string }[] = [], collectStatus = "SUCCESS"): AimView => ({
  checkId: "AIM-1", adminCode: "2600000000", regionName: "부산광역시", triggerType: "FIRST", status: "DONE", noWarningMessage: null,
  guides: guides.map((g, i) => ({ sortNo: i, warningKey: g.key, kind: "", level: "", areaName: "", message: g.message })),
  warnings: warnings.map(warn), collectStatus, checkedDe: now, lastCheckDe: now, nextCheckDe: new Date(Date.now() + 600_000).toISOString(),
});
const respOf = (view: AimView | null, running = false): AimResponse => ({ supported: true, managed: false, running, view });
const hm = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/** 머리줄(AppShell)처럼 창 열림을 들고, 저절로 뜨면 연다 */
let setOpenOut: (v: boolean) => void = () => {};
function Host({ demo = null }: { demo?: AimView | null }) {
  const [open, setOpen] = useState(false);
  setOpenOut = setOpen;
  return <AiModeModal open={open} onClose={() => setOpen(false)} onAutoOpen={() => setOpen(true)} demo={demo} />;
}
const setWeather = (w: WeatherResponse) => {
  session.s = { ...session.s, weather: w };
};

describe("AI 모드 경보 창 자동 표출(개발서버 f8956b7 · ca38eb2 — SCR-UNE-202001 ①-⑤·①-⑨)", () => {
  const start = async (w: WeatherResponse, view: AimView) => {
    session.s = { weather: w, account: { id: "busan" }, cond: { base: BUSAN }, aimOn: true, setAimOn: () => {} };
    srv.resp = respOf(view);
    const r = render(<Host />);
    await act(async () => {});
    return r;
  };

  it("켠 뒤 첫 점검은 띄우지 않는다 → 1분 확인에서 새 특보가 나오면 바로 띄우고 그 카드부터 「새 특보」 · 닫으면 배지를 거둔다", async () => {
    const r = await start(live([A1]), viewOf([A1], [{ key: A1.id, message: "강풍 안내" }]));
    expect(srv.calls).toEqual(["/api/ai-mode/check"]);
    expect(document.querySelector(".modal.aim")).toBeNull();
    setWeather(live([A1, A2]));
    r.rerender(<Host />);
    await act(async () => {});
    const box = document.querySelector(".modal.aim")!;
    expect(box).not.toBeNull();
    // 경보 먼저 — 새로 뜬 호우경보 카드가 처음 보인다(배지 「새 특보」), 그 특보 안내는 아직 받지 못했다
    const shown = box.querySelector(".aimx-slide:not([aria-hidden=true])")!;
    expect(shown.querySelector(".aimx-card-t")!.textContent).toBe("호우경보새 특보");
    expect(shown.querySelector(".aimx-card-s")!.textContent).toBe(`부산 · ${hm(now)} 발효`);
    expect(shown.querySelector(".aimx-guide")!.textContent).toBe("AI 안내를 아직 받지 못했습니다. 10분마다 다시 확인합니다.");
    // 닫고 머리줄로 다시 열면 배지는 없다
    fireEvent.click(screen.getByRole("button", { name: "확인" }));
    expect(document.querySelector(".modal.aim")).toBeNull();
    act(() => setOpenOut(true));
    expect(document.querySelector(".modal.aim .aimx-badge")).toBeNull();
  });

  it("단계가 바뀌면 「특보 변경」과 보조 줄 「호우주의보 → 호우경보 · 부산 · HH:MM 발효」", async () => {
    const r = await start(live([A2W]), viewOf([A2W]));
    setWeather(live([A2]));
    r.rerender(<Host />);
    await act(async () => {});
    const card = document.querySelector(".modal.aim .aimx-slide")!;
    expect(card.querySelector(".aimx-badge")!.textContent).toBe("특보 변경");
    expect(card.querySelector(".aimx-card-s")!.textContent).toBe(`호우주의보 → 호우경보 · 부산 · ${hm(now)} 발효`);
  });

  it("모두 해제되면 띄우고 「특보 해제」 · 보조 줄에 해제된 특보 · 본문 「…1분마다 다시 확인합니다.」", async () => {
    const r = await start(live([A1]), viewOf([A1]));
    setWeather(live([]));
    r.rerender(<Host />);
    await act(async () => {});
    const box = document.querySelector(".modal.aim")!;
    expect(box.querySelector(".aimx-card-t")!.textContent).toBe("발효 중인 특보 없음특보 해제");
    expect(box.querySelector(".aimx-card-s")!.textContent).toBe(`강풍주의보 해제 · 부산광역시 · ${hm(now)} 점검`);
    expect(box.querySelector(".aimx-guide")!.textContent).toBe("부산광역시에 발효 중인 기상특보가 없습니다. 1분마다 다시 확인합니다.");
    expect(box.querySelector(".aimx-foot")!.textContent).toBe("지금 재난상황 조건으로 답합니다.");
  });

  it("일부 해제·그대로·특보 조회 실패는 띄우지 않는다", async () => {
    const r = await start(live([A1, A2]), viewOf([A1, A2]));
    setWeather(live([A2]));
    r.rerender(<Host />);
    await act(async () => {});
    setWeather(live([A2]));
    r.rerender(<Host />);
    await act(async () => {});
    setWeather(live([], false));
    r.rerender(<Host />);
    await act(async () => {});
    expect(document.querySelector(".modal.aim")).toBeNull();
    // 조회 실패면 창은 회색 카드 — 「기상특보를 불러오지 못했습니다」 · 「자동으로 다시 확인합니다.」
    act(() => setOpenOut(true));
    const card = document.querySelector(".modal.aim .aimx-card")!;
    expect(card.classList.contains("t-muted")).toBe(true);
    expect(card.querySelector(".aimx-card-t")!.textContent).toBe("기상특보를 불러오지 못했습니다");
    expect(card.querySelector(".aimx-card-s")!.textContent).toBe(`부산광역시 · ${hm(now)} 최종 갱신`);
    expect(card.querySelector(".aimx-guide")!.textContent).toBe("자동으로 다시 확인합니다.");
    expect(document.querySelector(".modal.aim .aimx-foot")!.textContent).toBe("지금 재난상황 조건으로 답합니다.");
  });

  it("자동 시연이 돌거나 통합 탐색 밖이면 띄우지 않는다", async () => {
    nav.path = "/history";
    const r = await start(live([A1]), viewOf([A1]));
    setWeather(live([A1, A2]));
    r.rerender(<Host />);
    await act(async () => {});
    expect(document.querySelector(".modal.aim")).toBeNull();
    cleanup();
    nav.path = "/explore";
    autoDemoBus.set({ running: true });
    const r2 = await start(live([A1]), viewOf([A1]));
    setWeather(live([A1, A2]));
    r2.rerender(<Host />);
    await act(async () => {});
    expect(document.querySelector(".modal.aim")).toBeNull();
  });

  it("창 글 — 줄이 있고 글이 비면 「이 특보에 대한 AI 안내가 없습니다.」(고지 줄 없음) · 안내가 있으면 고지 줄 · 타일 상위 4건 · 아래 줄 「발효 중인 특보 기준으로 답합니다.」", async () => {
    await start(live([A1]), viewOf([A1], [{ key: A1.id, message: "" }]));
    act(() => setOpenOut(true));
    const box = document.querySelector(".modal.aim")!;
    expect(box.querySelector(".aimx-label")!.textContent).toBe("AI 안내");
    expect(box.querySelector(".aimx-guide")!.textContent).toBe("이 특보에 대한 AI 안내가 없습니다.");
    expect(box.querySelector(".aimx-note")).toBeNull();
    expect([...box.querySelectorAll(".aimx-tile-h")].map((x) => x.textContent?.trim())).toEqual(["항목 1", "항목 2", "항목 3", "항목 4"]);
    expect(box.querySelector(".aimx-brief-text p")!.textContent).toContain("6개 항목을 지금 조건으로 한 번에 정리합니다."); // 브리핑은 체크한 항목 전부, 타일만 4건
    expect(box.querySelector(".aimx-foot")!.textContent).toBe("발효 중인 특보 기준으로 답합니다.");
    cleanup();
    await start(live([A1]), viewOf([A1], [{ key: A1.id, message: "강풍 안내" }]));
    act(() => setOpenOut(true));
    expect(document.querySelector(".modal.aim .aimx-note")!.textContent).toBe("AI 안내는 과거 사례를 근거로 한 참고 정보이며, 최종 판단은 담당자가 합니다.");
  });

  it("점검하는 동안은 스피너와 「점검하고 있습니다」", async () => {
    session.s = { weather: live([]), account: { id: "busan" }, cond: { base: BUSAN }, aimOn: true, setAimOn: () => {} };
    srv.resp = respOf(null, true);
    render(<Host />);
    await act(async () => {});
    act(() => setOpenOut(true));
    const when = document.querySelector(".modal.aim .aimx-when")!;
    expect(when.textContent).toBe("점검하고 있습니다");
    expect(when.querySelector(".answer-spinner")).not.toBeNull();
    expect(when.getAttribute("role")).toBe("status");
  });
});

describe("특보 띠 — 3분 넘게 갱신이 없으면 「· N분 지연」, 실패면 「최종 갱신 HH:MM」(개발서버 ca38eb2)", () => {
  const bar = (weather: WeatherResponse) => {
    session.s = { weather, account: { id: "busan" }, cond: { base: BUSAN }, wxRef: null, setWxRef: () => {}, aimOn: false };
    return render(<WxBar />).container.querySelector(".wxbar")!;
  };
  const ok = (staleSeconds: number | null, lastOkAt = now): WeatherResponse => ({ ...live([]), status: { ok: true, fetchedAt: now, message: "", lastOkAt, staleSeconds } });
  it("지연이 아니면 「기상청 HH:MM 갱신」 · 3분부터 「· N분 지연」", () => {
    expect(bar(ok(60)).querySelector(".meta")!.textContent).toBe(`기상청 ${hm(now)} 갱신`);
    cleanup();
    expect(bar(ok(7 * 60 + 5)).querySelector(".meta")!.textContent).toBe(`기상청 ${hm(now)} 갱신 · 7분 지연`);
    cleanup();
    const b = bar({ ...live([A1]), status: { ok: true, fetchedAt: now, message: "", lastOkAt: now, staleSeconds: 200 } });
    expect(b.querySelector(".meta")!.textContent).toBe(`${hm(now)} 발효 · 기상청 ${hm(now)} 갱신 · 3분 지연`);
  });
  it("조회 실패 — 마지막 성공 시각을 알면 「최종 갱신 HH:MM · 자동으로 다시 확인합니다.」, 모르면 「자동으로 다시 확인합니다.」", () => {
    const early = new Date(Date.now() - 10 * 60_000).toISOString();
    expect(bar({ ...live([], false), status: { ok: false, fetchedAt: now, message: "", lastOkAt: early, staleSeconds: 600 } }).querySelector(".meta")!.textContent).toBe(
      `최종 갱신 ${hm(early)} · 자동으로 다시 확인합니다.`,
    );
    cleanup();
    expect(bar(live([], false)).querySelector(".meta")!.textContent).toBe("자동으로 다시 확인합니다.");
  });
});

describe("통보문 카드 — 기준지역 이름만 굵게(개발서버 a65bfea · fc6ca3f)", () => {
  it("글 속 기준지역 이름은 <strong>, 나머지 글은 그대로", () => {
    const b = { key: "k", title: "호우경보 발표", areas: "부산광역시, 울산광역시", body: "부산광역시 동부에 많은 비", statusText: null, preliminary: null, note: null } as unknown as WxBulletin;
    const { container } = render(<BulletinCard b={b} highlight={["부산광역시"]} />);
    const strongs = [...container.querySelectorAll("strong")].map((x) => x.textContent);
    expect(strongs.filter((t) => t === "부산광역시").length).toBeGreaterThanOrEqual(2);
    expect(container.textContent).toContain("부산광역시 동부에 많은 비");
    expect(strongs).not.toContain("울산광역시");
  });
});

describe("재난상황 조건 — 피해 현황 · 특보 단계(개발서버 a65bfea · b15d2bd)", () => {
  const open = (base: BaseRegion | null) => {
    const setCond = vi.fn();
    session.s = { cond: { base, conditions: undefined }, setCond };
    render(<CondModal onClose={() => {}} />);
    return setCond;
  };
  it("특보 단계 — 예비특보 · 주의보 · 경보", () => {
    open(BUSAN);
    const sel = screen.getByRole("combobox", { name: "특보 단계" }) as HTMLSelectElement;
    expect([...sel.options].map((o) => o.textContent)).toEqual(["선택하세요", "예비특보", "주의보", "경보"]);
  });
  it("「피해 현황 (선택 입력)」 — 전국이어도 입력할 수 있고, 기준시각 없이 조건에 실린다(기상·수문은 막힌다)", () => {
    const setCond = open(null);
    expect(screen.getByRole("heading", { name: "피해 현황 (선택 입력)" })).toBeTruthy();
    const rain = screen.getByRole("textbox", { name: "1시간 강우 값 (mm)" }) as HTMLInputElement;
    expect(rain.disabled).toBe(true);
    const casualty = screen.getByRole("textbox", { name: "인명피해 값 (명)" }) as HTMLInputElement;
    const damage = screen.getByRole("textbox", { name: "피해규모 값 (원)" }) as HTMLInputElement;
    expect(casualty.disabled).toBe(false);
    fireEvent.change(casualty, { target: { value: "3" } });
    fireEvent.change(damage, { target: { value: "150000000" } });
    fireEvent.click(screen.getByRole("button", { name: "적용" }));
    expect(setCond.mock.calls[0][0].conditions).toEqual([
      { item: "CASUALTY", label: "인명피해", value: 3, unit: "명" },
      { item: "PROPERTY_DAMAGE", label: "피해규모", value: 150000000, unit: "원" },
    ]);
  });
});

describe("AI 안내에 곁들이는 값(개발서버 AiModeModal b624f4d — FUN-UFR-203002 · 303010)", () => {
  it("정보 부족 · 근거 · 한눈 요약을 받은 것만 그린다", async () => {
    const view = viewOf([A2], [{ key: A2.id, message: "호우 안내" }]);
    view.guides[0] = {
      ...view.guides[0],
      infoGaps: ["현재 강우량 — 제공되지 않아 추정하지 않았습니다."],
      evidence: ["초량 제1지하차도", "EV-DMG-1"],
      summary: { groups: [{ group: "RISK_AREA", label: "위험·취약지역", count: 1, items: [{ object_id: "HZ-1", name: "범천2지구", category: "기타" }] }] } as never,
    };
    render(<Host demo={view} />);
    act(() => setOpenOut(true));
    await act(async () => {});
    const card = document.querySelector(".modal.aim .aimx-slide")!;
    expect(card.querySelector(".aimx-why")!.getAttribute("title")).toBe("근거 · 초량 제1지하차도, EV-DMG-1");
    expect(card.querySelector(".aimx-gaps")!.textContent).toBe("정보 부족현재 강우량 — 제공되지 않아 추정하지 않았습니다.");
    expect(card.querySelector(".sm-card .sm-table")!.textContent).toContain("범천2지구");
  });
  it("받지 않았으면 단추·줄·요약이 없다", async () => {
    render(<Host demo={viewOf([A2], [{ key: A2.id, message: "호우 안내" }])} />);
    act(() => setOpenOut(true));
    await act(async () => {});
    expect(document.querySelector(".aimx-why, .aimx-gaps, .aimx-slide .sm-card")).toBeNull();
  });
});
