/*
  침수심 색 (FUN-UFR-702002 · 706004) — 지도의 침수지도 구역·침수흔적과 강우막대의 홍수위험지도가 이 표 하나만 쓴다.
  색은 아래 기준에서 가져온 것이라 시안·취향으로 바꾸지 않는다(harness/map/floodDepth.test.ts 가 지킨다). 등급 경계선 두께만 지도에서 읽기 어려우면 키울 수 있다.

  1) 침수흔적 — 행정안전부 고시(재해지도 작성 기준) 침수심 6단계. 0.5m 간격(2.0m 까지)과 3.0m 경계,
     황색 → 녹색 → 청색 → 보라색 차례. 등급 경계는 검은 선(0.15mm).
  2) 침수지도(하천범람지도·도시침수지도, T3Q-36 depth_grade D1~D5) — 생활안전지도(safemap.go.kr) 「선택 안전정보」의
     하천범람지도·도시침수지도 범례 5단계(0.5 · 1.0 · 2.0 · 5.0m 경계). 두 지도가 같은 다섯 색을 쓴다.

  이 파일은 다른 모듈을 불러오지 않는다 — 단위 테스트(node --test)가 그대로 읽는다.
*/

/** 등급 경계선 색 — 검은 선(고시). */
export const DepthLineColor = '#000000'
/** 등급 경계선 두께(px). 고시 0.15mm 는 화면에서 1px 보다 가늘어, 지도가 그릴 수 있는 가장 가는 선으로 둔다. */
export const DepthLineWeight = 1

/** 침수흔적 침수심 한 단계 — {@link min} 이상 {@link max} 미만(m). */
export interface TraceDepthClass {
  /** 등급(1~6). */
  grade: string
  /** 범례에 적는 구간 이름. */
  label: string
  min: number
  max: number
  /** 칠 색(#RRGGBB). */
  color: string
}

/** 침수흔적 침수심 6단계 — 행정안전부 고시. */
export const TraceDepthClasses: readonly TraceDepthClass[] = [
  { grade: '1', label: '0.5m 미만', min: 0, max: 0.5, color: '#FFFF7F' }, // 255-255-127 황색(연노랑)
  { grade: '2', label: '0.5~1.0m', min: 0.5, max: 1.0, color: '#DFFF7F' }, // 223-255-127 연두
  { grade: '3', label: '1.0~1.5m', min: 1.0, max: 1.5, color: '#7FFFBF' }, // 127-255-191 녹청
  { grade: '4', label: '1.5~2.0m', min: 1.5, max: 2.0, color: '#7FC8C8' }, // 127-200-200 청록
  { grade: '5', label: '2.0~3.0m', min: 2.0, max: 3.0, color: '#7FC8FF' }, // 127-200-255 하늘색
  { grade: '6', label: '3.0m 이상', min: 3.0, max: Number.POSITIVE_INFINITY, color: '#7F7FFF' }, // 127-127-255 보라·청색
]

/** 침수지도 침수심 5등급(T3Q-36 depth_grade) — 생활안전지도 하천범람지도·도시침수지도 범례 5단계. */
export const FloodMapDepthColor: Readonly<Record<string, string>> = {
  D1: '#FFFF7F', // 1등급 0.5m 미만 · 255-255-127 연노랑
  D2: '#BFFF00', // 2등급 0.5~1.0m 미만 · 191-255-0 연두
  D3: '#00FFFF', // 3등급 1.0~2.0m 미만 · 0-255-255 하늘(시안)
  D4: '#BF7FFF', // 4등급 2.0~5.0m 미만 · 191-127-255 연보라
  D5: '#FF007F', // 5등급 5.0m 이상 · 255-0-127 진분홍
}

/**
 * T3Q 가 준 침수흔적 침수심(m)이 드는 단계. 값이 없거나 숫자가 아니면(음수 포함) null — 짐작해 칠하지 않는다.
 */
export function traceDepthClass(depthM: unknown): TraceDepthClass | null {
  const m = typeof depthM === 'number' ? depthM : typeof depthM === 'string' && depthM.trim() !== '' ? Number(depthM) : Number.NaN
  if (!Number.isFinite(m) || m < 0) return null
  return TraceDepthClasses.find((c) => m >= c.min && m < c.max) ?? null
}

interface SummaryLike {
  groups?:
    | {
        group?: string | null
        items?: { object_id?: string | null; key_attributes?: { key?: string | null; value?: unknown }[] | null }[] | null
      }[]
    | null
}

/**
 * 답의 한눈 요약에서 침수흔적 객체 ID → 침수심 단계. 침수심은 요약의 `flood_depth_m`(T3Q-30 과 같은 조회) 그대로 쓴다.
 * 요약에 실리지 않았거나 침수심이 없는 흔적은 빠진다(지도에서 한 색).
 */
export function traceDepthsOf(summary: SummaryLike | null | undefined): Map<string, TraceDepthClass> {
  const out = new Map<string, TraceDepthClass>()
  for (const g of summary?.groups ?? []) {
    if (g.group !== 'FLOOD_TRACE') continue
    for (const it of g.items ?? []) {
      if (!it.object_id) continue
      const c = traceDepthClass(it.key_attributes?.find((a) => a.key === 'flood_depth_m')?.value)
      if (c) out.set(it.object_id, c)
    }
  }
  return out
}

/** 범례 한 칸. */
export interface DepthKey {
  key: string
  color: string
  text: string
}

/**
 * 지도 범례의 침수심 칸 — 침수지도 등급(T3Q 구간 이름)과 침수흔적 단계를 얕은 차례로.
 * 한 갈래만 있으면 「침수심 …」, 둘 다 있으면 같은 색이 다른 구간을 뜻할 수 있어 「침수지도 …」·「침수흔적 …」 으로 가른다.
 */
export function depthKeys(maps: readonly { grade: string; label: string }[], traces: readonly TraceDepthClass[]): DepthKey[] {
  const both = maps.length > 0 && traces.length > 0
  const mapKeys = [...maps]
    .filter((d) => d.grade in FloodMapDepthColor)
    .sort((a, b) => a.grade.localeCompare(b.grade))
    .map((d) => ({ key: `map:${d.grade}`, color: FloodMapDepthColor[d.grade], text: `${both ? '침수지도' : '침수심'} ${d.label}` }))
  const traceKeys = [...traces]
    .sort((a, b) => a.min - b.min)
    .map((c) => ({ key: `trace:${c.grade}`, color: c.color, text: `${both ? '침수흔적' : '침수심'} ${c.label}` }))
  return [...mapKeys, ...traceKeys]
}
