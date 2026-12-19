/**
 * 침수지도 구역 말풍선의 덧줄 — 빈도 · 면적(12-15 사용자 결정, 정의서는 다음 판에 반영).
 *
 * - 값은 T3Q 가 준 그대로다(T3Q 명세 v1.1 부록 A-3 · T3Q-36 items[]). 천 단위 쉼표만 찍고 반올림하지 않는다.
 * - 먼저 답의 한눈 요약(summary.groups[FLOOD_MAP].items[].key_attributes)에서 찾고, 요약에 없는 구역만 T3Q-36 으로 받는다.
 * - 받은 칸에 값이 비어 있으면 「—」, 칸 자체를 못 받았으면 줄을 두지 않는다(값을 짓지 않는다).
 * - T3Q-36 이 그 구역을 주지 못하면 정상 0건(「조회 결과 없음」)과 미제공(「제공되지 않음」)을 한 줄로 가른다(AGENTS 3장, 12-15 사용자 결정).
 * - 단위 테스트가 이 파일을 그대로 읽으므로 다른 모듈을 불러오지 않는다.
 */

/** 말풍선에 한 줄 — 이름과 단위를 붙인 값 */
export interface MapFact {
  label: string
  text: string
  /** 값이 아니라 상태 안내(정상 0건 · 미제공)인 줄 — 말풍선에서 흐린 글로 보인다. */
  none?: boolean
}

/** 보일 칸 — 이름 · 단위는 T3Q 가 주면 그것을, 안 주면 명세 부록 A-3 의 것을 쓴다. */
const FactKeys = [
  { key: 'flood_frequency_yr', label: '빈도', unit: '년' },
  { key: 'area_m2', label: '면적', unit: '㎡' },
] as const

interface Attr {
  key?: string | null
  label?: string | null
  value?: unknown
  unit?: string | null
}

/** 값 하나를 글로 — 숫자는 정수 자리에만 쉼표를 찍고 소수는 받은 그대로(지수 표기로 오면 그대로). 비었으면 「—」. */
export function factText(value: unknown, unit: string | null | undefined): string {
  if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '')) return '—'
  const raw = String(value).trim()
  const text =
    typeof value === 'number' && Number.isFinite(value) && !/e/i.test(raw)
      ? raw.replace(/^(-?)(\d+)/, (_m, sign: string, int: string) => sign + int.replace(/\B(?=(\d{3})+(?!\d))/g, ','))
      : raw
  return text + (unit ?? '')
}

function factsFrom(attrs: readonly Attr[]): MapFact[] {
  const out: MapFact[] = []
  for (const k of FactKeys) {
    const a = attrs.find((x) => x.key === k.key)
    if (!a) continue
    out.push({ label: a.label?.trim() || k.label, text: factText(a.value, a.unit?.trim() || k.unit) })
  }
  return out
}

/** 답의 한눈 요약에서 침수지도 구역 ID → 덧줄. 덧줄 칸이 하나도 없는 구역은 넣지 않는다(T3Q-36 으로 받게). */
export function floodMapFactsOf(
  summary:
    | {
        groups?: {
          group?: string | null
          items?: { object_id?: string | null; key_attributes?: Attr[] | null }[] | null
        }[] | null
      }
    | null
    | undefined,
): Map<string, MapFact[]> {
  const out = new Map<string, MapFact[]>()
  for (const g of summary?.groups ?? []) {
    if (g.group !== 'FLOOD_MAP') continue
    for (const it of g.items ?? []) {
      if (!it.object_id) continue
      const facts = factsFrom(it.key_attributes ?? [])
      if (facts.length) out.set(it.object_id, facts)
    }
  }
  return out
}

/** T3Q-36 한 구역 */
export interface FloodMapFactItem {
  flood_map_id?: string | null
  spatial_object_id?: string | null
  flood_frequency_yr?: unknown
  area_m2?: unknown
}

