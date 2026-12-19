// @vitest-environment jsdom
// 만료 1분 전 창 · 로그인 빈 칸 · 답변 표 제목(개발서버 b624f4d) — npx vitest run harness/devsync/sync1218sec.render
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AnswerMarkdown, mdPlainText } from "@/components/answer/Markdown";

const ses = vi.hoisted(() => ({ now: {} as Record<string, unknown> }));
vi.mock("@/lib/session", () => ({ useSession: () => ses.now }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
beforeEach(() => {
  ses.now = { ready: true, account: { id: "busan" }, expiresAt: Date.now() + 30_000, renew: vi.fn(async () => true), logout: vi.fn(async () => {}), login: vi.fn(), sessionExpired: false, sessionTaken: false };
});
afterEach(cleanup);

it("만료 1분 안이면 창이 뜨고 [시간 연장]이 세션을 늘린다", async () => {
  const { SessionExpiryModal } = await import("@/components/account/SessionExpiryModal");
  render(<SessionExpiryModal />);
  expect(screen.getByRole("dialog", { name: "활동이 없어 곧 로그아웃됩니다." }).textContent).toMatch(/남은 시간00:(30|29)/);
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "시간 연장" }));
  fireEvent.click(screen.getByRole("button", { name: "시간 연장" }));
  expect(ses.now.renew).toHaveBeenCalledTimes(1);
});
it("1분 넘게 남았거나 이미 끝난 접속이면 뜨지 않는다", async () => {
  const { SessionExpiryModal } = await import("@/components/account/SessionExpiryModal");
  const base = ses.now;
  for (const over of [{ expiresAt: Date.now() + 120_000 }, { sessionExpired: true }, { sessionTaken: true }, { account: null }, { expiresAt: null }]) {
    ses.now = { ...base, ...over };
    render(<SessionExpiryModal />);
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();
  }
});
it("로그인 빈 칸은 보내지 않고 칸 아래에 알리며 첫 빈 칸으로 간다", async () => {
  ses.now = { ...ses.now, account: null };
  const Login = (await import("@/app/login/page")).default;
  const { container } = render(<Login />);
  const id = container.querySelector<HTMLInputElement>("#lgn-id")!, pw = container.querySelector<HTMLInputElement>("#lgn-pw")!;
  fireEvent.submit(container.querySelector("form")!);
  expect(ses.now.login).not.toHaveBeenCalled();
  expect(container.textContent).toContain("아이디를 입력하세요.");
  expect(container.textContent).toContain("비밀번호를 입력하세요.");
  expect(document.activeElement).toBe(id);
  fireEvent.change(id, { target: { value: "busan" } });
  expect(container.textContent).not.toContain("아이디를 입력하세요.");
  fireEvent.submit(container.querySelector("form")!);
  expect(document.activeElement).toBe(pw);
});
it("답변 표에 머리글로 만든 제목을 달고, 빈 머리글을 알리며, 복사에는 넣지 않는다", () => {
  const { container } = render(<AnswerMarkdown text={"| 지구 | 등급 | |\n|---|---|---|\n| 초량 | 가 | 1 |"} refs={[]} />);
  expect(container.querySelector("caption")!.textContent).toBe("지구, 등급 표");
  expect(container.querySelectorAll("th")[2].textContent).toBe("항목 없음");
  const plain = mdPlainText(container.querySelector(".md")!);
  expect(plain).toContain("초량");
  expect(plain).not.toMatch(/항목 없음|등급 표/);
});
