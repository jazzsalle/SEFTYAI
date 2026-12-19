/**
 * 「지도에서 보기」로 지도에 얹은 객체 — 사건 상세의 사건 위치·연관 객체(FUN-UFR-403001 · 504001), 계획 상세의 관련 객체, 하천 상세(FUN-UFR-606001)가
 * 함께 쓴다. 얹을 때의 지도 범위(lib/mapAnswerKey mapScopeKey)를 같이 적어 두고, 범위가 다르면 지도에 올리지 않는다.
 * 개발서버 features/panel/lib/mapExtra.ts(8d7ff06 · 93505b2) 이식.
 */
export interface MapExtra<T> {
  /** 얹을 때 지도가 그리던 대화·답의 열쇠. */
  scope: string | undefined;
  ref: T;
}

/** 지금 지도 범위에서 얹은 것이면 그 객체, 다른 답이나 다른 대화로 바뀌었으면 null. */
export function extraInScope<T>(extra: MapExtra<T> | null, scope: string | undefined): T | null {
  return extra !== null && extra.scope === scope ? extra.ref : null;
}
