import "server-only";
import type { Account } from "../config";
import { WeatherResponse } from "../contract/agent";
import { scenarioWeather } from "../scenario";
import { fetchLiveAdvisories } from "./kma";
import { scenarioGet } from "./scenario";

/** 서버 캐시 60초 — 탭·사용자가 많아도 기상청은 1분에 한 번만 부른다(설계 §7) */
let cache: { at: number; body: WeatherResponse } | null = null;
/** 마지막으로 기상청 조회에 성공한 시각(epoch ms) — 조회가 실패해도 남겨 「최종 갱신」·「N분 지연」을 센다(개발서버 lastSuccess.LastSeenDe) */
let lastOk: number | null = null;

/** 마지막 성공 조회가 몇 초 묵었는지 — 서버 시계로 센다. 모르면 null(0 으로 적으면 「방금 받았다」가 된다 — 개발서버 WeatherService.StaleOf) */
export function staleOf(updated: number | null, now: number): number | null {
  return updated === null ? null : Math.max(0, Math.floor((now - updated) / 1000));
}

/** 기상청 기상특보 실시간 (R6) — 모든 계정이 같은 값. 묵은 정도는 캐시와 무관하게 응답할 때마다 센다 */
export async function liveWeather(now = Date.now()): Promise<WeatherResponse> {
  if (!cache || now - cache.at > 60_000) {
    const live = await fetchLiveAdvisories();
    if (live.ok) lastOk = now;
    cache = {
      at: now,
      body: WeatherResponse.parse({
        mode: "live",
        status: { ok: live.ok, fetchedAt: new Date(now).toISOString(), message: live.message, ...(lastOk !== null ? { lastOkAt: new Date(lastOk).toISOString() } : {}) },
        advisories: live.advisories,
        preliminary: live.preliminary,
        ...(live.statusAt ? { statusAt: live.statusAt } : {}),
      }),
    };
  }
  return { ...cache.body, status: { ...cache.body.status, staleSeconds: staleOf(lastOk, now) } };
}

/**
 * 이 계정 화면이 받는 특보 — 기상청 실시간. 시연 시나리오를 켠 동안의 시연 계정(R45: 시연 계정 · 켜짐 · 끝나는 시각 전 · 그 지역 켬, 서버에서 판단)은
 * 기상청을 부르지 않고 시나리오 특보만(예비특보 없음 · 조회 시각 = 지금, 특보 발표 시각 = 켠 시각 · realtimeCut — lib/scenario scenarioWeather).
 * /api/weather 가 쓴다
 */
export async function weatherFor(acc: Account): Promise<WeatherResponse> {
  return scenarioWeather(await scenarioGet(), acc.id) ?? (await liveWeather());
}
