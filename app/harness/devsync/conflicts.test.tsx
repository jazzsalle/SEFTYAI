// @vitest-environment jsdom
// 예전 결정과 부딪히던 넷을 개발서버(kjw 998facb)대로(R57) — 질문 칸(통합 대기열 뒤로 잠그지 않음 — 7405094) · 남은 시간·[시간 연장] · (작업 8분은 harness/jobs) · 누리집 띠.
// npx vitest run harness/devsync
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { askActivityOf, countRunning } from "@/lib/askLock";
import { formatLeft, SessionCountdown } from "@/components/account/SessionCountdown";
import GovMasthead from "@/components/GovMasthead";

vi.mock("@/lib/session", () => ({ useSession: () => ({ cond: { base: null, region: "national" }, setCond: () => {}, toast: () => {} }) }));
vi.mock("@/lib/briefing", () => ({ useBriefItems: () => [] }));
vi.mock("@/components/explore/CondModal", () => ({ default: () => null, useClearMeasuresOnNation: () => {} }));
vi.mock("@/components/briefing/BriefingSettingsModal", () => ({ openBriefingSettings: () => {} }));

afterEach(cleanup);

describe("질문 칸은 막지 않는다(개발서버 7405094 통합 대기열 — 전의 askLocked 없앰)", () => {
  const st: Record<string, string> = { a: "RUNNING", b: "QUEUED", c: "SUBMITTED", d: "RUNNING", e: "DONE", f: "FAILED" };
  const of = (id: string) => st[id];

  it("도는 질문 수를 개별·브리핑 따로 센다 — 끝난 것·접수 실패·상태를 모르는 턴·[중단]을 받아들인 작업은 세지 않는다", () => {
    const three = [{ jobId: "a" }, { jobId: "b" }, { jobId: "c" }, { jobId: "e" }, { jobId: "f" }, { jobId: "zz" }, { jobId: "", error: "접수 실패" }];
    const n3 = countRunning(three, of);
    expect(n3).toEqual({ single: 3, briefing: 0 });
    expect(askActivityOf(n3)).toEqual({ running: true, briefingRunning: false });
    expect(countRunning(three, of, (id) => id === "a")).toEqual({ single: 2, briefing: 0 });
    const g = { id: "b1", no: 1, total: 4, title: "현재 상황 브리핑" };
    const brief = countRunning([{ jobId: "d", group: g }, { jobId: "e", group: g }], of);
    expect(brief).toEqual({ single: 0, briefing: 1 });
    expect(askActivityOf(brief)).toEqual({ running: false, briefingRunning: true });
    expect(askActivityOf(countRunning([{ jobId: "e", group: g }, { jobId: "f", group: g }], of))).toEqual({ running: false, briefingRunning: false });
  });

  it("질문 칸·[질의]·[브리핑 세트]는 잠그지 않는다 — 단추는 늘 「질의」, 안내 글은 「질문을 입력하세요.」만", async () => {
    const { default: Composer } = await import("@/components/explore/Composer");
    render(<Composer onAsk={async () => {}} onBriefing={() => {}} onLibrary={() => {}} />);
    const box = screen.getByPlaceholderText("질문을 입력하세요.") as HTMLTextAreaElement;
    expect(box.disabled).toBe(false);
    expect(screen.queryByText(/다른 질문도 이어서 보낼 수 있습니다/)).toBeNull();
    expect(screen.getByRole("button", { name: "질의" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "질의 중…" })).toBeNull();
    expect((screen.getByRole("button", { name: "브리핑 세트" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("AI 모드 참조대상 태그 「기상특보 적용중」 — 툴팁에 적용 중인 특보, × 로 푼다(개발서버 QueryBox aiTag)", async () => {
    const { default: Composer } = await import("@/components/explore/Composer");
    const onDrop = vi.fn();
    const w = { warningKey: "k1", kind: "호우", level: "경보", areaName: "부산", effectiveDe: "2026-12-11T05:00:00.000Z", changeType: null };
    const { rerender } = render(<Composer onAsk={async () => {}} onBriefing={() => {}} onLibrary={() => {}} aiTag={[w]} onDropAiTag={onDrop} />);
    expect(screen.getByText("참조대상")).toBeTruthy();
    const tag = screen.getByText("기상특보 적용중", { exact: false });
    expect(tag.getAttribute("title")?.split("\n")[0]).toBe("적용 중인 특보 1건");
    fireEvent.click(screen.getByRole("button", { name: "기상특보 적용중 참조 해제" }));
    expect(onDrop).toHaveBeenCalledTimes(1);
    // 특보가 없으면 태그 줄을 내지 않는다
    rerender(<Composer onAsk={async () => {}} onBriefing={() => {}} onLibrary={() => {}} aiTag={[]} />);
    expect(screen.queryByText("기상특보 적용중", { exact: false })).toBeNull();
  });
});

describe("로그아웃까지 남은 시간·[시간 연장](개발서버 UserMenu SessionCountdown)", () => {
  it("한 시간 넘게 남으면 H:MM:SS, 그 밖은 MM:SS(개발서버 format)", () => {
    expect(formatLeft(240 * 60_000)).toBe("4:00:00");
    expect(formatLeft(239 * 60_000 + 59_000)).toBe("3:59:59");
    expect(formatLeft(59 * 60_000 + 5_000)).toBe("59:05");
    expect(formatLeft(0)).toBe("00:00");
  });

  it("남은 시간·「N분 남음」(보조기기)·[시간 연장] → 「연장 중…」", async () => {
    let done: (v: boolean) => void = () => {};
    const onExtend = vi.fn(() => new Promise<boolean>((r) => (done = r)));
    render(<SessionCountdown expiresAt={Date.now() + 90 * 60_000 - 500} onExtend={onExtend} />);
    expect(screen.getByText("로그아웃까지 남은 시간")).toBeTruthy();
    expect(screen.getByText("90분 남음")).toBeTruthy();
    expect(screen.getByText(/^1:29:5\d$/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "시간 연장" }));
    expect(onExtend).toHaveBeenCalledTimes(1);
    expect((screen.getByRole("button", { name: "연장 중…" }) as HTMLButtonElement).disabled).toBe(true);
    done(true);
    expect(await screen.findByRole("button", { name: "시간 연장" })).toBeTruthy();
  });

  it("끝나는 시각을 모르면 그리지 않는다", () => {
    const { container } = render(<SessionCountdown expiresAt={null} onExtend={async () => true} />);
    expect(container.textContent).toBe("");
  });
});

describe("공식 누리집 띠(개발서버 GovHeader masthead)", () => {
  it("글자 그대로", () => {
    render(<GovMasthead />);
    expect(screen.getByText("이 누리집은 대한민국 공식 전자정부 누리집입니다.")).toBeTruthy();
  });
});
