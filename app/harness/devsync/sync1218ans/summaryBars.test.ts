// 개발서버 nia_ai-frontend/tests/summaryBars.test.ts(b624f4d) 를 vitest 로 옮김 — 단언 그대로, 이름만 우리 것
/**
 * summary 에 없는 막대·점검표 값 채우기(FUN-UFR-303010 예외 · 303009) — summary/bars.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import { byPeople, floodMapBars, foldCounts, hasLevel, isDated, missingNotes, pageable, pageRows, withBars, type BarLoaders } from '@/lib/summaryBars'
import { fromT3qSummary, type T3qSummaryItem } from '@/lib/t3qSummary'

const columns = {
  trace: [{ key: 'date', label: '호우 일자' }],
  gantt: [{ key: 'from', label: '사업 시작' }],
  check: [{ key: 'barrier_form', label: '차단시설' }, { key: 'u_shaped', label: 'U형' }],
  gauge: [{ key: 'l07', label: '대응수위 0.7' }],
  score: [],
  collapse: [],
  reservoir: [],
  river: [],
  names: [],
  cards: [],
}

function loaders(over: Partial<BarLoaders> = {}): BarLoaders & { asked: string[] } {
  const asked: string[] = []
  return {
    asked,
    columns,
    detail: async (g) => {
      for (const r of g.rows) {
        asked.push(r.id)
        if (g.block === 'check') r.f.u_shaped = 'Y'
        if (g.block === 'gauge') r.f.l07 = 3.1
      }
    },
    traces: async (ids) => ids.map((id) => ({ flood_trace_id: id, started_on: '2024-09-21' })),
    ...over,
  }
}

const item = (object_id: string, category: string, key_attributes: unknown[] = []) =>
  ({ object_id, name: object_id, category, key_attributes }) as never

const answer = fromT3qSummary(
  {
    groups: [
      {
        group: 'RISK_AREA',
        label: '위험·취약지역',
        count: 12,
        by_category: [
          { category: '홍수취약지구', count: 10 },
          { category: '자연재해위험개선지구', count: 1 },
          { category: '산사태취약지역', count: 1 },
        ],
        items: [
          ...Array.from({ length: 10 }, (_, i) => item(`HZ-${i}`, '홍수취약지구')),
          item('HZ-90', '자연재해위험개선지구', [{ label: '정비 사업기간', value: '2023~2028' }]),
          item('LS-1', '산사태취약지역'),
        ],
      },
      {
        group: 'FLOOD_TRACE',
        label: '침수흔적',
        count: 1,
        items: [item('FT-I_1', '침수흔적', [{ label: '침수 면적', value: 20027, unit: '㎡' }, { label: '침수심', value: 1, unit: 'm' }])],
      },
    ],
  },
  [],
)!

describe('한눈 요약 막대·점검표', () => {
  it('막대를 그리는 분류만 앞 8곳을 묻고, 개수는 T3Q 분류별 개수', async () => {
    const l = loaders()
    const out = await withBars(answer, l)
    const parts = out.groups[0].parts!
    assert.deepEqual(parts.map((p) => [p.block, p.count, p.rows.length]), [
      ['gauge', 10, 8],
      ['gantt', 1, 1],
    ])
    assert.ok(!l.asked.includes('LS-1'))
    assert.ok(!l.asked.includes('HZ-9'))
  })

  it('사업기간은 summary 값을 쓰고, 표 칸은 summary 칸 뒤에 잇는다', async () => {
    const out = await withBars(answer, loaders())
    const gantt = out.groups[0].parts!.find((p) => p.block === 'gantt')!
    assert.deepEqual([gantt.rows[0].f.from, gantt.rows[0].f.to], [2023, 2028])
    assert.ok(out.groups[0].cols!.some((c) => c.key === 'l07'))
    assert.equal(out.groups[0].rows.find((r) => r.id === 'HZ-0')!.f.l07, 3.1)
  })

  it('침수흔적은 면적·침수심을 summary 에서, 호우 일자를 T3Q-30 에서', async () => {
    const [part] = (await withBars(answer, loaders())).groups[1].parts!
    assert.deepEqual([part.block, part.rows[0].f.area, part.rows[0].f.depth, part.rows[0].f.date], ['trace', 20027, 1, '2024-09-21'])
  })

  it('값을 받지 못하면 블록을 세우지 않고 목록에 둔다. summary 가 준 값만으로는 세운다', async () => {
    const out = await withBars(
      answer,
      loaders({
        detail: () => Promise.reject(new Error('x')),
        traces: () => Promise.reject(new Error('x')),
      }),
    )
    assert.deepEqual(out.groups[0].parts!.map((p) => p.block), ['gantt'])
    assert.equal(out.groups[1].parts![0].rows[0].f.depth, 1)
    assert.equal(answer.groups[0].parts, undefined)
    assert.equal(answer.groups[0].rows[0].f.l07, undefined)
  })
})

describe('급경사지 점수 막대 더 보기(감리 FC-010)', () => {
  const attr = (key: string, label: string, value: unknown) => ({ key, label, value })
  const slope = (id: string, score: number) =>
    item(id, '급경사지', [attr('score', '위험도 점수', score), attr('latest_inspection_date', '최근 점검일', '2026-01-01'), attr('latest_inspection_result', '점검 결과', 'C')])
  const make = (items: T3qSummaryItem[]) =>
    fromT3qSummary({ groups: [{ group: 'RISK_AREA', label: '위험·취약지역', count: items.length, items }] }, [])!

  it('값이 summary 로 다 와 있으면 25곳 전부를 블록 줄로 두고 상세는 묻지 않는다', async () => {
    const l = loaders()
    const out = await withBars(make(Array.from({ length: 25 }, (_, i) => slope(`SL-${i}`, 40 + i))), l)
    const [part] = out.groups[0].parts!
    assert.deepEqual([part.block, part.rows.length, part.count], ['score', 25, 25])
    assert.equal(part.rows[24].f.score, 64)
    assert.deepEqual(l.asked, [])
  })

  it('값이 일부만 와 있으면 앞 8곳만 상세로 묻는다', async () => {
    const l = loaders({ detail: async (g) => g.rows.forEach((r) => (r.f.score = 50)) })
    const partial = Array.from({ length: 12 }, (_, i) => item(`SL-${i}`, '급경사지', [attr('score', '위험도 점수', 40)]))
    const out = await withBars(make(partial), l)
    assert.equal(out.groups[0].parts![0].rows.length, 8)
  })

  it('제목은 25곳인데 요약에 12곳만 담겼으면 빠진 13곳과 전체 개수를 알린다', () => {
    assert.deepEqual(missingNotes(25, 12, 12, '곳'), [
      '(13곳은 요약에 담기지 않아 표시할 수 없습니다. 전체 25곳은 지도에서 확인하세요)',
    ])
    assert.deepEqual(missingNotes(12, 12, 12, '곳'), [])
    assert.deepEqual(missingNotes(10, 12, 12, '곳'), [])
  })

  it('요약에는 담겼지만 점수가 없는 곳은 「담기지 않음」이 아니라 「점수 없음」으로 따로 센다', () => {
    assert.deepEqual(missingNotes(12, 12, 9, '곳'), ['(3곳은 점수가 없어 막대로 그리지 않았습니다)'])
    assert.deepEqual(missingNotes(25, 12, 9, '곳'), [
      '(13곳은 요약에 담기지 않아 표시할 수 없습니다. 전체 25곳은 지도에서 확인하세요)',
      '(3곳은 점수가 없어 막대로 그리지 않았습니다)',
    ])
  })

  it('요약에 없고 대상 목록에만 있는 급경사지는 점수 없이 이름만 싣고, 안내는 이름만 표시한다고 바꾼다', async () => {
    const refs = Array.from({ length: 25 }, (_, i) => ({ ref: `r${i}`, entity_type: 'RISK_AREA', entity_id: `SL-${i}`, display_name: `급경사지${i}` }))
    const listed = Array.from({ length: 12 }, (_, i) => slope(`SL-${i}`, 40 + i))
    const given = fromT3qSummary({ groups: [{ group: 'RISK_AREA', label: '위험·취약지역', count: 25, items: listed }] }, refs)!
    assert.equal(given.groups[0].unlisted?.length, 13)
    assert.equal(given.groups[0].unlisted?.[0], '급경사지12')
    const out = await withBars(given, loaders())
    assert.equal(out.groups[0].parts![0].unlisted?.length, 13)
    assert.deepEqual(missingNotes(25, 12, 12, '곳', 13), ['(13곳은 요약에 점수가 담기지 않아 이름만 표시합니다)'])
  })

  it('요약에 다 있거나 급경사지가 아니면 이름만 싣는 곳이 없다', () => {
    const refs = [{ ref: 'r1', entity_type: 'RISK_AREA', entity_id: 'SL-1', display_name: 'A' }, { ref: 'r2', entity_type: 'RISK_AREA', entity_id: 'HZ-9', display_name: 'B' }]
    const all = fromT3qSummary({ groups: [{ group: 'RISK_AREA', count: 1, items: [slope('SL-1', 50)] }] }, refs)!
    assert.equal(all.groups[0].unlisted, undefined)
  })

  it('처음 8곳만 보이고 나머지는 더 보기로 펼친다', () => {
    const rows = Array.from({ length: 25 }, (_, i) => i)
    assert.deepEqual([pageRows(rows, false).shown.length, pageRows(rows, false).rest], [8, 17])
    assert.deepEqual([pageRows(rows, true).shown.length, pageRows(rows, true).rest], [25, 17])
    assert.deepEqual([pageRows([1, 2, 3], false).shown.length, pageRows([1, 2, 3], false).rest], [3, 0])
  })
})

describe('표로 보기 겹치는 칸(FUN-UFR-303010)', () => {
  const attr = (key: string, label: string, value: unknown, unit?: string) => ({ key, label, value, unit })
  const given = fromT3qSummary(
    {
      groups: [
        {
          group: 'RISK_AREA',
          label: '위험·취약지역',
          count: 2,
          items: [
            item('HZ-1', '홍수취약지구', [attr('response_level_07', '대응수위(0.7)', 4.31, 'm')]),
            item('HZ-2', '홍수취약지구', [attr('response_level_07', '대응수위(0.7)', null, 'm')]),
          ],
        },
      ],
    },
    [],
  )!

  it('summary 가 같은 열쇠의 값을 주면 블록 칸을 더 세우지 않고, 빈 곳만 상세 값으로 채운다', async () => {
    const [g] = (await withBars(given, loaders())).groups
    assert.deepEqual(g.cols!.map((c) => c.label), ['분류', '대응수위(0.7)'])
    assert.deepEqual(g.rows.map((r) => r.f['attr:대응수위(0.7)']), ['4.31m', '3.1m'])
  })

  it('summary 에 그 값이 없으면 블록 칸을 그대로 세운다', async () => {
    const bare = fromT3qSummary({ groups: [{ group: 'RISK_AREA', count: 1, items: [item('HZ-3', '홍수취약지구')] }] }, [])!
    const [g] = (await withBars(bare, loaders())).groups
    assert.deepEqual(g.cols!.map((c) => c.label), ['분류', '대응수위 0.7'])
  })
})

describe('한눈 요약 막대 — summary 열쇠(SUM-0.2)', () => {
  const k = (key: string, value: unknown) => ({ key, label: key, value })
  const keyed = fromT3qSummary(
    {
      groups: [
        {
          group: 'RISK_AREA',
          label: '위험·취약지역',
          count: 2,
          by_grade: [{ grade: '가', count: 2 }],
          items: [
            item('HZ-1', '홍수취약지구', [k('river_name', '금호강'), k('warning_station', null), k('response_level_07', 70.9), k('response_level_09', null)]),
            item('HZ-2', '홍수취약지구', [k('river_name', '신녕천'), k('warning_station', null), k('response_level_07', 3.1), k('response_level_09', 4.2)]),
          ],
        },
        {
          group: 'FLOOD_TRACE',
          label: '침수흔적',
          count: 1,
          items: [item('FT-I_1', '침수흔적', [k('started_on', '2025-07-16'), k('flood_event_name', null), k('cause', null), k('area_m2', 100), k('flood_depth_m', 0.5)])],
        },
      ],
    },
    [],
  )!

  it('상세를 묻지 않고 summary 값으로 그리며, 등급별 개수도 T3Q 것', async () => {
    let calls = 0
    const out = await withBars(
      keyed,
      loaders({
        detail: async () => void calls++,
        traces: async () => {
          calls++
          return []
        },
      }),
    )
    assert.equal(calls, 0)
    const gauge = out.groups[0].parts![0]
    assert.deepEqual([gauge.rows[0].f.river, gauge.rows[0].f.l07, gauge.rows[0].f.l09], ['금호강', 70.9, null])
    assert.deepEqual(gauge.byGrade, [['가', 2]])
    const trace = out.groups[1].parts![0]
    assert.deepEqual([trace.rows[0].f.date, trace.rows[0].f.area, trace.rows[0].f.depth], ['2025-07-16', 100, 0.5])
  })
})

describe('침수지도 막대 두 칸(Figma 203001 4510:3846)', () => {
  const fm = (id: string, depth: string, area: number | null, freq = 100) => ({
    object_id: id,
    name: `영천시 지방하천 하천범람지도 ${depth}`,
    grade: 'D1',
    category: '지방하천 하천범람지도',
    key_attributes: [
      { key: 'flood_frequency_yr', label: '빈도', value: freq, unit: '년' },
      { key: 'area_m2', label: '면적', value: area, unit: '㎡' },
    ],
  })
  it('면적은 넓은 순 · 받은 값 그대로, 등급은 by_grade 차례대로 건수', () => {
    const s = fromT3qSummary(
      { groups: [{ group: 'FLOOD_MAP', count: 3, by_grade: [{ grade: 'D1', count: 2 }, { grade: 'D2', count: 1 }], items: [fm('A', '0.5m 미만', 2625845), fm('B', '0.5~1.0m', 8703313), fm('C', '1.0~2.0m', null)] as never }] },
      [],
    )!
    const b = floodMapBars(s.groups[0])
    assert.deepEqual(b.areas, [
      ['영천시 지방하천 하천범람지도 0.5~1.0m', 8703313, '8,703,313㎡'],
      ['영천시 지방하천 하천범람지도 0.5m 미만', 2625845, '2,625,845㎡'],
    ])
    assert.equal(b.frequency, '100')
    assert.deepEqual(b.grades.map((g) => g[2]), ['2건', '1건'])
  })
  it('면적 막대는 자르지 않고 전부 준다 — 화면이 처음 8곳 + 「외 N건 더 보기」로 나눈다', () => {
    const items = Array.from({ length: 15 }, (_, i) => fm(`F${i}`, `${i}`, (i + 1) * 1000))
    const s = fromT3qSummary({ groups: [{ group: 'FLOOD_MAP', count: 15, items: items as never }] }, [])!
    const b = floodMapBars(s.groups[0])
    assert.equal(b.areas.length, 15)
    assert.equal(b.areas[0][1], 15000)
  })

  it('빈도가 여러 가지면 제목에 빈도를 적지 않는다', () => {
    const s = fromT3qSummary({ groups: [{ group: 'FLOOD_MAP', count: 2, items: [fm('A', 'a', 1, 100), fm('B', 'b', 2, 50)] as never }] }, [])!
    assert.equal(floodMapBars(s.groups[0]).frequency, null)
  })
})

describe('foldCounts · pageable — 모듈 「외 N곳 더 보기」(사용자 지시 2026-12-18 · 감리 FC-010 연장)', () => {
  const rows = (n: number, f: Record<string, unknown> = {}) => Array.from({ length: n }, (_, i) => ({ id: `r${i}`, f }))

  it('받은 줄이 8을 넘으면 넘는 수만큼 접고, 대상 수와 같으면 요약에 덜 담긴 수는 0', () => {
    assert.deepEqual(foldCounts({ rows: rows(10), count: 10 }), { rest: 2, notSent: 0 })
    assert.deepEqual(foldCounts({ rows: rows(8), count: 8 }), { rest: 0, notSent: 0 })
  })

  it('T3Q 가 20건까지만 담아 보낸 군은 받지 않은 수를 따로 센다(빈 항목은 받은 것으로)', () => {
    assert.deepEqual(foldCounts({ rows: rows(20), count: 33 }), { rest: 12, notSent: 13 })
    assert.deepEqual(foldCounts({ rows: rows(19), count: 33, hidden: 1 }), { rest: 11, notSent: 13 })
  })

  it('블록이 세우는 줄 수(size)를 주면 그것으로 접고, noMore 면 아무것도 세지 않는다', () => {
    assert.deepEqual(foldCounts({ rows: rows(12), count: 12 }, 6), { rest: 0, notSent: 0 })
    assert.deepEqual(foldCounts({ rows: rows(20), count: 33 }, undefined, true), { rest: 0, notSent: 0 })
  })

  it('값 있는 줄만 세고, 하나도 없으면 이름 목록으로 받은 줄 전부를 센다', () => {
    const mixed = [...rows(9, { l07: 1.2, l09: null }), ...rows(3, { l07: null, l09: null })] as never[]
    assert.equal(pageable((mixed as { f: { l07: unknown; l09: unknown } }[]).filter(hasLevel as never) as never, mixed), 9)
    assert.equal(pageable([], mixed), 12)
  })

  it('사업기간은 시작·끝 해가 숫자인 줄만, 저수지는 하류 인구가 있는 줄을 큰 순으로', () => {
    const g = [{ f: { from: 2020, to: 2025 } }, { f: { from: null, to: 2025 } }] as never[]
    assert.equal(g.filter(isDated as never).length, 1)
    const p = [{ id: 'a', f: { people: 5 } }, { id: 'b', f: { people: null } }, { id: 'c', f: { people: 90 } }] as never[]
    assert.deepEqual((byPeople(p) as { id: string }[]).map((r) => r.id), ['c', 'a'])
  })
})
