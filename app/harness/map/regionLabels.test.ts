// 개발서버 tests/regionLabels.test.ts 를 vitest 로 옮김(내용 그대로 — node:test → vitest). npx vitest run harness/map/regionLabels.test
// 행정구역 이름 겹침 거르기(사용자 지시 2026-12-07) — 작은 구역·겹치는 이름은 숨기고 확대하면 다시 보인다.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { baseMapNameZoom, ownNameShown, visibleLabels, type LabelBox } from '@/lib/regionLabels'

const box = (key: string, x: number, y: number, areaW = 200, areaH = 200): LabelBox => ({
  key,
  x,
  y,
  w: 40,
  h: 14,
  areaW,
  areaH,
})

test('visibleLabels_빈목록_빈집합', () => {
  assert.equal(visibleLabels([]).size, 0)
})

test('visibleLabels_떨어진이름_모두보인다', () => {
  const shown = visibleLabels([box('a', 0, 0), box('b', 100, 0), box('c', 0, 100)])
  assert.deepEqual([...shown].sort(), ['a', 'b', 'c'])
})

test('visibleLabels_이름이구역보다크다_숨긴다', () => {
  assert.equal(visibleLabels([box('좁음', 0, 0, 30, 200)]).has('좁음'), false)
  assert.equal(visibleLabels([box('낮음', 0, 0, 200, 10)]).has('낮음'), false)
})

test('visibleLabels_겹치는이름_큰구역것만남긴다', () => {
  const shown = visibleLabels([box('작은동', 10, 4, 60, 60), box('큰읍', 0, 0, 300, 300)])
  assert.deepEqual([...shown], ['큰읍'])
})

test('visibleLabels_틈보다가깝다_겹친것으로본다', () => {
  // 폭 40 두 이름의 가운데가 42px 떨어지면 틈이 2px — 기본 틈 4px 보다 좁아 하나만 남는다.
  assert.equal(visibleLabels([box('a', 0, 0), box('b', 42, 0)]).size, 1)
  assert.equal(visibleLabels([box('a', 0, 0), box('b', 44, 0)]).size, 2)
})

test('visibleLabels_크기를못잰이름_숨긴다', () => {
  assert.equal(visibleLabels([{ ...box('a', 0, 0), w: 0 }]).size, 0)
})

test('baseMapNameZoom_행정단계별_바탕지도가찍는배율', () => {
  assert.equal(baseMapNameZoom('영천시'), 9)
  assert.equal(baseMapNameZoom('군위군'), 9)
  assert.equal(baseMapNameZoom('부산진구'), 12)
  assert.equal(baseMapNameZoom('금호읍'), 12)
  assert.equal(baseMapNameZoom('화남면'), 12)
  assert.equal(baseMapNameZoom('경상북도'), 7)
})

// 바탕지도는 행정동(중앙동)을 찍고 우리 경계는 법정동이라 이름이 다르다 — 동은 배율로 숨기지 않는다
// (PR #128 개발서버 확인 뒤 사용자 지시 2026-12-07, 전에는 14배율부터 숨겼다).
test('baseMapNameZoom_동_숨기지않는다', () => {
  assert.equal(baseMapNameZoom('완산동'), Number.POSITIVE_INFINITY)
  assert.equal(ownNameShown('녹전동', 18), true)
})

// 위성 이름 겹의 구·읍·면 글자는 거의 투명해 안 보인다 — 위성에서는 숨기지 않는다. 시·군·도는 위성에서도 또렷해 숨긴다.
test('ownNameShown_위성지도_구읍면은보이고시군은숨긴다', () => {
  assert.equal(ownNameShown('화북면', 12, true), true)
  assert.equal(ownNameShown('금호읍', 15, true), true)
  assert.equal(ownNameShown('부산진구', 13, true), true)
  assert.equal(ownNameShown('영천시', 9, true), false)
  assert.equal(ownNameShown('경상북도', 7, true), false)
})

test('ownNameShown_바탕지도가찍기전_보인다', () => {
  assert.equal(ownNameShown('화남면', 11), true)
  assert.equal(ownNameShown('완산동', 13), true)
})

test('ownNameShown_바탕지도가찍는배율부터_숨긴다', () => {
  assert.equal(ownNameShown('화남면', 12), false)
  assert.equal(ownNameShown('부산진구', 13), false)
})
