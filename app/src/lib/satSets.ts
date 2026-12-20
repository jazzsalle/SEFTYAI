/*
  위성영상 재기획(사용자 지시 2026-12-20) — FUN-UFR-802001~802004 · 화면설계 SCR-UNE-204002.

  T3Q-32 는 사건 하나에 전·중·후 3장이 아니라 전국의 «영상 묶음»(set_id) 수백 개를 준다(2020년 7월 호우: 영상 693장 · 묶음 248개).
  묶음에는 위치 이름이 없어(location_group 은 국가지점번호 격자) 목록 대신 지도 위치 표식으로만 고른다.

  - 사건 말풍선 [위성영상 보기] → 묶음마다 지도 표식(POI) → 누르면 영상 범위 + 비교 태그(재난 전·중 · 중·후 · 전·후)
    → 태그를 누르면 지도 위 비교 창(최대 3개). 영상이 한 장뿐인 묶음은 비교 대신 한 장만 보인다.
  - 값은 T3Q 응답 그대로 — 위치 이름을 짓지 않고(역지오코딩 없음), 없는 영상은 회색으로 막는다.
  - 화면 컴포넌트에서 떼어 단위 테스트로 확인한다(harness/map/satSets.test.ts).
*/

export type SatPhase = 'PRE' | 'EVENT' | 'POST'

/** T3Q-32 items[] 한 장 — 칸 이름은 응답 그대로. 없는 칸은 null/undefined. */
export interface SatItem {
  image_id: string
  phase?: string | null
  set_id?: string | null
  set_composition?: string | null
  sensor_type?: string | null
  captured_at?: string | null
  satellite?: string | null
  sensor?: string | null
  product_type?: string | null
  gsd_m?: number | null
  footprint?: { bbox?: number[] | null } | null
  registration?: { bbox?: number[] | null } | null
  location_group?: string | null
  orbit?: { relative?: number | null; direction?: string | null } | null
  incidence_angle_deg?: number | null
  rain_4day_mm?: number | null
  rain_station?: string | null
  rain_station_distance_km?: number | null
  labels?: {
    available?: boolean | null
    pixel_counts?: Record<string, number | null> | null
    flood_polygon_count?: number | null
  } | null
  attribution?: string | null
}

export interface SatPage {
  total_count?: number | null
  set_count?: number | null
  items?: SatItem[] | null
}

/** 화면 이름 — 공식 명칭(재난 전·중·후). */
export const PhaseName: Record<SatPhase, string> = { PRE: '재난 전', EVENT: '재난 중', POST: '재난 후' }
const PhaseOrder: SatPhase[] = ['PRE', 'EVENT', 'POST']
const isPhase = (p: unknown): p is SatPhase => p === 'PRE' || p === 'EVENT' || p === 'POST'

/** [서, 남, 동, 북] — T3Q bbox 차례 그대로. */
export type BBox = [number, number, number, number]

export interface SatSet {
  id: string
  /** 국가지점번호 격자(T3Q location_group) — 위치 이름이 아니다. */
  group: string | null
  images: Partial<Record<SatPhase, SatItem>>
  /** 영상 범위 — 등록 범위(registration.bbox), 없으면 재난 중 영상의 footprint. */
  bbox: BBox
  /** 표식 자리 [위도, 경도] — 범위의 가운데. */
  at: [number, number]
}

function asBox(b: number[] | null | undefined): BBox | null {
  if (!b || b.length < 4 || !b.slice(0, 4).every((x) => Number.isFinite(x))) return null
  return [b[0], b[1], b[2], b[3]]
}

/**
 * 영상들을 묶음(set_id)으로 모은다. 같은 묶음 같은 시점이 둘이면 앞의 것을 쓴다.
 * 범위를 알 수 없는 묶음(bbox 가 하나도 없음)은 지도에 둘 수 없어 뺀다.
 */
export function groupSets(items: readonly SatItem[]): SatSet[] {
  return placeSets(items).sets
}

/** 묶음 모으기 + 범위(bbox)가 없어 지도에 두지 못한 묶음 수. */
export function placeSets(items: readonly SatItem[]): { sets: SatSet[]; noBox: number } {
  const by = new Map<string, SatSet>()
  const order: string[] = []
  for (const it of items) {
    if (!isPhase(it.phase)) continue
    const id = it.set_id || it.image_id
    let s = by.get(id)
    if (!s) {
      s = { id, group: it.location_group ?? null, images: {}, bbox: [0, 0, 0, 0], at: [0, 0] }
      by.set(id, s)
      order.push(id)
    }
    if (!s.images[it.phase]) s.images[it.phase] = it
    if (!s.group && it.location_group) s.group = it.location_group
  }
  const out: SatSet[] = []
  let noBox = 0
  for (const id of order) {
    const s = by.get(id)!
    const ims = PhaseOrder.flatMap((p) => (s.images[p] ? [s.images[p]!] : []))
    const box =
      ims.map((x) => asBox(x.registration?.bbox)).find(Boolean) ??
      asBox(s.images.EVENT?.footprint?.bbox) ??
      ims.map((x) => asBox(x.footprint?.bbox)).find(Boolean) ??
      null
    if (!box) {
      noBox += 1
      continue
    }
    s.bbox = box
    s.at = [(box[1] + box[3]) / 2, (box[0] + box[2]) / 2]
    out.push(s)
  }
  return { sets: out, noBox }
}

