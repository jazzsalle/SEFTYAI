import { AdminLookupError, emdShapes } from "@/lib/server/vworldAdmin";
import { fail, json, needPwChange, whoami } from "@/lib/server/who";

export const dynamic = "force-dynamic";

/**
 * GET /api/map/emd?sgg=47230 — 시·군·구 안 읍·면·동 경계(브이월드 LT_C_ADEMD_INFO, 경위도).
 * 「비가 이만큼 오면」이 기준지역이 읍·면·동일 때 지도를 그 경계로 맞춘다. 브이월드 키는 서버에만 둔다
 */
export async function GET(req: Request) {
  const who = await whoami(req);
  if (!who) return fail(401, "로그인이 필요합니다.");
  if (who.mustChangePw) return needPwChange();
  const sgg = new URL(req.url).searchParams.get("sgg") ?? "";
  try {
    return json({ sgg, items: await emdShapes(sgg) });
  } catch (e) {
    if (e instanceof AdminLookupError) return fail(e.message.includes("올바르지") ? 400 : 502, e.message);
    return fail(502, "행정경계를 받지 못했습니다.");
  }
}
