// 위성영상 재기획(FUN-UFR-802001~802004) — 묶음 모으기 · 비교 태그 · 비교 창 상한 · 메타데이터.
import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import {
  MaxWindows,
  clearExcluded,
  firstView,
  gridCluster,
  groupSets,
  hasLabel,
  imageCount,
  metaRows,
  openWindow,
  phaseTable,
  placeSets,
  setTags,
  setsIn,
  shotText,
  sliderKey,
  unionBox,
  viewImages,
  windowNo,
  type SatItem,
} from '@/lib/satSets'

const box = [128.1, 35.5, 128.2, 35.6]
const img = (set: string, phase: string, extra: Partial<SatItem> = {}): SatItem => ({
  image_id: `${set}-${phase}`,
  set_id: set,
  phase,
  location_group: '라마53_0303',
  registration: { bbox: box },
  captured_at: '2020-07-28T06:24:03+09:00',
  ...extra,
})

describe('groupSets — T3Q 영상을 묶음(set_id)으로', () => {
  it('groupSets_같은묶음세시점_한묶음세장', () => {
    const [s, ...rest] = groupSets([img('A', 'PRE'), img('A', 'EVENT'), img('A', 'POST')])
    assert.equal(rest.length, 0)
    assert.equal(s.id, 'A')
    assert.equal(imageCount(s), 3)
    assert.deepEqual(s.bbox, box)
    assert.ok(Math.abs(s.at[0] - 35.55) < 1e-9 && Math.abs(s.at[1] - 128.15) < 1e-9)
  })

  it('groupSets_범위없는묶음_지도에둘수없어뺀다', () => {
    const sets = groupSets([img('A', 'EVENT', { registration: null, footprint: null }), img('B', 'EVENT')])
    assert.deepEqual(sets.map((s) => s.id), ['B'])
  })

  it('groupSets_등록범위없으면_재난중footprint', () => {
    const fp = [127, 36, 127.1, 36.1]
    const [s] = groupSets([img('A', 'PRE', { registration: null, footprint: null }), img('A', 'EVENT', { registration: null, footprint: { bbox: fp } })])
    assert.deepEqual(s.bbox, fp)
  })

  it('groupSets_모르는시점_뺀다', () => {
    assert.equal(groupSets([img('A', 'DURING')]).length, 0)
  })

  it('placeSets_범위없는묶음만_noBox로센다', () => {
    const r = placeSets([
      img('A', 'PRE', { registration: null, footprint: null }),
      img('A', 'EVENT', { registration: null, footprint: null }),
      img('B', 'EVENT'),
      img('C', 'DURING'),
    ])
    assert.deepEqual(r.sets.map((s) => s.id), ['B'])
    assert.equal(r.noBox, 1)
  })
})

describe('setTags — 비교 태그', () => {
  it('setTags_세장_세태그모두누름', () => {
    const [s] = groupSets([img('A', 'PRE'), img('A', 'EVENT'), img('A', 'POST')])
    assert.deepEqual(setTags(s).map((t) => [t.label, t.enabled]), [
      ['재난 전·중', true],
      ['재난 중·후', true],
      ['재난 전·후', true],
    ])
  })

  it('setTags_재난후없음_후가든태그는회색', () => {
    const [s] = groupSets([img('A', 'PRE'), img('A', 'EVENT')])
    assert.deepEqual(setTags(s).map((t) => [t.label, t.enabled]), [
      ['재난 전·중', true],
      ['재난 중·후', false],
      ['재난 전·후', false],
    ])
    assert.deepEqual(firstView(s), { kind: 'pair', pair: 'PRE-EVENT' })
  })

  it('setTags_한장뿐_비교없이그시점하나', () => {
    const [s] = groupSets([img('A', 'POST')])
    const tags = setTags(s)
    assert.deepEqual(tags.map((t) => [t.label, t.enabled]), [['재난 후', true]])
    assert.deepEqual(firstView(s), { kind: 'single', phase: 'POST' })
    assert.deepEqual(viewImages(s, firstView(s)).map((x) => x.image_id), ['A-POST'])
  })

  it('setTags_중후만_첫보기는중후', () => {
    const [s] = groupSets([img('A', 'EVENT'), img('A', 'POST')])
    assert.deepEqual(firstView(s), { kind: 'pair', pair: 'EVENT-POST' })
    assert.deepEqual(viewImages(s, firstView(s)).map((x) => x.phase), ['EVENT', 'POST'])
  })
})

describe('openWindow — 비교 창은 3개까지', () => {
  const v = { kind: 'pair', pair: 'PRE-EVENT' } as const
  it('openWindow_세개열림_네번째는열지않고full', () => {
    let list = openWindow([], 'A', v).list
    list = openWindow(list, 'B', v).list
    list = openWindow(list, 'C', v).list
    assert.equal(list.length, MaxWindows)
    const r = openWindow(list, 'D', v)
    assert.equal(r.full, true)
    assert.deepEqual(r.list.map((w) => w.setId), ['A', 'B', 'C'])
  })

  it('openWindow_같은묶음_새창없이보기만바꾼다', () => {
    const list = openWindow(openWindow([], 'A', v).list, 'B', v).list
    const r = openWindow(list, 'A', { kind: 'pair', pair: 'PRE-POST' })
    assert.equal(r.full, false)
    assert.equal(r.list.length, 2)
    assert.deepEqual(r.list[0].view, { kind: 'pair', pair: 'PRE-POST' })
    assert.equal(windowNo(r.list, 'B'), 2)
    assert.equal(windowNo(r.list, 'Z'), 0)
  })

  it('openWindow_셋이어도같은묶음은_보기를바꿀수있다', () => {
    const list = ['A', 'B', 'C'].reduce((l, id) => openWindow(l, id, v).list, [] as ReturnType<typeof openWindow>['list'])
    assert.equal(openWindow(list, 'C', { kind: 'single', phase: 'PRE' }).full, false)
  })
})

