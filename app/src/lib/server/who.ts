import "server-only";
import type { Account } from "../config";
import { sessionAccount } from "./auth";
import { hasDb } from "./db";

/** 요청한 계정 — 로그인 세션(서명 쿠키 sa_sid → sa_sessions)으로 찾는다 (R7). 화면이 보내는 헤더는 믿지 않는다 */
export async function whoami(req: Request): Promise<Account | null> {
  if (!hasDb()) return null;
  return sessionAccount(req);
}

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
export const fail = (status: number, error: string, extra?: Record<string, unknown>) => json({ error, ...extra }, status);

/** 초기(발급) 비밀번호를 바꾸기 전에는 서버도 다른 일을 해 주지 않는다(SCR-UNE-101002 · 개발서버 PasswordChangeRequiredMiddleware). /api/auth/* 만 열려 있다 */
export const PW_CHANGE_REQUIRED = "AUTH_PASSWORD_CHANGE_REQUIRED";
export const needPwChange = () => fail(403, "초기 비밀번호를 변경한 뒤 이용할 수 있습니다.", { code: PW_CHANGE_REQUIRED });
