// 개발서버 nia_ai-frontend/tests/dataGroups.test.ts(b624f4d) 를 vitest 로 옮김 — 단언 그대로, 이름만 우리 것
// 데이터군 탭 재료 — result_groups 를 있는 그대로 옮기는지. 화면설계서 SCR-UNE-203001 9번 · 기능분해도 FUN-UFR-303008.
// 실행: npm test
import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import { buildDataGroups, groupDisplayUnit, MAX_GROUP_TABS, tabGroups, withoutDocumentGroups } from '@/lib/dataGroups'
import { groupUnit } from '@/lib/t3qSummary'
import { mismatchMarks } from '@/lib/dataGroups'

const ref = (id: string, name: string, extra: Record<string, unknown> = {}) =>
  ({ ref: `r-${id}`, entity_id: id, display_name: name, ...extra }) as never

describe('buildDataGroups', () => {
  it('군 이름·개수·순서는 T3Q 가 준 그대로이고, object_ids 를 refs 에서 찾아 이름을 채운다', () => {
    const groups = buildDataGroups(
      [
        { group: 'RISK_AREA', label: '위험·취약지역', count: 1, unit: '건', object_ids: ['HZ-1585'] },
        { group: 'RISK_FACTOR_FACILITY', label: '잠재 위험요소·취약시설', count: 2, unit: '건', object_ids: ['UP-657', 'UP-654'] },
      ],
      [ref('UP-654', '초량제2지하차도'), ref('HZ-1585', '범천2지구'), ref('UP-657', '초량제1지하차도')],
      undefined,
    )
    assert.deepEqual(
      groups.map((g) => [g.key, g.label, g.count, g.items.map((i) => i.name)]),
      [
        ['RISK_AREA', '위험·취약지역', 1, ['범천2지구']],
        ['RISK_FACTOR_FACILITY', '잠재 위험요소·취약시설', 2, ['초량제1지하차도', '초량제2지하차도']],
      ],
    )
  })

  it('유사사례는 T3Q 가 준 순서(유사도 순위)를 지키고 유사도 점수를 받은 값 그대로(반올림 없이) 붙인다 — DF-13', () => {
    const [g] = buildDataGroups(
      [{ group: 'SIMILAR_EVENT', label: '유사재난 사례', count: 2, object_ids: ['E-2', 'E-1'] }],
      [ref('E-1', '2016 호우', { similarity: { rank: 2, score: 87.4 } }), ref('E-2', '2023 호우', { similarity: { rank: 1, score: 100 } })],
      undefined,
    )
    assert.deepEqual(g.items.map((i) => [i.name, i.meta]), [['2023 호우', ['유사도 100']], ['2016 호우', ['유사도 87.4']]])
  })

  it('DOCUMENT 군은 doc_refs 의 document_id 로 찾고, 제목에 쪽이 없으면 붙이며, 주소는 http 만 쓴다', () => {
    const [g] = buildDataGroups(
      [{ group: 'DOCUMENT', label: '근거 문서', count: 3, object_ids: ['DOC-a', 'DOC-b', 'DOC-c'] }],
      [],
      [
        { document_id: 'DOC-a', title: '재해연보', page: 148, url: 'https://t3q/doc/a' },
        { document_id: 'DOC-b', title: '2023_재해연보 p.12', page: 12, url: 'javascript:alert(1)' },
        { document_id: 'DOC-c', title: '표지' },
      ],
    )
    assert.deepEqual(
      g.items.map((i) => [i.name, i.docUrl]),
      [
        ['재해연보 p.148', 'https://t3q/doc/a'],
        ['2023_재해연보 p.12', undefined],
        ['표지', undefined],
      ],
    )
  })

  it('찾지 못한 ID 는 이름을 지어내지 않고 뺀다 — 개수는 T3Q 값 그대로', () => {
    const [g] = buildDataGroups(
      [{ group: 'FLOOD_TRACE', label: '침수흔적', count: 3, object_ids: ['FT-1', 'FT-2', 'FT-3'] }],
      [ref('FT-1', '범천2지구')],
      undefined,
    )
    assert.equal(g.count, 3)
    assert.deepEqual(g.items.map((i) => i.key), ['FT-1'])
  })

  it('목록을 하나도 찾지 못한 군은 빈 탭으로 만들지 않는다', () => {
    assert.deepEqual(buildDataGroups([{ group: 'X', label: '엑스', count: 2, object_ids: ['A', 'B'] }], [], []), [])
  })

  it('조건과 맞지 않는 유사사례는 marks 로 구분하고, 맞거나 모르면 비워 둔다', () => {
    const [g] = buildDataGroups(
      [{ group: 'SIMILAR_EVENT', label: '유사재난 사례', count: 3, object_ids: ['E-1', 'E-2', 'E-3'] }],
      [
        ref('E-1', '경기 호우', { entity_type: 'EVENT', disaster_types: ['호우'], region: { admin_code: '4100000000', name: '경기도' } }),
        ref('E-2', '부산 호우', { entity_type: 'EVENT', disaster_types: ['호우'], region: { admin_code: '2600000000', name: '부산광역시' } }),
        ref('E-3', '미상 우박', { entity_type: 'EVENT', disaster_types: ['우박'], region: null }),
      ],
      undefined,
      (r) => mismatchMarks(r, { regionCode: '2600000000', types: ['호우'] }),
    )
    assert.deepEqual(g.items.map((i) => i.marks), [['다른 지역 · 경기도'], [], ['다른 유형 · 우박']])
  })

  it('탭은 최대 4개 — 근거 문서 군을 뺀 뒤에 자른다', () => {
    const raw = ['A', 'DOCUMENT', 'B', 'C', 'D', 'E'].map((group, i) => ({ group, count: 1, object_ids: [`O-${i}`] }))
    const refs = [0, 2, 3, 4, 5].map((i) => ref(`O-${i}`, `이름${i}`))
    const groups = buildDataGroups(raw, refs, [{ document_id: 'O-1', title: '문서 p.1' }])
    assert.deepEqual(tabGroups(groups, true).map((g) => g.key), ['A', 'B', 'C', 'D'])
    assert.deepEqual(tabGroups(groups, false).map((g) => g.key), ['A', 'DOCUMENT', 'B', 'C'])
    assert.equal(MAX_GROUP_TABS, 4)
  })

  it('result_groups 가 비었거나 꼴이 다르면 빈 배열 — 종전 상자로 되돌아간다', () => {
    assert.deepEqual(buildDataGroups([], [ref('A-1', 'a')], undefined), [])
    assert.deepEqual(buildDataGroups(undefined, [], undefined), [])
    assert.deepEqual(buildDataGroups('x', [], undefined), [])
    assert.deepEqual(buildDataGroups([null, 1, { label: '코드없음', object_ids: ['A-1'] }], [ref('A-1', 'a')], undefined), [])
  })

  it('label·unit·count 가 비면 코드·«건»·object_ids 개수로 채운다', () => {
    const [g] = buildDataGroups([{ group: 'RISK_AREA', object_ids: ['HZ-1', 'HZ-1', 'HZ-2'] }], [ref('HZ-1', 'a'), ref('HZ-2', 'b')], undefined)
    assert.deepEqual([g.label, g.unit, g.count, g.items.length], ['RISK_AREA', '건', 3, 2])
  })
})

