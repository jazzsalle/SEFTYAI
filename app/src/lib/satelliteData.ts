/**
 * T3Q-32 위성영상 조회(FUN-UFR-802001~802004) — 개발서버 features/satellite/api/satelliteApi(1863c5d) 이식.
 * T3Q-32 에는 지역·범위 조건이 없어(phases·page·size 만) 사건의 영상을 쪽으로 나눠 한꺼번에 받는다. size 200 이 상한.
 */
import { fetchT3qData, type T3qEnvelope } from "./t3qData";
import { pooled } from "./eventMapData";
import { clearExcluded, type SatItem, type SatPage } from "./satSets";

export const SAT_PAGE_SIZE = 200;
/** 한 사건에서 넘길 쪽 상한(200 × 20 = 4,000장) — 더 많으면 앞쪽만 */
export const SAT_MAX_PAGES = 20;
const POOL = 6;

export type SatCount =
  /** sets — T3Q set_count, 주지 않으면 null(「—」) */
  | { state: "ok"; sets: number | null }
  /** none 정상 0건(NO_RESULT · 빈 목록) · unavailable 미제공(DATA_NOT_AVAILABLE) · error 불러오지 못함 */
  | { state: "none" | "unavailable" | "error" };

/** 봉투 상태 — SUCCESS 가 아니면 result 를 믿지 않는다 */
const kindOf = (status: string | undefined) => (status === "SUCCESS" ? "ok" : status === "NO_RESULT" ? "none" : status === "DATA_NOT_AVAILABLE" ? "unavailable" : "error");

/** 쪽이 올 때마다 — 받은 쪽 수 · 전체 쪽 수와 T3Q 전체 장 수 · 묶음 수(주지 않으면 null) */
export type SatGot = { pages: number; of: number; total: number | null; sets: number | null };
export type SatAll = { state: "ok" | "none" | "unavailable"; failed: number; truncated: boolean };

const page = (id: string, p: number, size: number) => fetchT3qData<T3qEnvelope<SatPage>>({ api: "T3Q-32", id, query: { page: String(p), size: String(size) } });

/** 사건의 영상 묶음 수 — [위성영상 보기] 옆 숫자. 한 장만 받아 total_count · set_count 를 쓴다(같은 조회는 t3qData 가 다시 쓴다) */
export function satCount(id: string): Promise<SatCount> {
  return page(id, 1, 1).then(
    (env): SatCount => {
      const k = kindOf(env.status);
      if (k !== "ok") return { state: k };
      const total = env.result?.total_count;
      if (total === 0 || (total == null && !env.result?.items?.length)) return { state: "none" };
      return { state: "ok", sets: env.result?.set_count ?? null };
    },
    () => ({ state: "error" }),
  );
}

/**
 * 사건의 영상 전부 — 첫 쪽으로 전체 수를 알고 나머지 쪽은 나란히. 쪽이 올 때마다 onPage 로 넘긴다(표식을 쪽마다 그린다).
 * 쪽 하나가 실패하면 받은 것만 두고 failed 를 센다. 첫 쪽이 실패하면 거부한다
 */
export async function satAll(id: string, onPage: (items: SatItem[], got: SatGot) => void, stale: () => boolean): Promise<SatAll> {
  const first = await page(id, 1, SAT_PAGE_SIZE);
  const k = kindOf(first.status);
  if (k === "error") throw new Error("T3Q-32 status");
  if (stale() || k !== "ok") return { state: k, failed: 0, truncated: false };
  const items = first.result?.items ?? [];
  const total = first.result?.total_count ?? null;
  const sets = first.result?.set_count ?? null;
  const need = total == null ? 1 : Math.max(1, Math.ceil(total / SAT_PAGE_SIZE));
  const pages = Math.min(SAT_MAX_PAGES, need);
  let got = 1;
  let failed = 0;
  onPage(items, { pages: got, of: pages, total, sets });
  await pooled(
    Array.from({ length: pages - 1 }, (_, i) => i + 2),
    POOL,
    async (p) => {
      if (stale()) return;
      try {
        const env = await page(id, p, SAT_PAGE_SIZE);
        if (kindOf(env.status) !== "ok") throw new Error("T3Q-32 status");
        if (stale()) return;
        got += 1;
        onPage(env.result?.items ?? [], { pages: got, of: pages, total, sets });
      } catch {
        failed += 1;
      }
    },
  );
  return { state: total === 0 || (total == null && !items.length) ? "none" : "ok", failed, truncated: need > SAT_MAX_PAGES };
}

const imageCache = new Map<string, Promise<string | null>>();
/**
 * 영상 이미지 — 우리 중계(/api/t3q/satellite/…/image)로 받아 브라우저 안 주소(blob:)로. 같은 영상은 다시 받지 않고, 못 받은 것은 담아 두지 않는다.
 * layer=sar(흑백 레이더) · layer=label(라벨 색 영상, SAR 위에 겹친다)
 */
export function satImage(id: string, imageId: string, layer: "sar" | "label"): Promise<string | null> {
  const key = `${id}|${imageId}|${layer}`;
  const hit = imageCache.get(key);
  if (hit) return hit;
  const run = fetch(`/api/t3q/satellite/${encodeURIComponent(id)}/${encodeURIComponent(imageId)}/image?layer=${layer}`, { credentials: "same-origin" })
    .then(async (r) => {
      if (r.status === 401) window.dispatchEvent(new Event("sa:session-expired"));
      if (!r.ok) return null;
      const blob = await r.blob();
      if (!blob.type.startsWith("image/")) return null;
      return layer === "label" ? labelUrl(blob) : URL.createObjectURL(blob);
    })
    .catch(() => null);
  imageCache.set(key, run);
  void run.then((url) => url || imageCache.delete(key));
  return run;
}

/** 라벨 영상 — 학습제외(회색) 화소를 투명하게 바꾼 주소. 바꾸지 못하면 받은 그대로 */
async function labelUrl(blob: Blob): Promise<string> {
  try {
    const bmp = await createImageBitmap(blob);
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    const g = c.getContext("2d");
    if (!g) return URL.createObjectURL(blob);
    g.drawImage(bmp, 0, 0);
    const px = g.getImageData(0, 0, c.width, c.height);
    clearExcluded(px.data);
    g.putImageData(px, 0, 0);
    const out = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/png"));
    return URL.createObjectURL(out ?? blob);
  } catch {
    return URL.createObjectURL(blob);
  }
}