/** 묶음의 영상 장 수. */
export const imageCount = (s: SatSet) => PhaseOrder.filter((p) => s.images[p]).length

export type PairId = 'PRE-EVENT' | 'EVENT-POST' | 'PRE-POST'
export const Pairs: { id: PairId; a: SatPhase; b: SatPhase; label: string }[] = [
  { id: 'PRE-EVENT', a: 'PRE', b: 'EVENT', label: '재난 전·중' },
  { id: 'EVENT-POST', a: 'EVENT', b: 'POST', label: '재난 중·후' },
  { id: 'PRE-POST', a: 'PRE', b: 'POST', label: '재난 전·후' },
]

/** 보기 — 두 장 비교(pair) 또는 한 장(single). */
export type SatView = { kind: 'pair'; pair: PairId } | { kind: 'single'; phase: SatPhase }

export interface SatTag {
  view: SatView
  label: string
  /** 두 장이 다 있어야 누를 수 있다. 없는 쪽이 있으면 회색으로 막는다. */
  enabled: boolean
}

/**
 * 묶음의 태그. 영상이 한 장뿐이면 비교 태그 대신 그 시점 하나(슬라이드 없이 한 장).
 * 두 장 이상이면 세 비교 태그를 늘 보이고, 두 장이 갖춰지지 않은 태그는 막는다.
 */
export function setTags(s: SatSet): SatTag[] {
  const has = (p: SatPhase) => !!s.images[p]
  if (imageCount(s) === 1) {
    const phase = PhaseOrder.find(has)!
    return [{ view: { kind: 'single', phase }, label: PhaseName[phase], enabled: true }]
  }
  return Pairs.map((p) => ({ view: { kind: 'pair', pair: p.id }, label: p.label, enabled: has(p.a) && has(p.b) }))
}

/** 처음 열 보기 — 누를 수 있는 첫 태그. */
export function firstView(s: SatSet): SatView {
  return setTags(s).find((t) => t.enabled)!.view
}

export const sameView = (a: SatView, b: SatView) =>
  a.kind === b.kind && (a.kind === 'pair' ? a.pair === (b as typeof a).pair : a.phase === (b as typeof a).phase)

/** 보기에 쓰는 영상(왼쪽·오른쪽). 한 장이면 하나. */
export function viewImages(s: SatSet, v: SatView): SatItem[] {
  if (v.kind === 'single') return s.images[v.phase] ? [s.images[v.phase]!] : []
  const p = Pairs.find((x) => x.id === v.pair)!
  return [s.images[p.a], s.images[p.b]].filter((x): x is SatItem => !!x)
}

/** 영상의 시점 이름. */
export const phaseOf = (it: SatItem) => (isPhase(it.phase) ? PhaseName[it.phase] : (it.phase ?? '—'))

/** 촬영 일시 「2020.07.28 06:24」 — 받은 값(KST)을 그대로 자른다. */
export function shotText(v: string | null | undefined): string {
  if (!v) return '—'
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(v)
  return m ? `${m[1]}.${m[2]}.${m[3]}${m[4] ? ` ${m[4]}:${m[5]}` : ''}` : v
}

const orbitDir: Record<string, string> = { ASCENDING: '상승', DESCENDING: '하강' }

/**
 * 비교 창 아래 메타데이터(묶음 공통) — T3Q 값 그대로(없으면 「—」). 첫 영상의 값을 쓴다.
 */
export function metaRows(images: readonly SatItem[]): [string, string][] {
  const f = images[0]
  if (!f) return []
  const dash = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v))
  return [
    ['위성', [f.satellite, f.sensor].filter(Boolean).join(' · ') || '—'],
    ['산출물', dash(f.product_type)],
    ['해상도', f.gsd_m != null ? `${f.gsd_m}m` : '—'],
    [
      '궤도',
      f.orbit?.relative != null || f.orbit?.direction
        ? [f.orbit?.relative != null ? `상대궤도 ${f.orbit.relative}` : null, f.orbit?.direction ? (orbitDir[f.orbit.direction] ?? f.orbit.direction) : null]
            .filter(Boolean)
            .join(' · ')
        : '—',
    ],
  ]
}

