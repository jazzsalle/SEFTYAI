// 위성영상 이미지 중계(개발서버 babb7d3 SatelliteImageRelayTests 뜻) — 로그인·ID·layer 검사, 한글 ID 인코딩, 메타 조회 query 거름.
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  who: null as Record<string, unknown> | null,
  paths: [] as string[],
  img: {} as Record<string, unknown>,
}));
vi.mock("@/lib/server/who", async (orig) => ({ ...(await orig<object>()), whoami: async () => h.who }));
vi.mock("@/lib/t3q/client", async (orig) => ({
  ...(await orig<object>()),
  t3qImage: async (p: string) => (h.paths.push(p), h.img),
  t3qFetch: async (p: string | { path: string }) => (h.paths.push(typeof p === "string" ? p : p.path), { http: 200, ms: 1, envelope: { status: "SUCCESS", result: {} } }),
}));
import { GET } from "@/app/api/t3q/satellite/[event]/[image]/image/route";

const EV = "T10107-20220805-0001";
const IMG = "SAT-DS-EVT-00055_라마53_0303_196-PRE";
const get = (event: string, image: string, qs = "") =>
  GET(new Request(`http://x/api/t3q/satellite/e/i/image${qs}`), { params: Promise.resolve({ event, image }) });

beforeEach(() => {
  h.who = { id: "u", mustChangePw: false };
  h.paths.length = 0;
  h.img = { bytes: new Uint8Array([1, 2]).buffer, type: "image/png", http: 200 };
});

describe("GET /api/t3q/satellite/{사건}/{영상}/image", () => {
  it("로그인하지 않았거나 초기 비밀번호면 T3Q 에 묻지 않는다", async () => {
    h.who = null;
    expect((await get(EV, IMG)).status).toBe(401);
    h.who = { id: "u", mustChangePw: true };
    expect((await get(EV, IMG)).status).toBe(403);
    expect(h.paths).toEqual([]);
  });
  it("한글 ID 는 인코딩해 넘기고(주소에 인코딩된 채 와도 같다), layer 만 통과한다", async () => {
    const want = `/events/${EV}/satellite-images/${encodeURIComponent(IMG)}/image`;
    const r = await get(EV, IMG, "?layer=label&token=x");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("image/png");
    expect(r.headers.get("cache-control")).toContain("private");
    await get(EV, encodeURIComponent(IMG));
    expect(h.paths).toEqual([`${want}?layer=label`, want]);
  });
  it("경로를 벗어나는 ID·모르는 layer 는 막는다", async () => {
    for (const id of ["..", "a/b", "a%2Fb", "%E0%A4%A", "a?b"]) expect((await get(EV, id)).status).toBe(400);
    expect((await get("..", IMG)).status).toBe(400);
    expect((await get(EV, IMG, "?layer=raw")).status).toBe(400);
    expect(h.paths).toEqual([]);
  });
  it("T3Q 가 막은 것(403·404·410)은 그대로, 그 밖의 실패는 502", async () => {
    h.img = { bytes: null, type: null, http: 404 };
    expect((await get(EV, IMG)).status).toBe(404);
    h.img = { bytes: null, type: null, http: 500 };
    expect((await get(EV, IMG)).status).toBe(502);
  });
});
