// 개발서버 tests/mapMeasure.test.ts 를 vitest 로 옮김(내용 그대로 — node:test → vitest). npx vitest run harness/map/measure.test
// 지도 거리·면적·반경 재기 — FUN-UFR-705001 (UFR-004-001-03).
// 사용자가 찍은 점만 재고, 단위는 1 km·1 km² 를 넘으면 바꿔 적는다는 것을 확인한다.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import {
  clickAction,
  distanceBetween,
  EarthRadius,
  formatArea,
  formatDistance,
  keptMeasures,
  keyAction,
  measureHint,
  measureResetKey,
  measureValue,
  nextKind,
  pathLength,
  ringArea,
} from '@/lib/measure'

/** 기대값의 ±비율 안인가. */
function near(actual: number, expected: number, ratio: number): void {
  assert.ok(Math.abs(actual - expected) <= expected * ratio, `${actual} 이(가) ${expected} 의 ±${ratio * 100}% 밖`)
}

/** 1 m 에 해당하는 위도(도). */
const DegPerMeter = 180 / (Math.PI * EarthRadius)

// ── 거리 ──

test('distanceBetween_적도경도1도_약111.19km', () => {
  near(distanceBetween({ lat: 0, lng: 0 }, { lat: 0, lng: 1 }), 111_194.9, 0.0001)
})

test('distanceBetween_같은점_0', () => {
  assert.equal(distanceBetween({ lat: 37.5, lng: 127 }, { lat: 37.5, lng: 127 }), 0)
})

test('pathLength_점이하나뿐_0', () => {
  assert.equal(pathLength([]), 0)
  assert.equal(pathLength([{ lat: 37.5, lng: 127 }]), 0)
})

test('pathLength_꺾은선_구간거리합', () => {
  const a = { lat: 37.5, lng: 127 }
  const b = { lat: 37.51, lng: 127 }
  const c = { lat: 37.51, lng: 127.01 }
  near(pathLength([a, b, c]), distanceBetween(a, b) + distanceBetween(b, c), 1e-12)
})

// ── 넓이 ──

test('ringArea_점이셋미만_0', () => {
  assert.equal(ringArea([{ lat: 0, lng: 0 }, { lat: 0, lng: 1 }]), 0)
})

test('ringArea_적도1km정사각형_약100만m2', () => {
  const d = 1000 * DegPerMeter
  near(ringArea([{ lat: 0, lng: 0 }, { lat: 0, lng: d }, { lat: d, lng: d }, { lat: d, lng: 0 }]), 1_000_000, 0.005)
})

test('ringArea_서울위도1km정사각형_약100만m2', () => {
  const lat = 37.5
  const dLat = 1000 * DegPerMeter
  const dLng = dLat / Math.cos((lat * Math.PI) / 180)
  const square = [
    { lat, lng: 127 },
    { lat, lng: 127 + dLng },
    { lat: lat + dLat, lng: 127 + dLng },
    { lat: lat + dLat, lng: 127 },
  ]
  near(ringArea(square), 1_000_000, 0.005)
})

test('ringArea_찍은방향반대_같은넓이', () => {
  const ring = [{ lat: 37.5, lng: 127 }, { lat: 37.5, lng: 127.01 }, { lat: 37.51, lng: 127.005 }]
  near(ringArea([...ring].reverse()), ringArea(ring), 1e-12)
})

// ── 글자 ──

test('formatDistance_1km미만_m소수한자리', () => {
  assert.equal(formatDistance(609.84), '609.8 m')
  assert.equal(formatDistance(0), '0.0 m')
})

test('formatDistance_1km이상_km소수두자리', () => {
  assert.equal(formatDistance(1000), '1.00 km')
  assert.equal(formatDistance(12_345.6), '12.35 km')
})

test('formatDistance_올림하면1000m_km로', () => {
  assert.equal(formatDistance(999.94), '999.9 m')
  assert.equal(formatDistance(999.96), '1.00 km')
})

test('formatArea_1km2미만_m2소수한자리와쉼표', () => {
  assert.equal(formatArea(79_906.72), '79,906.7 m²')
})

test('formatArea_1km2이상_km2소수두자리', () => {
  assert.equal(formatArea(1_250_000), '1.25 km²')
})

// ── 잰 결과 지우기 — 하나씩 · 모두 · 화면이 바뀌면 모두 ──────────────────────
function fakeLayer() {
  const layer = { removed: 0, remove() { layer.removed += 1 } }
  return layer
}

test('keptMeasures_하나지우기_그것만지도에서떼고개수를알린다', () => {
  const counts: number[] = []
  const kept = keptMeasures<ReturnType<typeof fakeLayer>>((n) => counts.push(n))
  const a = fakeLayer()
  const b = fakeLayer()
  kept.add(a)
  kept.add(b)
  assert.equal(kept.drop(a), true)
  assert.equal(a.removed, 1)
  assert.equal(b.removed, 0)
  assert.equal(kept.size, 1)
  assert.deepEqual(counts, [1, 2, 1])
})

test('keptMeasures_이미지운것_다시지우지않는다', () => {
  const kept = keptMeasures<ReturnType<typeof fakeLayer>>(() => {})
  const a = fakeLayer()
  kept.add(a)
  kept.drop(a)
  assert.equal(kept.drop(a), false)
  assert.equal(a.removed, 1)
})

