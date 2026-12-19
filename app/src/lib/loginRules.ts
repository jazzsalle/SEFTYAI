/**
 * 로그인 입력 오류를 칸별로 알린다(KWCAG 2.2 7.3.1 오류 정정 · 개발서버 auth/loginRules).
 * 아이디·비밀번호가 «틀린» 경우는 다루지 않는다 — 어느 칸이 틀렸는지 알리면 계정이 있는지 드러나므로 폼 위 안내만 둔다(SCR-UNE-101001).
 * 개발서버 serverLoginFields(서버의 칸별 거절)는 없다 — 우리 로그인 API 는 칸별 거절을 내지 않는다.
 */
export interface LoginFieldErrors {
  userId?: string;
  password?: string;
}

/** 서버에 보내기 전에 빈 칸을 찾는다 */
export function emptyLoginFields(userId: string, password: string): LoginFieldErrors {
  const errors: LoginFieldErrors = {};
  if (!userId.trim()) errors.userId = "아이디를 입력하세요.";
  if (!password) errors.password = "비밀번호를 입력하세요.";
  return errors;
}

/** 로그인한 뒤 갈 곳 — 어느 주소에서 왔든 첫 화면(통합 탐색), 초기 비밀번호를 아직 안 바꿨으면 변경 화면(개발서버 afterLoginPath) */
export const afterLoginPath = (mustChangePw: boolean | undefined) => (mustChangePw ? "/password" : "/explore");
