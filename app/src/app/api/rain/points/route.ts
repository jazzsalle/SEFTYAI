import { fail, json, whoami } from "@/lib/server/who";
import { parseBaseWire } from "@/lib/baseRegion";
import { rainPointsFor } from "@/lib/server/rainSample";

export const dynamic = "force-dynamic";

/**
 * POST /api/rain/points {base} — 「비가 이만큼 오면」 기준지역 안 과거 호우 피해·119 신고 지점과 그때 내린 비.
 * base = 화면 기준지역(condition.base 와 같은 꼴, 시·도·시·군·구·읍·면·동 하나). 전국은 받지 않는다(화면이 먼저 안내).
 * T3Q 지점 목록 API(검토 요청 R-01, 가칭 T3Q-37) 회신 전까지는 영천 샘플(lib/server/rainSample) — 회신 뒤 이 자리에서 T3Q 를 부른다.
 * 응답 status: SUCCESS(지점 있음) · NO_RESULT(이 지역 자료 없음). 받지 못하면 HTTP 오류.
 */
export async function POST(req: Request) {
  const who = await whoami(req);
  if (!who) return fail(401, "로그인이 필요합니다.");
  if (who.mustChangePw) return fail(403, "초기 비밀번호를 먼저 바꿔 주세요.");
  const b = (await req.json().catch(() => null)) as { base?: unknown } | null;
  const base = parseBaseWire(b?.base);
  if (!base) return fail(400, "기준지역이 올바르지 않습니다.");
  return json(rainPointsFor(base));
}
