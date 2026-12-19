/**
 * 원문이 비워 둔 머리글 칸에 넣는 글 — 화면에는 보이지 않고 보조기술만 읽는다(KWCAG 2.2 5.3.1 · 개발서버 shared/components/BlankHead).
 * data-blank 가 붙은 칸은 표 제목을 만들 때와 복사할 때 건너뛴다(lib/tableCaption).
 */
export function BlankHead() {
  return <span className="sr-only" data-blank="">항목 없음</span>;
}