/**
 * 영상마다 다른 값 — 표 한 칸이 영상 하나(왼쪽 영상이 왼쪽 칸). 촬영 일시 · 입사각 · 4일 누적 강수량 · 강수 관측소.
 */
export function phaseTable(images: readonly SatItem[]): { head: string[]; rows: [string, string[]][] } {
  const station = (it: SatItem) =>
    it.rain_station ? `${it.rain_station}${it.rain_station_distance_km != null ? ` ${it.rain_station_distance_km}km` : ''}` : '—'
  return {
    head: images.map(phaseOf),
    rows: [
      ['촬영 일시', images.map((x) => shotText(x.captured_at))],
      ['입사각', images.map((x) => (x.incidence_angle_deg != null ? `${x.incidence_angle_deg}°` : '—'))],
      ['4일 누적 강수량', images.map((x) => (x.rain_4day_mm != null ? `${x.rain_4day_mm}mm` : '—'))],
      ['관측소', images.map(station)],
    ],
  }
}

/** 라벨 영상이 있는가(T3Q labels.available). */
export const hasLabel = (images: readonly SatItem[]) => images.some((x) => x.labels?.available === true)

/** 비교 손잡이 키 — ←·→ 10%씩, Home·End 양 끝. 해당 없는 키는 null. */
export function sliderKey(pos: number, key: string): number | null {
  const clamp = (n: number) => Math.min(100, Math.max(0, n))
  if (key === 'ArrowLeft') return clamp(pos - 10)
  if (key === 'ArrowRight') return clamp(pos + 10)
  if (key === 'Home') return 0
  if (key === 'End') return 100
  return null
}

/** 비교 창 수 상한(사용자 지시 2026-12-20). */
export const MaxWindows = 3

export interface SatWindow {
  setId: string
  view: SatView
}

/**
 * 비교 창 열기 — 같은 묶음 창이 있으면 보기만 바꾸고, 없으면 새로 연다. 3개면 열지 않고 full 을 돌려준다
 * (가장 오래된 창을 말없이 닫지 않는다 — 보고 있던 창이 사라지지 않게).
 */
export function openWindow(list: readonly SatWindow[], setId: string, view: SatView): { list: SatWindow[]; full: boolean } {
  const i = list.findIndex((w) => w.setId === setId)
  if (i >= 0) return { list: list.map((w, j) => (j === i ? { setId, view } : w)), full: false }
  if (list.length >= MaxWindows) return { list: [...list], full: true }
  return { list: [...list, { setId, view }], full: false }
}

/** 창 번호(1부터) — 열린 차례. 없으면 0. */
export const windowNo = (list: readonly SatWindow[], setId: string) => list.findIndex((w) => w.setId === setId) + 1

/** 화면 좌표 점 묶기(낮은 확대에서 표식이 겹치지 않게) — 같은 칸(cell px)에 든 점을 하나로. */
export function gridCluster<T extends { x: number; y: number }>(pts: readonly T[], cell: number): T[][] {
  const by = new Map<string, T[]>()
  for (const p of pts) {
    const k = `${Math.floor(p.x / cell)}:${Math.floor(p.y / cell)}`
    const g = by.get(k)
    if (g) g.push(p)
    else by.set(k, [p])
  }
  return [...by.values()]
}

/** 여러 범위를 덮는 범위. 없으면 null. */
export function unionBox(boxes: readonly BBox[]): BBox | null {
  if (!boxes.length) return null
  return [
    Math.min(...boxes.map((b) => b[0])),
    Math.min(...boxes.map((b) => b[1])),
    Math.max(...boxes.map((b) => b[2])),
    Math.max(...boxes.map((b) => b[3])),
  ]
}

/** 범위 안에 든 묶음(가운데 기준). */
export const setsIn = (sets: readonly SatSet[], box: BBox) =>
  sets.filter((s) => s.at[1] >= box[0] && s.at[1] <= box[2] && s.at[0] >= box[1] && s.at[0] <= box[3])

/**
 * 라벨 영상에서 학습제외 화소(T3Q 라벨 PNG 의 회색 128·128·128)를 투명하게 한다 — 홍수(빨강)·침수(노랑)·기준수계(파랑)만
 * 보인다(사용자 결정 2026-12-20). 색은 T3Q 라벨 영상 그대로 두고 회색만 뺀다. RGBA 배열을 그 자리에서 고치고 바꾼 화소 수를 돌려준다.
 */
export function clearExcluded(px: { length: number; [i: number]: number }): number {
  let n = 0
  for (let i = 0; i + 3 < px.length; i += 4) {
    if (px[i] === 128 && px[i + 1] === 128 && px[i + 2] === 128 && px[i + 3] !== 0) {
      px[i + 3] = 0
      n++
    }
  }
  return n
}
