import "server-only";
import { createHash } from "node:crypto";
import { db, ensureSchema } from "./db";
import { fail } from "./who";

/**
 * 1분 요청 횟수 제한 — 개발서버 RequestLimits(FixedWindow 1분, 로그인은 IP 마다 20 · 질의는 사용자마다 30, 넘으면 429 RATE_LIMITED + Retry-After).
 * 다른 점: 개발서버는 서버 한 대의 메모리로 세지만 우리는 요청마다 다른 인스턴스가 받을 수 있어 DB 한 행(sa_rate)으로 센다.
 * 키는 해시로만 남긴다(IP 를 그대로 저장하지 않는다). 세다가 DB 오류가 나면 막지 않는다 — 제한 때문에 로그인·질의가 멎지 않게.
 * 환경변수 RATE_LOGIN_PER_MINUTE · RATE_QUERY_PER_MINUTE 로 바꾸고, 0 이하면 끈다.
 */
export const RATE_LIMITED = "RATE_LIMITED";
const DEFAULTS = { login: 20, query: 30 } as const;
export type RatePolicy = keyof typeof DEFAULTS;
const ENV: Record<RatePolicy, string> = { login: "RATE_LOGIN_PER_MINUTE", query: "RATE_QUERY_PER_MINUTE" };

export function rateLimitOf(policy: RatePolicy): number {
  const v = process.env[ENV[policy]]?.trim();
  return v && Number.isInteger(Number(v)) ? Number(v) : DEFAULTS[policy];
}

/** 접속자 IP — Vercel 이 덮어써 주는 머리글(밖에서 꾸며 넣지 못한다). 없으면(로컬) null */
export const clientIp = (req: Request): string | null =>
  req.headers.get("x-real-ip")?.trim() || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;

/** 한 번 세고, 넘었으면 429 응답. 아니면 null */
export async function overLimit(policy: RatePolicy, who: string | null): Promise<Response | null> {
  const limit = rateLimitOf(policy);
  if (limit <= 0 || !who) return null;
  try {
    await ensureSchema();
    const key = `${policy}:${createHash("sha256").update(who).digest("hex").slice(0, 32)}`;
    // 창은 첫 요청부터 1분. 한 문장이라 동시에 와도 빠짐없이 센다
    const [r] = (await db().query(
      `insert into sa_rate as r (key, started_at, n) values ($1, now(), 1)
       on conflict (key) do update set
         n = case when r.started_at <= now() - interval '1 minute' then 1 else r.n + 1 end,
         started_at = case when r.started_at <= now() - interval '1 minute' then now() else r.started_at end
       returning n, greatest(1, ceil(extract(epoch from started_at + interval '1 minute' - now())))::int as wait`,
      [key],
    )) as { n: number; wait: number }[];
    if (!r || r.n <= limit) return null;
    const res = fail(429, "요청이 너무 많습니다. 잠시 후 다시 시도해 주십시오.", { code: RATE_LIMITED });
    res.headers.set("retry-after", String(r.wait));
    return res;
  } catch (e) {
    console.error("[rate]", policy, (e as Error).message);
    return null;
  }
}
