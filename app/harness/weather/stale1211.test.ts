// 기상특보 묵은 정도를 서버 시계로 센다 — 개발서버 WeatherService.StaleOf · WarningStatus.StaleSeconds(ca38eb2 · FUN-UFR-104001).
// 띠·상세의 「기상청 HH:MM 갱신 · N분 지연」과 실패 때 「최종 갱신 HH:MM」에 쓰는 마지막 성공 시각(lastOkAt)
// npx vitest run harness/weather/stale1211
import { describe, expect, it, vi } from "vitest";

const kma = vi.hoisted(() => ({ ok: true, calls: 0 }));
vi.mock("@/lib/server/kma", () => ({
  fetchLiveAdvisories: async () => {
    kma.calls++;
    return { ok: kma.ok, message: kma.ok ? "" : "기상청 API 연결 실패", advisories: [], preliminary: [] };
  },
}));
vi.mock("@/lib/server/scenario", () => ({ scenarioGet: async () => null }));

import { liveWeather, staleOf } from "@/lib/server/weather";

describe("liveWeather — 마지막 성공 시각과 묵은 정도(서버 시계)", () => {
  it("모르면 null(0 이 아니다) · 초 단위 내림 · 음수 없음", () => {
    expect(staleOf(null, 1000)).toBeNull();
    expect(staleOf(1000, 1000 + 179_999)).toBe(179);
    expect(staleOf(5000, 1000)).toBe(0);
  });

  it("성공한 조회 시각을 기억하고, 실패가 이어져도 그때부터 센다 · 60초 캐시 안에서도 묵은 정도는 응답할 때마다 센다", async () => {
    const t0 = Date.UTC(2026, 11, 8, 0, 0, 0);
    kma.ok = true;
    const a = await liveWeather(t0);
    expect(a.status.ok).toBe(true);
    expect(a.status.lastOkAt).toBe(new Date(t0).toISOString());
    expect(a.status.staleSeconds).toBe(0);
    // 캐시 안(30초 뒤) — 기상청을 다시 부르지 않고 묵은 정도만 센다
    const calls = kma.calls;
    expect((await liveWeather(t0 + 30_000)).status.staleSeconds).toBe(30);
    expect(kma.calls).toBe(calls);
    // 기상청이 넘어졌다 — 조회 실패지만 마지막 성공 시각은 남는다
    kma.ok = false;
    const f = await liveWeather(t0 + 61_000);
    expect(f.status.ok).toBe(false);
    expect(f.status.lastOkAt).toBe(new Date(t0).toISOString());
    expect(f.status.staleSeconds).toBe(61);
    expect((await liveWeather(t0 + 5 * 60_000)).status.staleSeconds).toBe(300);
  });
});