describe('withoutDocumentGroups', () => {
  it('문서만 든 군(근거 문서)은 빼고, 객체가 든 군은 차례 그대로 둔다', () => {
    const groups = buildDataGroups(
      [
        { group: 'RISK_AREA', label: '위험지구', count: 1, object_ids: ['HZ-1'] },
        { group: 'DOCUMENT', label: '근거 문서', count: 1, object_ids: ['DOC-a'] },
      ],
      [{ entity_id: 'HZ-1', display_name: '범천 2지구' }],
      [{ document_id: 'DOC-a', title: '제2장 기초조사', page: 31 }],
    )
    assert.deepEqual(groups.map((g) => g.key), ['RISK_AREA', 'DOCUMENT'])
    assert.deepEqual(withoutDocumentGroups(groups).map((g) => g.key), ['RISK_AREA'])
  })

  it('문서 군뿐이면 빈 목록', () => {
    const groups = buildDataGroups(
      [{ group: 'DOCUMENT', label: '근거 문서', count: 1, object_ids: ['DOC-a'] }],
      [],
      [{ document_id: 'DOC-a', title: '제2장 기초조사 p.31' }],
    )
    assert.equal(groups.length, 1)
    assert.deepEqual(withoutDocumentGroups(groups), [])
  })
})

describe('groupDisplayUnit', () => {
  // 감리 FC-011 — 본문 「6곳」 · 한눈요약 「6곳」 인데 답변 대상 목록만 「위험·취약지역 6건」 이던 혼용.
  const Places = ['RISK_AREA', 'RISK_FACTOR_FACILITY', 'FLOOD_TRACE', 'FLOOD_MAP', 'RIVER', 'PLAN']

  it('대상 군은 T3Q 단위가 «건» 이어도 «곳» 으로 적는다', () => {
    for (const key of Places) assert.equal(groupDisplayUnit({ key, unit: '건' }), '곳', key)
  })

  it('유사재난 사례·근거 문서는 T3Q 가 준 단위 그대로 적는다', () => {
    assert.equal(groupDisplayUnit({ key: 'SIMILAR_EVENT', unit: '건' }), '건')
    assert.equal(groupDisplayUnit({ key: 'DOCUMENT', unit: '건' }), '건')
  })

  it('문서를 뺀 모든 군에서 한눈요약 groupUnit 과 같은 단위를 낸다', () => {
    for (const key of [...Places, 'SIMILAR_EVENT']) assert.equal(groupDisplayUnit({ key, unit: '건' }), groupUnit({ key, unit: '건' }), key)
  })

  it('데이터의 unit 은 T3Q 값 그대로 둔다 — 적을 때만 고른다', () => {
    const [g] = buildDataGroups([{ group: 'RISK_AREA', label: '위험·취약지역', count: 6, unit: '건', object_ids: ['HZ-1'] }], [ref('HZ-1', '초량')], undefined)
    assert.deepEqual([g.unit, groupDisplayUnit(g)], ['건', '곳'])
  })
})
