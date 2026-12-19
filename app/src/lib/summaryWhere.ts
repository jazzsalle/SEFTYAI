/**
 * 「어디」 줄 — 시군구 이름과 개수(FUN-UFR-303010 · 감리 FC-012). 개발서버 features/search/summary/where.ts 이식.
 * 시군구 코드는 우리 것(앞 5자리 — lib/summary sigunguOf)을 쓴다.
 */
import { sigunguOf, type SummaryRow } from "./summary";

/**
 * T3Q 가 항목마다 준 행정구역 이름(「전라남도 완도군 고금면」)에서 시군구 이름(「완도군」)만 뗀다. 지역 마스터에 이름이 없을 때의 보조다.
 * 시도 다음 낱말이 시군구이고, 일반 시 아래 구(「수원시 장안구」)는 코드가 구 단위라 둘을 잇는다. 읍·면·동으로 시작하면 모른다(null).
 */
export function sigunguNameOf(area: string | null | undefined): string | null {
  const words = (area ?? "").trim().split(/\s+/).filter(Boolean);
  const first = words[1];
  if (!first || /[읍면동리]$/.test(first)) return null;
  const second = words[2];
  return first.endsWith("시") && second && second.endsWith("구") ? `${first} ${second}` : first;
}

/** T3Q 행정구역 이름의 첫 낱말(시도) — 「부산광역시 중구 …」 → 「부산광역시」. */
export function sidoNameOf(area: string | null | undefined): string | null {
  const first = (area ?? "").trim().split(/\s+/)[0];
  return first ? first : null;
}

/**
 * 「어디 — 연제구 2 · 동래구 1」. 개수의 합이 대상 수와 맞도록, 이름을 알 수 없는 곳은 「행정구역 정보 없음 N」으로 알린다(감리 FC-012).
 * 이름은 T3Q 가 항목마다 준 행정구역 이름(<c>admin_name</c>)을 먼저 쓴다 — 지역 마스터에 없는 시군구여도 T3Q 가 준 대로(사용자 지시 2026-12-18).
 * T3Q 이름이 비었을 때만 T3Q 행정구역 코드로 지역 마스터(names)의 이름을 찾는다. 알려진 이름이 하나도 없으면 줄을 내지 않는다.
 */
export function whereLine(
  rows: SummaryRow[],
  names: ReadonlyMap<string, string>,
  max = 4,
  /**
   * 군의 T3Q 대상 수(<c>count</c>)와 빈 항목 수(<c>hidden</c>). T3Q 요약은 군마다 20건까지만 담아(<c>items_truncated</c>)
   * 받은 줄만 세면 제목 「33곳」과 「어디 해운대구 20」이 어긋난다 — 받지 않은 수는 「요약에 담기지 않음 N」으로,
   * 빈 항목은 「행정구역 정보 없음」에 더해 합을 대상 수와 맞춘다(사용자 지시 2026-12-18). 주지 않으면 받은 줄만 센다.
   */
  counts?: { total: number; hidden?: number },
): string | null {
  // 묶는 기준은 T3Q 행정구역 코드(시군구) — 이름으로 묶으면 시도가 다른 같은 이름의 구(부산 중구·서울 중구)가 합쳐진다.
  // 코드가 없을 때만 이름으로 묶는다. 보이는 이름은 T3Q 이름을 먼저, 없으면 마스터.
  const byKey = new Map<string, { n: number; label: string | null; sido: string | null }>();
  let none = 0;
  for (const r of rows) {
    const code = sigunguOf(r.adminCode);
    const t3qName = sigunguNameOf(r.area);
    const key = code ?? (t3qName ? `name:${t3qName}` : null);
    if (!key) {
      none += 1;
      continue;
    }
    const entry = byKey.get(key) ?? { n: 0, label: null, sido: null };
    entry.n += 1;
    entry.label ??= t3qName;
    entry.sido ??= sidoNameOf(r.area);
    byKey.set(key, entry);
  }
  for (const [key, e] of byKey) if (!e.label && !key.startsWith("name:")) e.label = names.get(key) ?? null;
  none += [...byKey.values()].filter((e) => !e.label).reduce((s, e) => s + e.n, 0);
  // 많은 순 — 같은 수는 처음 나온 순서(Map 순서, 안정 정렬).
  const known = [...byKey.values()].filter((e): e is { n: number; label: string; sido: string | null } => e.label !== null).sort((a, b) => b.n - a.n);
  if (known.length === 0) return null;
  // 같은 이름이 둘 이상이면(전국 답의 「중구」 등) T3Q 시도 이름을 앞에 붙여 가른다.
  const seen = new Map<string, number>();
  for (const e of known) seen.set(e.label, (seen.get(e.label) ?? 0) + 1);
  for (const e of known) if ((seen.get(e.label) ?? 0) > 1 && e.sido) e.label = `${e.sido} ${e.label}`;
  const hidden = Math.max(counts?.hidden ?? 0, 0);
  none += hidden;
  const notSent = counts ? Math.max(counts.total - rows.length - hidden, 0) : 0;
  const rest = known.length - max;
  const parts = known.slice(0, max).map((e) => `${e.label} ${e.n}`);
  const line = parts.join(" · ") + (rest > 0 ? ` · 그 밖 ${rest}개 구` : "");
  const tail = [none > 0 ? `행정구역 정보 없음 ${none}` : null, notSent > 0 ? `요약에 담기지 않음 ${notSent}` : null].filter(Boolean);
  return tail.length > 0 ? `${line} · ${tail.join(" · ")}` : line;
}
