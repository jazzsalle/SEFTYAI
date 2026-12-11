/**
 * 강우막대 「119 신고 N건」 이름표 묶기(FUN-UFR-706001 · 개발서버 features/rain/lib/tagGroups.ts 그대로, 사용자 지시 2026-12-07).
 *
 * 겹치면 위로 쌓던 방식은 점이 몰린 곳에서 이름표가 화면 위까지 기둥처럼 쌓이고 지시선이 빗줄기처럼 늘어졌다.
 * 이제 쌓지 않는다 — 이름표가 겹칠 만큼 가까운 점은 건수가 많은 점의 이름표 하나로 묶는다. 점은 묶지 않는다
 * (막대에 따라 번지는 그림을 지킨다). 묶음의 건수는 T3Q 가 준 점별 신고 수를 더한 것이다(막대 아래 합계와 같은 셈).
 */
export interface TagPoint {
  id: string;
  /** 점의 화면 좌표(px). 이름표는 점 바로 위 가운데에 붙는다. */
  x: number;
  y: number;
  /** 그 점의 119 신고 수. */
  n: number;
}

export interface TagGroup {
  /** 이름표를 보일 점 — 묶음에서 건수가 가장 많은 점. */
  lead: string;
  /** 묶인 점 전부(lead 포함). */
  ids: string[];
  /** 묶음의 신고 수 합. */
  n: number;
}

/** 이름표가 겹치는지 볼 상자(px) — 「119 신고 12건 · 5곳」 폭과 한 줄 높이에 틈을 더한 값. */
export const TagBox = { w: 124, h: 24 };

/**
 * 건수 많은 점부터 묶음의 머리로 삼고, 머리 이름표와 겹칠 자리의 점을 그 묶음에 넣는다.
 * 그래서 머리끼리는 서로 이름표가 겹치지 않는다(나중 머리는 앞선 어느 머리와도 겹치지 않아 남은 점이다).
 */
export function groupTags(points: readonly TagPoint[], box: { w: number; h: number } = TagBox): TagGroup[] {
  const order = [...points].sort((a, b) => b.n - a.n || a.y - b.y || a.x - b.x || a.id.localeCompare(b.id));
  const used = new Set<string>();
  const groups: TagGroup[] = [];
  for (const head of order) {
    if (used.has(head.id)) continue;
    used.add(head.id);
    const g: TagGroup = { lead: head.id, ids: [head.id], n: head.n };
    for (const p of order) {
      if (used.has(p.id)) continue;
      if (Math.abs(p.x - head.x) < box.w && Math.abs(p.y - head.y) < box.h) {
        used.add(p.id);
        g.ids.push(p.id);
        g.n += p.n;
      }
    }
    groups.push(g);
  }
  return groups;
}

/** 「119 신고 2건」 · 묶음이면 「119 신고 12건 · 5곳」. */
export function tagText(g: Pick<TagGroup, "ids" | "n">): string {
  return g.ids.length > 1 ? `119 신고 ${g.n}건 · ${g.ids.length}곳` : `119 신고 ${g.n}건`;
}
