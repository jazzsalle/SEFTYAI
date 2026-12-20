import { fail, json, needPwChange, whoami } from "@/lib/server/who";
import { t3qData } from "@/lib/server/demoMode";
import { t3qSimilarAll } from "@/lib/server/similarAll";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * POST /api/t3q/data {api, id?, body?, query?} — T3Q Data API 프록시 (화이트리스트). 봉투는 그대로 돌려준다(R0).
 * 상세 패널(사건·위험객체·하천·계획)과 목록 조회용. ID 는 T3Q 가 준 값을 그대로 쓴다(파싱 금지).
 * 시연 모드를 켠 동안 대상 계정만 응답을 들고 있는다(R52·R52-1 — lib/server/demoMode). 평소·대상 아닌 계정은 늘 새로 받는다
 */
const ID = /^[A-Za-z0-9_.\-가-힣]{1,80}$/;
const ROUTES: Record<string, (id?: string) => { method: "GET" | "POST"; path: string } | null> = {
  "T3Q-04": () => ({ method: "POST", path: "/similar-events/search" }),
  "T3Q-05": () => ({ method: "POST", path: "/risk-knowledge/search" }),
  "T3Q-06": () => ({ method: "POST", path: "/plans/search" }),
  "T3Q-10": (id) => (id ? { method: "GET", path: `/events/${id}` } : null),
  "T3Q-11": (id) => (id ? { method: "POST", path: `/events/${id}/similarity` } : null),
  "T3Q-12": (id) => (id ? { method: "GET", path: `/events/${id}/timeline` } : null),
  "T3Q-13": (id) => (id ? { method: "GET", path: `/events/${id}/damage-response` } : null),
  // 중대본·상황보고서 요약 — 사건 상세 「보고서·근거」(개발서버 similarApi.reports · FUN-UFR-503001, query size=50)
  "T3Q-13-reports": (id) => (id ? { method: "GET", path: `/events/${id}/reports` } : null),
  "T3Q-15": (id) => (id ? { method: "GET", path: `/risk-objects/${id}` } : null),
  "T3Q-16": (id) => (id ? { method: "GET", path: `/rivers/${id}/plan-knowledge` } : null),
  "T3Q-17": (id) => (id ? { method: "GET", path: `/plans/${id}` } : null),
  "T3Q-18": () => ({ method: "POST", path: "/kg/query" }),
  "T3Q-19": () => ({ method: "POST", path: "/evidence/search" }),
  "T3Q-30": () => ({ method: "POST", path: "/flood-traces/search" }),
  // 재난 전·후 위성영상 메타 — 지도 사건 띠 [위성영상 보기](개발서버 3b72720 · babb7d3 · 1863c5d, FUN-UFR-802001~802004). 영상 이미지는 /api/t3q/satellite/{사건}/{영상}/image
  "T3Q-32": (id) => (id ? { method: "GET", path: `/events/${id}/satellite-images` } : null),
  // 하천범람·도시침수지도 속성 — 「비가 이만큼 오면」 [홍수위험지도 보기](도형은 EXT-01)
  "T3Q-36": () => ({ method: "POST", path: "/flood-maps/search" }),
  // 관측소 강우 극값(query station_ids · region_admin_code) — 「비가 이만큼 오면」 점 카드 ③. 보유 자료 안의 최댓값(기상청 공식 극값 아님)
  "T3Q-38": () => ({ method: "GET", path: "/weather-stations/rain-extremes" }),
};
/** 조회마다 넘길 수 있는 query — 적힌 조회만 거른다(개발서버 T3QRoutes 의 허용 목록) */
const QUERY_KEYS: Record<string, readonly string[]> = { "T3Q-32": ["phases", "page", "size"] };

export async function POST(req: Request) {
  const who = await whoami(req);
  if (!who) return fail(401, "로그인이 필요합니다.");
  if (who.mustChangePw) return needPwChange();
  const b = (await req.json().catch(() => null)) as { api?: string; id?: string; body?: unknown; query?: Record<string, string> } | null;
  const route = b?.api ? ROUTES[b.api] : undefined;
  if (!route) return fail(400, "지원하지 않는 조회입니다.");
  if (b!.id && !ID.test(b!.id)) return fail(400, "ID 형식이 맞지 않습니다.");
  const r = route(b!.id ? encodeURIComponent(b!.id) : undefined);
  if (!r) return fail(400, "ID 가 필요합니다.");
  const allowed = QUERY_KEYS[b!.api!];
  const query = b!.query && allowed ? Object.fromEntries(Object.entries(b!.query).filter(([k]) => allowed.includes(k))) : b!.query;
  const qs = query && Object.keys(query).length > 0 ? "?" + new URLSearchParams(query).toString() : "";
  // 유사사례는 total_count 만큼 100건씩 이어받아 한 봉투로(개발서버 similarApi.search, R63)
  const res = b!.api === "T3Q-04" ? await t3qSimilarAll(who.id, r.path + qs, b!.body) : await t3qData(who.id, r.method, r.path + qs, r.method === "POST" ? (b!.body ?? {}) : undefined);
  if (!res.envelope) return fail(502, res.error ?? "정보를 불러오지 못했습니다.", { http: res.http });
  return json({ api: b!.api, http: res.http, ms: res.ms, envelope: res.body });
}

