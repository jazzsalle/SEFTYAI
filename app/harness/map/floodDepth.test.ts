// 개발서버 tests/floodDepth.test.ts(b624f4d)를 vitest 로 옮김
// 침수심 색 기준(FUN-UFR-702002 · 706004) — 침수흔적은 행정안전부 고시 6단계, 침수지도(하천범람·도시침수)는
// 생활안전지도 범례 5단계. 색 값이 기준에서 벗어나면 이 테스트가 실패해야 한다(색을 시안·취향으로 바꾸지 않는다).
import { test } from 'vitest'
import assert from 'node:assert/strict'
import {
  DepthLineColor,
  FloodMapDepthColor,
  TraceDepthClasses,
  depthKeys,
  traceDepthClass,
  traceDepthsOf,
} from '@/lib/floodDepth'
import { DEPTH_GRADES, depthsOf } from '@/components/map/mapStyle'

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join('-')

// ── 기준 색 ──

test('TraceDepthClasses_행안부고시_6단계구간과RGB가같다', () => {
  assert.deepEqual(
    TraceDepthClasses.map((c) => [c.min, c.max, rgb(c.color)]),
    [
      [0, 0.5, '255-255-127'],
      [0.5, 1.0, '223-255-127'],
      [1.0, 1.5, '127-255-191'],
      [1.5, 2.0, '127-200-200'],
      [2.0, 3.0, '127-200-255'],
      [3.0, Number.POSITIVE_INFINITY, '127-127-255'],
    ],
  )
})

test('FloodMapDepthColor_생활안전지도범례_5단계RGB가같다', () => {
  assert.deepEqual(
    Object.entries(FloodMapDepthColor).map(([g, c]) => [g, rgb(c)]),
    [
      ['D1', '255-255-127'],
      ['D2', '191-255-0'],
      ['D3', '0-255-255'],
      ['D4', '191-127-255'],
      ['D5', '255-0-127'],
    ],
  )
})

test('DepthLineColor_등급경계_검은선이다', () => {
  assert.equal(DepthLineColor, '#000000')
})

test('DEPTH_GRADES_침수지도등급목록_색표의등급과같다', () => {
  assert.deepEqual([...DEPTH_GRADES], Object.keys(FloodMapDepthColor))
  // 요약에서 읽는 등급(depthsOf)이 모두 색을 가진다.
  const got = depthsOf({ groups: [{ group: 'FLOOD_MAP', items: DEPTH_GRADES.map((g) => ({ object_id: g, grade: g })) }] })
  assert.deepEqual([...got.keys()], Object.keys(FloodMapDepthColor))
})

// ── 침수흔적 단계 ──

test('traceDepthClass_경계값_이상미만으로나눈다', () => {
  assert.equal(traceDepthClass(0)?.grade, '1')
  assert.equal(traceDepthClass(0.499)?.grade, '1')
  assert.equal(traceDepthClass(0.5)?.grade, '2')
  assert.equal(traceDepthClass(0.806)?.grade, '2')
  assert.equal(traceDepthClass(1.0)?.grade, '3')
  assert.equal(traceDepthClass(1.5)?.grade, '4')
  assert.equal(traceDepthClass(2.0)?.grade, '5')
  assert.equal(traceDepthClass(2.999)?.grade, '5')
  assert.equal(traceDepthClass(3.0)?.grade, '6')
  assert.equal(traceDepthClass(12.4)?.grade, '6')
})

test('traceDepthClass_숫자글자_숫자로읽는다', () => {
  assert.equal(traceDepthClass('1.2')?.grade, '3')
})

test('traceDepthClass_값없음이나잘못된값_단계를짐작하지않는다', () => {
  for (const v of [null, undefined, '', ' ', '—', 'abc', -0.1, Number.NaN, Number.POSITIVE_INFINITY, {}]) {
    assert.equal(traceDepthClass(v), null, String(v))
  }
})

test('traceDepthsOf_요약의침수흔적군_flood_depth_m으로단계를읽는다', () => {
  const got = traceDepthsOf({
    groups: [
      {
        group: 'FLOOD_TRACE',
        items: [
          { object_id: 'FT-1', key_attributes: [{ key: 'area_m2', value: 70777.7 }, { key: 'flood_depth_m', value: 0.806 }] },
          { object_id: 'FT-2', key_attributes: [{ key: 'flood_depth_m', value: null }] },
          { object_id: 'FT-3', key_attributes: [] },
          { object_id: null, key_attributes: [{ key: 'flood_depth_m', value: 1 }] },
        ],
      },
      { group: 'FLOOD_MAP', items: [{ object_id: 'M-1', key_attributes: [{ key: 'flood_depth_m', value: 3 }] }] },
    ],
  })
  assert.deepEqual([...got].map(([id, c]) => [id, c.grade]), [['FT-1', '2']])
})

test('traceDepthsOf_요약없음_빈표', () => {
  assert.equal(traceDepthsOf(null).size, 0)
  assert.equal(traceDepthsOf({ groups: null }).size, 0)
})

// ── 범례 ──

test('depthKeys_침수지도만_침수심이름으로얕은차례', () => {
  assert.deepEqual(
    depthKeys([{ grade: 'D3', label: '1.0~2.0m' }, { grade: 'D1', label: '0.5m 미만' }], []),
    [
      { key: 'map:D1', color: '#FFFF7F', text: '침수심 0.5m 미만' },
      { key: 'map:D3', color: '#00FFFF', text: '침수심 1.0~2.0m' },
    ],
  )
})

test('depthKeys_침수흔적만_고시구간이름으로얕은차례', () => {
  const t = (m: number) => traceDepthClass(m)!
  assert.deepEqual(
    depthKeys([], [t(3.2), t(0.2)]).map((k) => [k.key, k.text]),
    [
      ['trace:1', '침수심 0.5m 미만'],
      ['trace:6', '침수심 3.0m 이상'],
    ],
  )
})

test('depthKeys_둘다있으면_침수지도와침수흔적으로가른다', () => {
  assert.deepEqual(
    depthKeys([{ grade: 'D2', label: '0.5~1.0m' }], [traceDepthClass(0.7)!]).map((k) => k.text),
    ['침수지도 0.5~1.0m', '침수흔적 0.5~1.0m'],
  )
})

test('depthKeys_색표에없는등급_범례에넣지않는다', () => {
  assert.deepEqual(depthKeys([{ grade: 'D9', label: '?' }], []), [])
})
