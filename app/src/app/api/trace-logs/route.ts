import { errText, requireOperator } from "@/lib/server/admin";
import { traceLogDays } from "@/lib/server/traceLog";
import { fail, json } from "@/lib/server/who";

export const dynamic = "force-dynamic";

/** GET /api/trace-logs — 추적로그가 있는 날짜 목록(최근 30일 · 운영자 전용, 개발서버 TraceLogController) */
export async function GET(req: Request) {
  const g = await requireOperator(req);
  if (g.res) return g.res;
  try {
    return json(await traceLogDays());
  } catch (e) {
    console.error("[trace-logs]", errText(e));
    return fail(500, "로그 파일 목록을 불러오지 못했습니다.");
  }
}
