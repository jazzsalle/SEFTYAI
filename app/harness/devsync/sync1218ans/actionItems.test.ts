// 개발서버 nia_ai-frontend/tests/actionItems.test.ts(b624f4d) 를 vitest 로 옮김 — 단언 그대로, 이름만 우리 것
// 대화창 답 아래 대응절차 목록 재료 — 화면 시안 1211 · T3Q 명세 v1.1 T3Q-28. 실행: npm test
import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import type { DocRow } from '@/lib/docRefs'
import {
  actionMeta,
  actionRows,
  currentStageLine,
  normalizeStage,
  openTarget,
  remaining,
  stageHeading,
} from '@/lib/actionItems'

const item = (o: Record<string, unknown>) => ({
  action_item_id: '1-1',
  order: 1,
  summary: '기상정보 모니터링',
  department: '재난안전상황실',
  support_departments: ['자연재난과'],
  partner_agencies: ['기상청'],
  applied_stage: '징후 감지',
  evidence_ref: { document_id: 'DOC-1', title: '부산 매뉴얼', page: 'p.41', pdf_page: 47, url: null },
  ...o,
})

describe('actionRows', () => {
  it('실행 순서·절차 이름·부서·쪽을 옮긴다', () => {
    const [r] = actionRows({ action_items: [item({})] })
    assert.equal(r.order, 1)
    assert.equal(r.name, '기상정보 모니터링')
    assert.equal(r.page, '41')
    assert.equal(actionMeta(r), '코드 1-1 · 재난안전상황실 · 지원 자연재난과 · 협력 기상청')
  })
  it('빈 목록·없는 칸(매뉴얼 없는 지역)은 빈 배열', () => {
    assert.deepEqual(actionRows({ manual: null, action_items: [] }), [])
    assert.deepEqual(actionRows({}), [])
    assert.deepEqual(actionRows(null), [])
  })
  it('근거 쪽이 없으면 page 는 null — 쪽은 숨긴다', () => {
    const [r] = actionRows({ action_items: [item({ evidence_ref: null, page: null, pdf_page: null })] })
    assert.equal(r.page, null)
  })
  it('같은 코드(18-1)가 다른 단계·쪽에 오면 두 줄, 똑같은 줄은 한 줄', () => {
    const a = item({ action_item_id: '18-1', applied_stage: '비상 대응', evidence_ref: { page: 'p.186', pdf_page: 190 } })
    const b = item({ action_item_id: '18-1', applied_stage: '수습복구', evidence_ref: { page: 'p.241', pdf_page: 245 } })
    assert.equal(actionRows({ action_items: [a, b] }).length, 2)
    assert.equal(actionRows({ action_items: [a, a] }).length, 1)
  })
  it('옛 꼴(근거가 글자)도 쪽을 읽는다', () => {
    const [r] = actionRows({ action_items: [item({ evidence_ref: 'p.12' })] })
    assert.equal(r.page, '12')
  })
})

describe('단계', () => {
  it('「수습・복구」 는 「수습복구」 로 맞춘다', () => {
    assert.equal(normalizeStage('수습・복구'), '수습복구')
    assert.equal(normalizeStage('수습복구'), '수습복구')
    assert.equal(normalizeStage(' '), null)
  })
  it('지금 단계 줄 — 단계가 정해진 답에만', () => {
    const line = currentStageLine({ applied_stage: { label: '비상 대응', basis: '호우경보' } })
    assert.equal(line, '지금 단계 3단계(비상 대응) · 호우경보 기준')
    assert.equal(currentStageLine({ applied_stage: null }), null)
    assert.equal(currentStageLine(null), null)
  })
  it('소제목은 전 단계가 오고 단계가 바뀌는 자리에만', () => {
    const rows = actionRows({
      action_items: [
        item({ action_item_id: 'a' }),
        item({ action_item_id: 'b', order: 2 }),
        item({ action_item_id: 'c', order: 3, applied_stage: '초기 대응' }),
      ],
    })
    assert.equal(stageHeading(rows, 0, false), '1단계 징후 감지')
    assert.equal(stageHeading(rows, 1, false), null)
    assert.equal(stageHeading(rows, 2, false), '2단계 초기 대응')
    assert.equal(stageHeading(rows, 0, true), null)
  })
})

