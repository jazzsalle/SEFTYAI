/**
 * 지도 대상의 분류를 채우기 위한 셈(FUN-UFR-702003).
 *
 * <p>한눈 요약은 군마다 20건까지만 실어(T3Q 명세 6.15절) 그 밖의 대상은 분류가 없다. 분류가 없으면 범례에서
 * 「기타」로 뭉치고 핀 기호도 같아지므로, 빠진 위험·취약 대상은 T3Q-05 로 분류를 받는다.</p>
 */

/** T3Q-05 가 아는 위험·취약 대상 ID(T3Q-15 접두어). */
const RiskId = /^(HZ|SL|LS|UP|CP)-/

/** 분류를 더 받아야 하는 객체 ID — 중복 없이. */
export function missingCategoryIds(ids: (string | null | undefined)[], known: ReadonlyMap<string, string>): string[] {
  return [...new Set(ids.filter((id): id is string => !!id && RiskId.test(id) && !known.has(id)))]
}