/**
 * T3Q-36 결과에서 그 구역의 덧줄. 다른 구역만 왔으면 빈 목록 — 엉뚱한 구역의 면적을 보이지 않는다.
 * 칸이 응답에 없으면(undefined) 줄을 두지 않고, null 이면 「—」.
 */
export function floodMapFactsFromItems(id: string, items: readonly FloodMapFactItem[] | null | undefined): MapFact[] {
  const it = items?.find((x) => x.flood_map_id === id || x.spatial_object_id === id)
  if (!it) return []
  const attrs: Attr[] = FactKeys.filter((k) => k.key in it).map((k) => ({ key: k.key, value: it[k.key] }))
  return factsFrom(attrs)
}

/** 말풍선 덧줄을 어디서 가져오나 — 침수지도 구역이 아니면 none, 한눈 요약에 있으면 summary, 없으면 T3Q-36 으로 fetch. */
export type FloodFactSource =
  | { from: 'none' }
  | { from: 'summary'; facts: MapFact[] }
  | { from: 'fetch'; id: string }

/**
 * @param entryId 표식 대분류(mapStyle lookOf(...).entry.id) — 'floodMap' 일 때만 덧줄을 둔다.
 * @param id 그 대상의 객체 ID(markerRefOf(...).id)
 * @param given 한눈 요약에서 모은 값(floodMapFactsOf)
 */
export function floodFactSource(
  entryId: string | null | undefined,
  id: string | null | undefined,
  given: ReadonlyMap<string, MapFact[]>,
): FloodFactSource {
  if (entryId !== 'floodMap' || !id) return { from: 'none' }
  const facts = given.get(id)
  return facts ? { from: 'summary', facts } : { from: 'fetch', id }
}

/** T3Q-36 응답 한 벌(없으면 호출 실패). */
export interface FloodMapFactsEnvelope {
  status?: string | null
  result?: { items?: readonly FloodMapFactItem[] | null } | null
}

/** 구역을 받지 못한 까닭을 한 줄로 — 정상 0건과 미제공을 가른다(AGENTS 3장). */
export const FloodFactStateLabel = '빈도 · 면적'
export const FloodFactStateText = { 'no-result': '조회 결과 없음', 'not-provided': '제공되지 않음' } as const

/**
 * 봉투 상태 → 비어 온 까닭. shared/lib/requestStatus 의 emptyReasonOf 와 같은 갈래다
 * (이 파일은 다른 모듈을 불러오지 않으므로 옮겨 적고, 두 갈래가 같은지 단위 테스트가 본다).
 */
export function floodFactEmptyReason(status: string | null | undefined): keyof typeof FloodFactStateText | null {
  switch (status) {
    case 'NO_RESULT':
      return 'no-result'
    case 'DATA_NOT_AVAILABLE':
    case 'NOT_IN_SOURCE':
    case 'NOT_YET_BUILT':
      return 'not-provided'
    default:
      return null
  }
}

/**
 * T3Q-36 응답 → 덧줄(12-15 사용자 결정).
 * - SUCCESS · PARTIAL_SUCCESS(명세 4절 부분 조회): 그 구역이 왔으면 T3Q 값 그대로(부분 조회여도 받은 값은 버리지 않는다).
 * - NO_RESULT: 「빈도 · 면적 — 조회 결과 없음」 / DATA_NOT_AVAILABLE · NOT_IN_SOURCE · NOT_YET_BUILT: 「제공되지 않음」.
 * - 그 밖의 상태 · 호출 실패: 줄을 두지 않는다 — 덧줄은 이름 · 등급 밑의 보조 정보라 실패 자리를 따로 만들지 않는다(정의서 예외로 적음).
 */
export function floodMapFactsFromResponse(id: string, env: FloodMapFactsEnvelope | null | undefined): MapFact[] {
  if (!env) return []
  if (env.status === 'SUCCESS' || env.status === 'PARTIAL_SUCCESS') return floodMapFactsFromItems(id, env.result?.items)
  const reason = floodFactEmptyReason(env.status)
  return reason ? [{ label: FloodFactStateLabel, text: FloodFactStateText[reason], none: true }] : []
}
