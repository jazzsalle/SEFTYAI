/**
 * 통보문 안 기준지역 글자 강조 — 개발서버 features/search/lib/regionMark.ts(a65bfea · fc6ca3f) 이식.
 * 화면설계서 SCR-UNE-201004 ⑤-④ · 기능분해도 FUN-UFR-104001.
 */
import type { BaseRegion } from "./baseRegion";

/** 통보문 글을 「기준 지역 글자」와 나머지 토막으로 나눈 한 조각 */
export interface MarkedPart {
  text: string;
  /** 기준 지역 글자이면 참 — 화면은 굵게 강조한다 */
  hit: boolean;
}

/**
 * 통보문에서 찾을 기준 지역 글자 — 기준지역 이름 그대로(가장 아래 단계의 이름 — 개발서버 region.name). 줄임말(부산광역시 → 부산)은 찾지 않는다 —
 * 통보문의 시·도 표기(경남·충북 …)는 이름에서 규칙으로 만들 수 없고 설계·정의서에도 줄임말 강조 요구가 없다. 전국이면 강조할 지역이 없다
 */
export function regionTerms(base: BaseRegion | null | undefined): string[] {
  if (!base) return [];
  const name = (base.emd ?? base.sigungu ?? base.sido).name.trim();
  return name === "" ? [] : [name];
}

/** 글을 기준 지역 글자 기준으로 쪼갠다. 글 자체는 바꾸지 않는다 — 조각을 이으면 원문과 같다(줄바꿈 유지) */
export function markRegion(value: string, terms: string[]): MarkedPart[] {
  const found = terms.map((t) => t.trim()).filter((t) => t !== "");
  if (value === "" || found.length === 0) return [{ text: value, hit: false }];
  // 긴 말이 먼저 걸려야 「부산광역시」가 「부산」으로 반쯤만 강조되지 않는다
  const pattern = found
    .sort((a, b) => b.length - a.length)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  const parts: MarkedPart[] = [];
  let last = 0;
  for (const m of value.matchAll(new RegExp(pattern, "g"))) {
    const at = m.index ?? 0;
    if (at > last) parts.push({ text: value.slice(last, at), hit: false });
    parts.push({ text: m[0], hit: true });
    last = at + m[0].length;
  }
  if (last < value.length) parts.push({ text: value.slice(last), hit: false });
  return parts;
}
