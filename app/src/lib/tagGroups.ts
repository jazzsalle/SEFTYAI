/**
 * 강우막대 「119 신고 N건」 이름표 묶기(FUN-UFR-706001 · 개발서버 features/rain/lib/tagGroups.ts 그대로, 사용자 지시 2026-12-07).
 *
 * 겹치면 위로 쌓던 방식은 점이 몰린 곳에서 이름표가 화면 위까지 기둥처럼 쌓이고 지시선이 빗줄기처럼 늘어졌다.
 * 이제 쌓지 않는다 — 이름표가 겹칠 만큼 가까운 점은 건수가 많은 점의 이름표 하나로 묶는다. 점은 묶지 않는다
 * (막대에 따라 번지는 그림을 지킨다). 묶음의 건수는 T3Q 가 준 점별 신고 수를 더한 것이다(막대 아래 합계와 같은 셈).
 *
 * 산사태위험지도 1·2급 위험구역 안 공공시설 피해 수(T3Q 판정)도 같은 이름표에 나란히 붙는다 — 재생할 때 119 신고와
 * 함께 켜져 겹치지 않게(개발서버 사용자 지시 2026-12-20). 이름표 폭은 붙은 칸 수에 따라 달라 점마다 폭을 준다.
 */
export interface TagPoint {
  id: string;
  /** 점의 화면 좌표(px). 이름표는 점 바로 위 가운데에 붙는다. */
  x: number;
  y: number;
  /** 그 점의 119 신고 수. */
  n: number;
  /** 그 점의 산사태위험지도 1·2급 위험구역 안 공공시설 피해 수. */
  ls?: number;
  /** 이름표 폭(px). 없으면 상자 폭. */
  w?: number;
}

export interface TagGroup {
  /** 이름표를 보일 점 — 묶음에서 건수가 가장 많은 점. */
  lead: string;
  /** 묶인 점 전부(lead 포함). */
  ids: string[];
  /** 묶음의 신고 수 합. */
  n: number;
  /** 묶음의 산사태위험지도 1·2급 위험구역 안 피해 수 합. */
  ls: number;
}

/** 이름표가 겹치는지 볼 상자(px) — 「119 신고 12건 · 5곳」 폭과 한 줄 높이에 틈을 더한 값. */
export const TagBox = { w: 124, h: 24 };

/** 「산사태 1·2급 3건 · 5곳」 칸의 폭(px, 칸 사이 틈 포함). */
export const LsTagW = 154;

/** 이름표 폭 — 119 칸·산사태 칸이 붙는 데 따라. */
export const tagWidth = (n: number, ls = 0) => (n > 0 ? TagBox.w : 0) + (ls > 0 ? LsTagW : 0) || TagBox.w;

/**
 * 건수 많은 점부터 묶음의 머리로 삼고, 머리 이름표와 겹칠 자리의 점을 그 묶음에 넣는다.
 * 그래서 머리끼리는 서로 이름표가 겹치지 않는다(나중 머리는 앞선 어느 머리와도 겹치지 않아 남은 점이다).
 */
export function groupTags(points: readonly TagPoint[], box: { w: number; h: number } = TagBox): TagGroup[] {
  const total = (p: TagPoint) => p.n + (p.ls ?? 0);
  const half = (p: TagPoint) => (p.w ?? box.w) / 2;
  const order = [...points].sort((a, b) => total(b) - total(a) || a.y - b.y || a.x - b.x || a.id.localeCompare(b.id));
  const used = new Set<string>();
  const groups: TagGroup[] = [];
  for (const head of order) {
    if (used.has(head.id)) continue;
    used.add(head.id);
    const g: TagGroup = { lead: head.id, ids: [head.id], n: head.n, ls: head.ls ?? 0 };
    for (const p of order) {
      if (used.has(p.id)) continue;
      // 가운데 정렬 이름표 둘이 겹치는가 — 폭이 같으면 |dx| < w 와 같다
      if (Math.abs(p.x - head.x) < half(head) + half(p) && Math.abs(p.y - head.y) < box.h) {
        used.add(p.id);
        g.ids.push(p.id);
        g.n += p.n;
        g.ls += p.ls ?? 0;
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

/**
 * 이름표 두 칸의 글자 — 119 칸 「119 신고 2건」, 산사태 칸 「산사태 1·2급 1건」. 묶음이면 「· N곳」을 마지막 칸에 붙인다.
 * 건수가 0 인 칸은 null(그리지 않음).
 */
export function tagParts(g: { ids: string[]; n: number; ls?: number }): { t119: string | null; tLs: string | null } {
  const ls = g.ls ?? 0;
  const where = g.ids.length > 1 ? ` · ${g.ids.length}곳` : "";
  const t119 = g.n > 0 ? `119 신고 ${g.n}건${ls > 0 ? "" : where}` : null;
  const tLs = ls > 0 ? `산사태 1·2급 ${ls}건${where}` : null;
  return { t119, tLs };
}
