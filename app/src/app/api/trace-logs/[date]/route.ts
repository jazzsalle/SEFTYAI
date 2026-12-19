import { errText, requireOperator } from "@/lib/server/admin";
import { traceLogRead } from "@/lib/server/traceLog";
import { fail, json } from "@/lib/server/who";

export const dynamic = "force-dynamic";

/** GET /api/trace-logs/{YYYYMMDD} — 하루치 추적로그(읽기 전용 · 운영자 전용) */
export async function GET(req: Request, ctx: { params: Promise<{ date: string }> }) {
  const g = await requireOperator(req);
  if (g.res) return g.res;
  try {
    const log = await traceLogRead((await ctx.params).date);
    return log ? json(log) : fail(404, "로그 파일이 없습니다.");
  } catch (e) {
    console.error("[trace-logs]", errText(e));
    return fail(500, "로그 파일을 불러오지 못했습니다.");
  }
}
