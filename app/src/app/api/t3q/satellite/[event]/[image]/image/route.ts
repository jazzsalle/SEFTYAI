import { t3qImage } from "@/lib/t3q/client";
import { fail, whoami } from "@/lib/server/who";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** T3Q 가 준 ID 그대로 — 영상 ID 에는 한글이 섞인다(SAT-DS-EVT-00055_라마53_0303_196-PRE). 점만으로 된 이름(..)은 막는다 */
const ID = /^(?!\.+$)[A-Za-z0-9_.\-가-힣]{1,120}$/;
/** 주소 칸은 %EB… 꼴로 남아 올 수 있다 — 풀지 못하면 형식 오류 */
const decoded = (v: string): string => {
  try {
    return decodeURIComponent(v);
  } catch {
    return "";
  }
};
const LAYERS = new Set(["sar", "label"]);

/**
 * GET /api/t3q/satellite/{사건}/{영상}/image?layer=sar|label — 재난 전·후 위성영상(T3Q-32) 이미지 중계(FUN-UFR-802001, 개발서버 babb7d3).
 * 메타의 items[].access.url · labels.url 은 T3Q 인증으로만 열려 브라우저가 직접 열 수 없다. layer 말고 다른 값은 넘기지 않는다.
 * 로그인·초기 비밀번호 검사는 /api/t3q/data 와 같고, 화면 표시용이라 브라우저에만 잠깐 둔다(근거 쪽 이미지 중계와 같음).
 */
export async function GET(req: Request, ctx: { params: Promise<{ event: string; image: string }> }) {
  const who = await whoami(req);
  if (!who) return fail(401, "로그인이 필요합니다.");
  if (who.mustChangePw) return fail(403, "초기 비밀번호를 먼저 바꿔 주세요.");
  const raw = await ctx.params;
  const event = decoded(raw.event);
  const image = decoded(raw.image);
  if (!ID.test(event) || !ID.test(image)) return fail(400, "ID 형식이 맞지 않습니다.");
  const layer = new URL(req.url).searchParams.get("layer");
  if (layer !== null && !LAYERS.has(layer)) return fail(400, "지원하지 않는 영상 종류입니다.");
  const r = await t3qImage(`/events/${encodeURIComponent(event)}/satellite-images/${encodeURIComponent(image)}/image${layer ? `?layer=${layer}` : ""}`);
  if (!r.bytes || !r.type) return fail(r.http === 403 || r.http === 404 || r.http === 410 ? r.http : 502, "위성영상을 불러오지 못했습니다.", { code: r.code });
  return new Response(r.bytes, { status: 200, headers: { "content-type": r.type, "cache-control": "private, max-age=600", "x-content-type-options": "nosniff" } });
}