describe('영천 단계 번호', () => {
  const stages = ['평시 및 초기대응', '지대본 비상 1단계', '지대본 비상 2·3단계', '수습복구']
  const rows = actionRows({
    action_items: stages.map((s, i) => item({ action_item_id: `y${i}`, order: i + 1, applied_stage: s })),
  })

  it('가운뎃점을 지우지 않는다 — 「지대본 비상 2·3단계」', () => {
    assert.equal(normalizeStage('지대본 비상 2·3단계'), '지대본 비상 2·3단계')
    assert.equal(normalizeStage('수습・복구'), '수습복구')
  })
  it('소제목 번호는 영천 매뉴얼 단계 순서로 고정이다', () => {
    assert.deepEqual(
      stages.map((_, i) => stageHeading(rows, i, false)),
      ['1단계 평시 및 초기대응', '2단계 지대본 비상 1단계', '3단계 지대본 비상 2·3단계', '4단계 수습복구'],
    )
  })
  it('받은 차례가 달라도 번호는 그대로이고 같은 번호가 두 번 나오지 않는다', () => {
    const shuffled = actionRows({
      action_items: [stages[2], stages[3], stages[1], stages[0]].map((s, i) => item({ action_item_id: `z${i}`, order: i + 1, applied_stage: s })),
    })
    const nums = shuffled.map((_, i) => stageHeading(shuffled, i, false)!.split('단계')[0])
    assert.deepEqual(nums, ['3', '4', '2', '1'])
  })
  it('지금 단계 줄도 같은 번호', () => {
    assert.equal(currentStageLine({ applied_stage: { label: '지대본 비상 2·3단계', basis: '호우경보' } }), '지금 단계 3단계(지대본 비상 2·3단계) · 호우경보 기준')
    assert.equal(currentStageLine({ applied_stage: { label: '지대본 비상 1단계', basis: '호우주의보' } }), '지금 단계 2단계(지대본 비상 1단계) · 호우주의보 기준')
  })
  it('가운뎃점 모양(ㆍ ・)이 달라도 같은 단계로 찾는다', () => {
    const r = actionRows({ action_items: [item({ applied_stage: '지대본 비상 2ㆍ3단계' })] })
    assert.equal(stageHeading(r, 0, false), '3단계 지대본 비상 2ㆍ3단계')
  })
})

describe('더보기', () => {
  it('남은 건수', () => {
    assert.equal(remaining(109, 5), 104)
    assert.equal(remaining(3, 5), 0)
  })
})

const doc = (page: string) => ({ key: 'd2', title: '부산 매뉴얼', page, url: null, source: null, highlight: [], doc: 'd2', documentId: 'DOC-1', figures: [] }) as unknown as DocRow

describe('openTarget', () => {
  const [r] = actionRows({ action_items: [item({})] })
  it('답의 doc_refs 에 같은 문서·PDF 쪽이 있으면 그 근거', () => {
    const t = openTarget(r, [doc('47')])
    assert.equal(t?.row.doc, 'd2')
  })
  it('인쇄 쪽 번호가 같기만 한 다른 PDF 쪽은 열지 않는다', () => {
    assert.equal(openTarget(r, [doc('41')]), null)
  })
  it('쪽 본문 주소가 있으면 한 건짜리 묶음', () => {
    const [x] = actionRows({
      action_items: [item({ evidence_ref: { document_id: 'DOC-1', page: 'p.41', url: '/v1/agent/query/REQ-1/doc-refs/d9' } })],
    })
    const t = openTarget(x, [])
    assert.equal(t?.rows[0].doc, 'd9')
  })
  it('열 곳이 없으면 null', () => {
    assert.equal(openTarget(r, []), null)
  })
})
