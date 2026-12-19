/** 추적로그 조회 화면(/logview, FUN-UFR-907003)의 순수 함수와 자료 모양 — 개발서버 traceLogView */
export interface TraceLogDay { /** YYYYMMDD(한국 시각) */ date: string; count: number }
export interface TraceLogContent extends TraceLogDay { /** 기록이 많아 뒷부분만 */ truncated: boolean; content: string }

/** 20261217 → 2026-12-17 */
export const dateLabel = (date: string) => (/^\d{8}$/.test(date) ? `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}` : date);
export const countLabel = (n: number) => `${n.toLocaleString("ko-KR")}건`;
