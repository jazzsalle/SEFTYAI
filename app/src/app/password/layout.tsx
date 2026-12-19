import type { Metadata } from "next";

// 앱 틀(AppShell) 밖 화면 — 첫 그림부터 탭 제목이 맞게 서버에서도 준다(화면이 붙자마자 단 제목은 루트 제목이 나중에 덮는다). 글은 lib/pageTitle 과 같다
export const metadata: Metadata = { title: "비밀번호 변경 | 재난안전 AI데이터 활용 서비스" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
