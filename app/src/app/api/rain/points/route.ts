import { fail, json, whoami } from "@/lib/server/who";
import { parseBaseWire } from "@/lib/baseRegion";
import { t3qData } from "@/lib/server/demoMode";
import { getRainPoints, RainPath } from "@/lib/server/rainPoints";
import type { RainPointsResult } from "@/lib/rainTypes";

export const dynamic = "force-dynamic";
/** 처음 조회는 T3Q-37 을 종류·쪽마다 불러 10~20초 걸린다(영천시 14번, 4개씩 — 개발서버 실측). 같은 지역은 10분 들고 있는다 */
export const maxDuration = 60;

/**
 * POST /api/rain/points {base} — 「비가 이만큼 오면」 기준지역 안 과거 호우 피해·119 신고 지점과 그때 내린 비
 * (FUN-UFR-706001 · 개발서버 RainController /api/rain/points). 화면은 지금 고른 기준지역만 보낸다(질문 글 없음).
 * T3Q 토큰은 서버에만 있으므로 T3Q-37 도 서버가 부른다(lib/server/rainPoints — 종류·쪽 넘기기, 호우만, 지도 점으로 묶기).
 * 늘 200 으로 답하고 status 로 가른다: SUCCESS · NO_RESULT · NO_REGION(전국) · REGION_TOO_WIDE(시·도) · FAILED.
 * 기준지역 꼴이 틀리면 400(조작된 요청).
 */
export async function POST(req: Request) {
  const who = await whoami(req);
  if (!who) return fail(401, "로그인이 필요합니다.");
  if (who.mustChangePw) return fail(403, "초기 비밀번호를 먼저 바꿔 주세요.");
  const b = (await req.json().catch(() => null)) as { base?: unknown } | null;
  // 전국(기준지역 없음) — T3Q 를 부르지 않는다
  if (b?.base == null) return json({ status: "NO_REGION", region: null, points: [], stations: [], unplaced: 0, truncated: false } satisfies RainPointsResult);
  const base = parseBaseWire(b.base);
  if (!base) return fail(400, "기준지역이 올바르지 않습니다.");
  // 시연 모드 동안 대상 계정만 응답을 들고 있는다(R52·R52-1 — lib/server/demoMode)
  return json(await getRainPoints(base, (body) => t3qData(who.id, "POST", RainPath, body, { timeoutMs: 30_000 })));
}
