/**
 * 브리핑 항목의 구조 칸 result.briefing_item(T3Q v1.0 6.15, UFR-006-001-05) → 카드에 그릴 값. 개발서버 search/lib/briefingItem.ts 이식.
 * 칸이 없는 답(옛 답)은 null — 카드는 답 글 첫 줄을 쓴다. 확정된 대상이 없어 값이 null 이면 「—」.
 */
import type { RefLike } from "./mapRef";

interface BriefingObject { entity_type?: string | null; entity_id?: string | null; display_name?: string | null; headline?: { label?: string | null; value?: string | null } | null }
/** T3Q 답 result 에서 쓰는 칸만 */
export interface BriefingAnswer {
  refs?: RefLike[] | null;
  briefing_item?: { summary?: string | null; count?: number | null; unit?: string | null; objects?: BriefingObject[] | null } | null;
}

export interface BriefingView {
  summary: string;
  count: string;
  objects: { entity: RefLike; headline: string | null }[];
}

const EMPTY = "—";
const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

export function briefingViewOf(answer: BriefingAnswer | null | undefined): BriefingView | null {
  const item = answer?.briefing_item;
  if (!item) return null;

  const objects: BriefingView["objects"] = [];
  for (const o of item.objects ?? []) {
    const id = text(o?.entity_id);
    const name = text(o?.display_name);
    if (!name) continue;
    const value = text(o.headline?.value);
    const label = text(o.headline?.label);
    objects.push({
      // 지도 열쇠가 있는 답의 ref 가 있으면 그것을 쓴다.
      entity: answer?.refs?.find((r) => id && r.entity_id === id) ?? {
        ref: `briefing:${id ?? name}`,
        entity_type: text(o.entity_type) ?? null,
        entity_id: id,
        display_name: name,
      },
      headline: value ? (label ? `${label} ${value}` : value) : null,
    });
  }

  return {
    summary: text(item.summary) ?? EMPTY,
    count: typeof item.count === "number" ? `${item.count.toLocaleString("ko-KR")}${text(item.unit) ?? ""}` : EMPTY,
    objects,
  }
}