describe('메타데이터 — T3Q 값 그대로', () => {
  it('metaRows_phaseTable_값있음_공통줄과영상마다한칸', () => {
    const a = img('A', 'PRE', {
      satellite: 'Sentinel-1B',
      sensor: 'C-SAR',
      product_type: 'GRD IW (VV·VH) σ⁰ dB',
      gsd_m: 10,
      orbit: { relative: 61, direction: 'DESCENDING' },
      incidence_angle_deg: 45.31,
      rain_4day_mm: 74.5,
      rain_station: '대병',
      rain_station_distance_km: 15,
    })
    const b = img('A', 'EVENT', { captured_at: '2020-08-09T06:24:00+09:00', incidence_angle_deg: null, rain_4day_mm: null })
    assert.deepEqual(metaRows([a, b]), [
      ['위성', 'Sentinel-1B · C-SAR'],
      ['산출물', 'GRD IW (VV·VH) σ⁰ dB'],
      ['해상도', '10m'],
      ['궤도', '상대궤도 61 · 하강'],
    ])
    assert.deepEqual(phaseTable([a, b]), {
      head: ['재난 전', '재난 중'],
      rows: [
        ['촬영 일시', ['2020.07.28 06:24', '2020.08.09 06:24']],
        ['입사각', ['45.31°', '—']],
        ['4일 누적 강수량', ['74.5mm', '—']],
        ['관측소', ['대병 15km', '—']],
      ],
    })
  })

  it('metaRows_값없음_대시', () => {
    const rows = metaRows([{ image_id: 'x', phase: 'POST' }])
    assert.deepEqual(rows.map((r) => r[1]), ['—', '—', '—', '—'])
    assert.deepEqual(phaseTable([{ image_id: 'x', phase: 'POST' }]).head, ['재난 후'])
    assert.deepEqual(metaRows([]), [])
  })

  it('shotText_형식별', () => {
    assert.equal(shotText('2020-07-28T06:24:03+09:00'), '2020.07.28 06:24')
    assert.equal(shotText('2020-07-28'), '2020.07.28')
    assert.equal(shotText(null), '—')
    assert.equal(shotText('7월 말'), '7월 말')
  })

  it('hasLabel_T3Q가있다고할때만', () => {
    assert.equal(hasLabel([img('A', 'PRE', { labels: { available: true } })]), true)
    assert.equal(hasLabel([img('A', 'PRE', { labels: { available: false } }), img('A', 'EVENT')]), false)
  })
})

describe('손잡이 · 표식 묶기 · 범위', () => {
  it('sliderKey_화살표10씩_양끝', () => {
    assert.equal(sliderKey(50, 'ArrowLeft'), 40)
    assert.equal(sliderKey(95, 'ArrowRight'), 100)
    assert.equal(sliderKey(3, 'ArrowLeft'), 0)
    assert.equal(sliderKey(50, 'Home'), 0)
    assert.equal(sliderKey(50, 'End'), 100)
    assert.equal(sliderKey(50, 'a'), null)
  })

  it('gridCluster_같은칸은하나로', () => {
    const g = gridCluster(
      [
        { x: 1, y: 1 },
        { x: 30, y: 40 },
        { x: 50, y: 1 },
      ],
      46,
    )
    assert.deepEqual(g.map((c) => c.length).sort(), [1, 2])
  })

  it('unionBox_setsIn_범위', () => {
    assert.equal(unionBox([]), null)
    assert.deepEqual(unionBox([[1, 2, 3, 4], [0, 3, 2, 5]]), [0, 2, 3, 5])
    const sets = groupSets([img('A', 'EVENT'), img('B', 'EVENT', { registration: { bbox: [126, 37, 126.1, 37.1] } })])
    assert.deepEqual(setsIn(sets, [128, 35, 129, 36]).map((s) => s.id), ['A'])
  })
})

describe('clearExcluded', () => {
  it('clearExcluded_학습제외회색_투명하게', () => {
    const px = [128, 128, 128, 90, 240, 70, 40, 190, 30, 90, 200, 150, 250, 200, 0, 190, 0, 0, 0, 0]
    assert.equal(clearExcluded(px), 1)
    assert.deepEqual(px, [128, 128, 128, 0, 240, 70, 40, 190, 30, 90, 200, 150, 250, 200, 0, 190, 0, 0, 0, 0])
  })
  it('clearExcluded_이미투명_세지않음', () => {
    assert.equal(clearExcluded([128, 128, 128, 0]), 0)
  })
})
