import { fail, json, whoami } from "@/lib/server/who";
import { t3qData } from "@/lib/server/demoMode";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * GET /api/rain/fire?event={T3Q 사건 ID}&sgg={시·군·구 5자리} — 그 사건에 이어진 119 신고(T3Q-33) 가운데 그 시·군·구 것만.
 * T3Q-33 은 지역 거르기가 없고 한 번에 100건까지라(2024.7. 사건 1,102건) 우리 서버가 끝까지 받아 법정동 코드 앞자리로 고른다.
 * 칸은 받은 그대로(고치지 않음). 같은 사건·시·군·구는 한 시간 들고 있는다.
 */
const EVENT = /^[A-Za-z0-9_.\-]{1,80}$/;
const SIZE = 100;
const MAX_PAGES = 30;
const TTL_MS = 3600_000;

interface FirePage { status?: string; result?: { event_master_id?: string; total_count?: number; items?: { admin_code?: string | null }[] } | null }
const cache = new Map<string, { at: number; body: unknown }>();

export async function GET(req: Request) {
  const who = await whoami(req);
  if (!who) return fail(401, "로그인이 필요합니다.");
  if (who.mustChangePw) return fail(403, "초기 비밀번호를 먼저 바꿔 주세요.");
  const q = new URL(req.url).searchParams;
  const event = q.get("event") ?? "";
  const sgg = q.get("sgg") ?? "";
  if (!EVENT.test(event) || !/^\d{5}$/.test(sgg)) return fail(400, "조회 조건이 올바르지 않습니다.");
  const ck = `${event}|${sgg}`;
  const hit = cache.get(ck);
  if (hit && Date.now() - hit.at < TTL_MS) return json(hit.body);

  const path = (n: number) => `/events/${encodeURIComponent(event)}/fire-reports?page=${n}&size=${SIZE}`;
  const first = await t3qData<FirePage>(who.id, "GET", path(1));
  const env = first.body;
  if (!first.envelope || !env) return fail(502, first.error ?? "119 신고를 불러오지 못했습니다.");
  if (env.status !== "SUCCESS") return json({ status: env.status ?? null, event, items: [] });
  const total = Number(env.result?.total_count ?? 0);
  const pages = Math.min(MAX_PAGES, Math.ceil(total / SIZE));
  const items = [...(env.result?.items ?? [])];
  // 나머지 쪽 — 넷씩 함께
  for (let n = 2; n <= pages; n += 4) {
    const batch = await Promise.all([n, n + 1, n + 2, n + 3].filter((k) => k <= pages).map((k) => t3qData<FirePage>(who.id, "GET", path(k))));
    for (const r of batch) {
      if (!r.envelope || r.body?.status !== "SUCCESS") return fail(502, r.error ?? "119 신고를 끝까지 불러오지 못했습니다.");
      items.push(...(r.body.result?.items ?? []));
    }
  }
  const body = {
    status: "SUCCESS",
    event: env.result?.event_master_id ?? event,
    total,
    items: items.filter((i) => String(i.admin_code ?? "").startsWith(sgg)),
  };
  cache.set(ck, { at: Date.now(), body });
  return json(body);
}
