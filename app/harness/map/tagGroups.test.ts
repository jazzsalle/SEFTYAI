// 개발서버 tests/tagGroups.test.ts 를 vitest 로 옮김(내용 그대로 — node:test → vitest). npx vitest run harness/map/tagGroups.test
// 강우막대 「119 신고」 이름표 묶기(FUN-UFR-706001 · 사용자 지시 2026-12-07) — 쌓지 않고 겹치는 이름표를 하나로 묶는다.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { groupTags, tagText, type TagPoint } from '@/lib/tagGroups'

const pt = (id: string, x: number, y: number, n = 1): TagPoint => ({ id, x, y, n })

test('groupTags_빈목록_묶음없음', () => {
  assert.deepEqual(groupTags([]), [])
})

test('groupTags_떨어진점_하나씩', () => {
  const g = groupTags([pt('a', 0, 0), pt('b', 300, 0), pt('c', 0, 100)])
  assert.equal(g.length, 3)
  assert.ok(g.every((x) => x.ids.length === 1))
})

test('groupTags_겹치는점_건수많은점이머리이고합을센다', () => {
  const g = groupTags([pt('작은', 10, 5, 1), pt('큰', 0, 0, 4), pt('중간', -30, 8, 2)])
  assert.equal(g.length, 1)
  assert.equal(g[0].lead, '큰')
  assert.equal(g[0].n, 7)
  assert.deepEqual([...g[0].ids].sort(), ['작은', '중간', '큰'])
})

test('groupTags_머리끼리_이름표가겹치지않는다', () => {
  // 몰린 점 여럿 — 남은 머리들은 서로 상자 밖이어야 한다.
  const pts = Array.from({ length: 40 }, (_, i) => pt(`p${i}`, (i * 37) % 200, (i * 53) % 160, (i % 4) + 1))
  const heads = groupTags(pts).map((g) => pts.find((p) => p.id === g.lead)!)
  for (const a of heads)
    for (const b of heads) {
      if (a === b) continue
      assert.ok(Math.abs(a.x - b.x) >= 124 || Math.abs(a.y - b.y) >= 24, `${a.id}·${b.id} 겹침`)
    }
})

test('groupTags_모든점이_한묶음에만', () => {
  const pts = Array.from({ length: 25 }, (_, i) => pt(`p${i}`, (i * 29) % 150, (i * 17) % 90))
  const ids = groupTags(pts).flatMap((g) => g.ids)
  assert.equal(ids.length, 25)
  assert.equal(new Set(ids).size, 25)
})

test('groupTags_세로로떨어지면_묶지않는다', () => {
  assert.equal(groupTags([pt('a', 0, 0), pt('b', 0, 24)]).length, 2)
  assert.equal(groupTags([pt('a', 0, 0), pt('b', 0, 23)]).length, 1)
})

test('tagText_한곳과묶음', () => {
  assert.equal(tagText({ ids: ['a'], n: 2 }), '119 신고 2건')
  assert.equal(tagText({ ids: ['a', 'b', 'c'], n: 12 }), '119 신고 12건 · 3곳')
})
