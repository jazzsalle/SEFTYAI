// 개발서버 nia_ai-frontend/tests/t3qSummary.test.ts(b624f4d) 를 vitest 로 옮김 — 단언 그대로, 이름만 우리 것
/**
 * T3Q 한눈 요약(result.summary) 연결(FUN-UFR-303010) — summary/t3qSummary.
 * 표본은 개발서버 저장 답 실측(2026-12-10)을 줄인 것.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import {
  attributeText,
  conditionParts,
  fromT3qSummary,
  groupUnit,
  hasSummaryTargets,
  needsCaseCards,
} from '@/lib/t3qSummary'

const event = {
  object_id: 'T10107-20250716-0001',
  name: '2025년 7.16.~7.20. 호우',
  category: '호우',
  key_attributes: [
    { label: '재산피해', value: 1245312100000, unit: '원' },
    { label: '이재민', value: null, unit: '명' },
    { label: '사망', value: 23, unit: '명' },
  ],
  similarity: { rank: 1, score: 77.44 },
}

const summary = {
  conditions: {
    region: { name: '경상북도 영천시' },
    disaster_types: [],
    period: { from: '2026-11-09T00:00:00.000Z', to: '2026-12-09T00:00:00.000Z' },
    reference_time: null,
  },
  groups: [
    {
      group: 'SIMILAR_EVENT',
      label: '유사재난 사례',
      count: 10,
      unit: '건',
      by_category: [{ category: '호우', count: 10 }],
      by_grade: [],
      items: [event],
      items_truncated: false,
    },
    {
      group: 'FLOOD_TRACE',
      label: '침수흔적',
      count: 2,
      unit: '건',
      items: [
        { object_id: null, name: null, key_attributes: [] },
        {
          object_id: 'FT-I_55869',
          name: '거제1동지구',
          admin_code: '2647010100',
          admin_name: '부산광역시 연제구 거제동',
          category: '침수흔적',
          key_attributes: [
            { label: '침수 연도', value: 2024 },
            { label: '침수 면적', value: 20027, unit: '㎡' },
          ],
        },
      ],
    },
  ],
}

describe('T3Q 한눈 요약 연결', () => {
  it('값이 없으면 0 으로 바꾸지 않고 「—」, 연도는 끊지 않는다', () => {
    assert.equal(attributeText(null, '명'), '—')
    assert.equal(attributeText(0, '명'), '0명')
    assert.equal(attributeText(2024), '2024')
    assert.equal(attributeText(20027, '㎡'), '20,027㎡')
    assert.equal(attributeText(1245312100000, '원'), '12,453.1억 원')
  })

  it('화면에 적는 개수 단위는 대상은 「곳」으로 통일하고 유사재난 사례만 T3Q 단위(건)를 쓴다(감리 FC-011)', () => {
    const s = fromT3qSummary(summary, [])!
    assert.deepEqual(s.groups.map((g) => [g.key, g.unit, groupUnit(g)]), [
      ['SIMILAR_EVENT', '건', '건'],
      ['FLOOD_TRACE', '건', '곳'],
    ])
    assert.equal(groupUnit({ key: 'RISK_AREA', unit: '건' }), '곳')
    assert.equal(groupUnit({ key: 'SIMILAR_EVENT' }), '건')
  })

  it('군 순서·전체 건수는 T3Q 값 그대로, 유사사례는 순위·점수를 담는다', () => {
    const s = fromT3qSummary(summary, [])!
    assert.deepEqual(s.groups.map((g) => [g.short, g.count, g.unit]), [
      ['유사재난 사례', 10, '건'],
      ['침수흔적', 2, '건'],
    ])
    assert.equal(s.total, 12)
    const [row] = s.groups[0].rows
    assert.deepEqual([row.rank, row.score], [1, 77.44])
    assert.deepEqual(row.attrs, [
      { label: '재산피해', value: '12,453.1억 원' },
      { label: '이재민', value: '—' },
      { label: '사망', value: '23명' },
    ])
    assert.deepEqual(s.groups[0].byCategory, [['호우', 10]])
  })

  it('빈 항목은 줄을 세우지 않고 수만 알린다. 법정동·답의 ref 는 이어 둔다', () => {
    const ref = { ref: 'r1', entity_type: 'RISK_AREA', entity_id: 'FT-I_55869', display_name: '거제1동지구' }
    const g = fromT3qSummary(summary, [ref])!.groups[1]
    assert.equal(g.rows.length, 1)
    assert.equal(g.hidden, 1)
    assert.equal(g.rows[0].adminCode, '2647010100')
    assert.equal(g.rows[0].ref, ref)
    assert.equal(g.rows[0].f['attr:침수 면적'], '20,027㎡')
    assert.deepEqual(g.cols?.map((c) => c.label), ['분류', '행정구역', '침수 연도', '침수 면적'])
  })

  it('조건 줄 — 기준지역 · 재난유형 · 기간 · 기준시각 중 있는 것', () => {
    assert.deepEqual(conditionParts(summary.conditions), ['경상북도 영천시', '2026.11.09~2026.12.09'])
    assert.deepEqual(conditionParts({ disaster_types: ['호우', '태풍'], reference_time: '2026-12-09T14:00:00' }), [
      '호우·태풍',
      '2026.12.09 14:00 기준',
    ])
  })

  it('담긴 대상이 없으면 요약을 만들지 않고, refs 가 있어도 summary 를 따른다', () => {
    assert.equal(fromT3qSummary({ groups: [] }, []), null)
    assert.equal(hasSummaryTargets({ summary: { groups: [] }, refs: [{}] }), false)
    assert.equal(hasSummaryTargets({ summary, refs: [] }), true)
    assert.equal(hasSummaryTargets({ refs: [{}] }), true)
    assert.equal(hasSummaryTargets({ refs: [] }), false)
  })

  it('답 표로 만드는 유사사례 카드는 summary 에 없거나 잘렸을 때만', () => {
    assert.equal(needsCaseCards(undefined), true)
    assert.equal(needsCaseCards(summary), false)
    assert.equal(needsCaseCards({ groups: [{ group: 'SIMILAR_EVENT', items_truncated: true }] }), true)
  })
})

describe('v1.1 요약 칸(FUN-UFR-303010)', () => {
  const one = (items: unknown[], extra: Record<string, unknown>[] = []) =>
    fromT3qSummary({ groups: [{ group: 'SIMILAR_EVENT', count: 10, items: items as never }, ...(extra as never[])] }, [])!

  it('금액은 원 칸만 쓰고, 천원 칸만 온 값은 버리지 않는다', () => {
    const s = one([
      {
        object_id: 'E-1',
        name: '호우',
        key_attributes: [
          { key: 'property_damage', label: '재산피해', value: 506300000, unit: '원' },
          { key: 'property_damage_krw_thousand', label: '재산피해(천원)', value: 506300, unit: '천원' },
          { key: 'recovery_krw_thousand', label: '복구액(천원)', value: 100, unit: '천원' },
        ],
      },
    ])
    assert.deepEqual(s.groups[0].rows[0].attrs!.map((a) => a.label), ['재산피해', '복구액(천원)'])
  })

  it('등급 칸은 「등급」 열 하나로 보인다', () => {
    const s = one([{ object_id: 'SL-1', name: '급경사지', key_attributes: [{ key: 'grade', label: '위험등급', value: 'E' }] }])
    assert.equal(s.groups[0].rows[0].grade, 'E')
    assert.deepEqual(s.groups[0].rows[0].attrs, [])
    assert.deepEqual(s.groups[0].cols!.map((c) => c.label), ['분류'])
  })

  it('등급 칸의 값이 항목 등급과 다르면 버리지 않는다', () => {
    const s = one([{ object_id: 'SL-2', name: '급경사지', grade: 'D', key_attributes: [{ key: 'grade', label: '위험등급', value: 'E' }] }])
    assert.equal(s.groups[0].rows[0].grade, 'D')
    assert.deepEqual(s.groups[0].rows[0].attrs, [{ label: '위험등급', value: 'E' }])
  })

  it('「표로 보기」 열은 key 로 세운다 — 붕괴위험지역·급경사지 점수는 「위험도 점수」 한 칸, 카드 이름표는 그대로', () => {
    const s = fromT3qSummary(
      {
        groups: [
          {
            group: 'RISK_AREA',
            count: 3,
            items: [
              { object_id: 'CRA-1', name: '붕괴', category: '붕괴위험지역', key_attributes: [{ key: 'score', label: '위험도 점수', value: 81, unit: '점' }] },
              { object_id: 'SL-1', name: '급경사', category: '급경사지', key_attributes: [{ key: 'score', label: '재해위험도 점수', value: 72, unit: '점' }, { key: 'type', label: '종류', value: '자연' }] },
              { object_id: 'SL-2', name: '급경사2', category: '급경사지', key_attributes: [{ key: 'score', label: '재해위험도 점수', value: null, unit: '점' }] },
            ],
          },
        ],
      },
      [],
    )!
    const g = s.groups[0]
    assert.deepEqual(g.cols!.map((c) => c.label), ['분류', '위험도 점수', '종류'])
    assert.deepEqual(g.rows.map((r) => r.f['attr:위험도 점수']), ['81점', '72점', '—'])
    assert.deepEqual(g.rows[1].attrs, [{ label: '재해위험도 점수', value: '72점' }, { label: '종류', value: '자연' }])
    assert.equal(g.rows[1].attrKeys!.score, '위험도 점수')
  })

  it('key 가 다른 칸은 합치지 않는다', () => {
    const s = one([
      { object_id: 'A', name: 'a', key_attributes: [{ key: 'project_period', label: '정비 사업기간', value: '2020~2024' }] },
      { object_id: 'B', name: 'b', key_attributes: [{ key: 'project_start_year', label: '사업 시작연도', value: 2020 }] },
    ])
    assert.deepEqual(s.groups[0].cols!.map((c) => c.label), ['분류', '정비 사업기간', '사업 시작연도'])
  })

  it('침수지도 표는 Figma 대로 — 코드 칸 · 분류와 같은 「지도 구분」 · 등급과 같은 「침수심 등급」을 빼고 값은 byKey 에 남긴다', () => {
    const s = fromT3qSummary(
      {
        groups: [
          {
            group: 'FLOOD_MAP',
            count: 1,
            items: [
              {
                object_id: 'FM-1',
                name: '구역',
                grade: 'D1',
                category: '지방하천 하천범람지도',
                key_attributes: [
                  { key: 'map_type_label', label: '지도 구분', value: '지방하천 하천범람지도' },
                  { key: 'map_type', label: '지도 구분 코드', value: 'RIVER_FLOOD_LOCAL' },
                  { key: 'flood_frequency_yr', label: '빈도', value: 100, unit: '년' },
                  { key: 'depth_grade', label: '침수심 등급', value: 'D1' },
                  { key: 'depth_grade_label', label: '침수심 구간', value: '0.5m 미만' },
                  { key: 'sigungu_code', label: '시군구 코드', value: '47230' },
                ],
              },
            ],
          },
        ],
      },
      [],
    )!
    const g = s.groups[0]
    assert.deepEqual(g.cols!.map((c) => c.label), ['분류', '빈도', '침수심 구간'])
    assert.deepEqual(g.rows[0].attrs!.map((a) => a.label), ['빈도', '침수심 구간'])
    assert.equal(g.rows[0].byKey!.map_type, 'RIVER_FLOOD_LOCAL')
    assert.equal(g.rows[0].byKey!.depth_grade, 'D1')
  })

  it('지하차도 「침수 위험 등급」은 「등급」과 같은 값이면 칸을 두지 않는다 — 다르면 둔다', () => {
    const s = one([
      { object_id: 'UP-1', name: '지하차도1', grade: '4', key_attributes: [{ key: 'disaster_grade', label: '침수 위험 등급', value: '4' }, { key: 'u_shaped', label: 'U형', value: '예' }] },
      { object_id: 'UP-2', name: '지하차도2', grade: '3', key_attributes: [{ key: 'disaster_grade', label: '침수 위험 등급', value: '2' }] },
    ])
    const g = s.groups[0]
    assert.deepEqual(g.rows[0].attrs, [{ label: 'U형', value: '예' }])
    assert.deepEqual(g.rows[1].attrs, [{ label: '침수 위험 등급', value: '2' }])
  })

  it('침수지도 수는 대상 총수에 더하지 않는다', () => {
    const map = { group: 'FLOOD_MAP', count: 9, items: [{ object_id: 'FM-1', name: '구역' }] }
    assert.equal(one([{ object_id: 'E-1', name: '호우' }], [map]).total, 10)
    assert.equal(fromT3qSummary({ groups: [map] }, [])!.total, 9)
  })
})
