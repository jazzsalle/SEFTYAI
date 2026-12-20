/*
  재난사건 지도 펼치기(정의서 UFR-004-002-01 · 2026-12-20 사용자 결정) — 순수 함수만 둔다.

  재료는 T3Q-10 사건 상세의 location.flood_trace_bundles_by_sigungu(시·군·구 침수흔적 묶음)다.
  시·군·구 이름·건수는 T3Q 값 그대로 쓰고, UNE 가 시·도 합계 같은 값을 만들지 않는다.
*/

/** T3Q-10 location.flood_trace_bundles_by_sigungu 한 줄. */
export interface BundleRaw {
  bundle_id?: string | null
  map?: { key?: string | null; value?: string | null } | null
  sigungu_code?: string | null
  sido_name?: string | null
  sigungu_name?: string | null
  trace_count?: number | null
  has_geometry?: boolean | null
}

/** 화면에 쓰는 시·군·구 묶음 하나. */
export interface EventBundle {
  /** 시·군·구 코드 5자리(T3Q 값). */
  code: string
  sido: string | null
  name: string | null
  /** 침수흔적 건수(T3Q trace_count). 주지 않으면 null. */
  count: number | null
  /** 도형 열쇠 값(event_flood_trace `{사건}:{시·군·구}`). 도형이 없으면 null — 지도에 두지 못한다. */
  value: string | null
}

/** 묶음 목록 — 건수 많은 차례(같으면 코드 차례). 코드가 없는 줄은 뺀다. */
export function bundlesOf(raw: readonly (BundleRaw | null | undefined)[] | null | undefined): EventBundle[] {
  const out: EventBundle[] = []
  for (const r of raw ?? []) {
    const code = r?.sigungu_code?.trim()
    if (!r || !code) continue
    const value = r.has_geometry !== false && r.map?.key === 'event_flood_trace' && r.map.value ? r.map.value : null
    out.push({
      code,
      sido: r.sido_name?.trim() || null,
      name: r.sigungu_name?.trim() || null,
      count: typeof r.trace_count === 'number' ? r.trace_count : null,
      value,
    })
  }
  return out.sort((a, b) => (b.count ?? -1) - (a.count ?? -1) || a.code.localeCompare(b.code))
}

/**
 * 사건 표식 태그.
 * - 사건 상세를 받지 못함: 「침수흔적 시·군·구 —」
 * - 묶음 없음(0곳): 태그 없음(null)
 * - 1곳: 그 시·군·구 이름(「침수흔적 창녕군」)
 * - 여러 곳: 「침수흔적 시·군·구 N곳」
 */
export function bundleTag(bundles: readonly EventBundle[] | null, failed = false): string | null {
  if (failed) return '침수흔적 시·군·구 —'
  if (!bundles || bundles.length === 0) return null
  if (bundles.length === 1) return `침수흔적 ${bundles[0].name ?? '—'}`
  return `침수흔적 시·군·구 ${bundles.length}곳`
}

const SidoShort: Record<string, string> = {
  서울특별시: '서울',
  부산광역시: '부산',
  대구광역시: '대구',
  인천광역시: '인천',
  광주광역시: '광주',
  대전광역시: '대전',
  울산광역시: '울산',
  세종특별자치시: '세종',
  경기도: '경기',
  강원도: '강원',
  강원특별자치도: '강원',
  충청북도: '충북',
  충청남도: '충남',
  전라북도: '전북',
  전북특별자치도: '전북',
  전라남도: '전남',
  경상북도: '경북',
  경상남도: '경남',
  제주특별자치도: '제주',
  전남광주통합특별시: '전남광주',
}

/** 시·도 줄임 이름(목록용). 모르는 이름은 그대로. */
export const sidoShort = (name: string | null | undefined): string => (name ? (SidoShort[name] ?? name) : '')

/** 요약 보기 단계 — 1~9 · 10~49 · 50~199 · 200건 이상. 0건·값 없음은 -1(칠하지 않음). */
export function traceStep(count: number | null | undefined): -1 | 0 | 1 | 2 | 3 {
  if (typeof count !== 'number' || !(count > 0)) return -1
  if (count < 10) return 0
  if (count < 50) return 1
  if (count < 200) return 2
  return 3
}

export const TraceStepLabels = ['1~9건', '10~49건', '50~199건', '200건 이상'] as const

/** T3Q-30 region 조건 — 시·군·구 코드 10자리 · 「시·도 시·군·구」 이름. */
export function bundleRegion(b: EventBundle): { admin_code: string; name: string; level: 'SIGUNGU' } {
  return { admin_code: b.code.padEnd(10, '0'), name: [b.sido, b.name].filter(Boolean).join(' '), level: 'SIGUNGU' }
}

/** 시·도 코드(10자리) — 시·군·구 경계(VWorld LT_C_ADSIGG_INFO)를 시·도 단위로 받는다. */
export const sidoCodeOf = (code: string | null | undefined): string | null =>
  code && code.length >= 2 ? code.slice(0, 2).padEnd(10, '0') : null

/** 건수 글 — 값이 없으면 「—」. */
export const countText = (n: number | null | undefined): string => (typeof n === 'number' ? n.toLocaleString('ko-KR') : '—')

/** 침수흔적 말풍선 줄 — 지구명은 머리글, 나머지는 T3Q-30 값 그대로(없으면 「—」). */
export function tracePopRows(t: {
  started_on?: string | null
  ended_on?: string | null
  flood_depth_m?: number | null
  area_m2?: number | null
}): [string, string][] {
  const s = t.started_on?.trim() || null
  const e = t.ended_on?.trim() || null
  const period = s && e && s !== e ? `${s} ~ ${e}` : (s ?? e ?? '—')
  const num = (v: number | null | undefined, unit: string) =>
    typeof v === 'number' ? `${v.toLocaleString('ko-KR', { maximumFractionDigits: 2 })} ${unit}` : '—'
  return [
    ['침수 기간', period],
    ['침수심', num(t.flood_depth_m, 'm')],
    ['침수 면적', num(t.area_m2, 'm²')],
  ]
}