test('keptMeasures_전체지우기_모두떼고0을알린다', () => {
  const counts: number[] = []
  const kept = keptMeasures<ReturnType<typeof fakeLayer>>((n) => counts.push(n))
  const layers = [fakeLayer(), fakeLayer(), fakeLayer()]
  for (const l of layers) kept.add(l)
  assert.equal(kept.clear(), 3)
  assert.deepEqual(layers.map((l) => l.removed), [1, 1, 1])
  assert.equal(kept.size, 0)
  assert.equal(counts.at(-1), 0)
})

test('keptMeasures_빈목록전체지우기_알리지않는다', () => {
  const counts: number[] = []
  const kept = keptMeasures<ReturnType<typeof fakeLayer>>((n) => counts.push(n))
  assert.equal(kept.clear(), 0)
  assert.deepEqual(counts, [])
})

test('keptMeasures_지도가사라짐_떼지않고목록만비운다', () => {
  const kept = keptMeasures<ReturnType<typeof fakeLayer>>(() => {})
  const a = fakeLayer()
  kept.add(a)
  kept.forget()
  assert.equal(kept.size, 0)
  assert.equal(a.removed, 0)
})

test('measureResetKey_새대화_기준지역_응답본문중하나라도바뀌면_달라진다', () => {
  const base = measureResetKey(0, '26000', 'turn:1')
  assert.equal(measureResetKey(0, '26000', 'turn:1'), base)
  assert.notEqual(measureResetKey(1, '26000', 'turn:1'), base)
  assert.notEqual(measureResetKey(0, '11000', 'turn:1'), base)
  assert.notEqual(measureResetKey(0, '26000', 'turn:2'), base)
  assert.notEqual(measureResetKey(0, '26000', null), base)
})

// ── 재기 흐름 판정 — 끝낼 수 있는가 · 누름 · 키 · 단추 · 안내 ─────────────────
const P = (lat: number, lng: number) => ({ lat, lng })

test('measureValue_점이모자라거나반경길이0_끝낼수없다', () => {
  assert.equal(measureValue('distance', [P(37, 127)]), null)
  assert.equal(measureValue('area', [P(37, 127), P(37, 127.01)]), null)
  assert.equal(measureValue('radius', [P(37, 127)]), null)
  assert.equal(measureValue('radius', [P(37, 127), P(37, 127)]), null)
})

test('measureValue_거리2곳_면적3곳_반경2곳_값을준다', () => {
  assert.equal(measureValue('distance', [P(0, 0), P(0, 1)]), '111.19 km')
  assert.match(measureValue('area', [P(0, 0), P(0, 0.01), P(0.01, 0.01)]) ?? '', /km²|m²/)
  assert.match(measureValue('radius', [P(37, 127), P(37, 127.01)]) ?? '', / (m|km)$/)
})

test('clickAction_마지막점다시누름_거리면적은끝내고반경은흘려보낸다', () => {
  assert.equal(clickAction('distance', 3, true), 'finish')
  assert.equal(clickAction('area', 4, true), 'finish')
  assert.equal(clickAction('radius', 1, true), 'ignore')
})

test('clickAction_새자리누름_점을더하고반경가장자리면끝낸다', () => {
  assert.equal(clickAction('distance', 0, false), 'add')
  assert.equal(clickAction('area', 2, false), 'add')
  assert.equal(clickAction('radius', 0, false), 'add')
  assert.equal(clickAction('radius', 1, false), 'add-finish')
})

test('keyAction_Esc는그만두고_Enter는점이있을때끝낸다', () => {
  assert.equal(keyAction('Escape', 0, { typing: false, onButton: false, modalOpen: false }), 'cancel')
  assert.equal(keyAction('Escape', 2, { typing: false, onButton: true, modalOpen: false }), 'cancel')
  assert.equal(keyAction('Enter', 2, { typing: false, onButton: false, modalOpen: false }), 'finish')
  assert.equal(keyAction('Enter', 0, { typing: false, onButton: false, modalOpen: false }), null)
})

test('keyAction_대화상자열림_Esc와Enter를가로채지않는다', () => {
  assert.equal(keyAction('Escape', 2, { typing: false, onButton: false, modalOpen: true }), null)
  assert.equal(keyAction('Enter', 2, { typing: false, onButton: false, modalOpen: true }), null)
})

test('keyAction_글쓰는중이거나단추위Enter_가로채지않는다', () => {
  assert.equal(keyAction('Escape', 2, { typing: true, onButton: false, modalOpen: false }), null)
  assert.equal(keyAction('Enter', 2, { typing: true, onButton: false, modalOpen: false }), null)
  assert.equal(keyAction('Enter', 2, { typing: false, onButton: true, modalOpen: false }), null)
})

test('nextKind_켜진단추는끄고_다른단추는그것으로바꾼다', () => {
  assert.equal(nextKind('area', 'area'), null)
  assert.equal(nextKind('area', 'radius'), 'radius')
  assert.equal(nextKind(null, 'distance'), 'distance')
})

test('measureHint_점수에따라_다음동작을알린다', () => {
  assert.equal(measureHint('distance', 0), '시작 지점을 누르세요 · Esc 취소')
  assert.equal(measureHint('distance', 1), '마지막 점을 한 번 더 누르면 끝 · Esc 취소')
  assert.equal(measureHint('area', 2), '꼭짓점을 3곳 이상 찍으세요 · Esc 취소')
  assert.equal(measureHint('area', 3), '마지막 점을 한 번 더 누르면 끝 · Esc 취소')
  assert.equal(measureHint('radius', 0), '가운데를 누르세요 · Esc 취소')
  assert.equal(measureHint('radius', 1), '가장자리를 누르면 끝 · Esc 취소')
})
