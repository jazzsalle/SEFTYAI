// 개발서버 nia_ai-frontend/tests/evidenceSource.test.ts(origin/dev) 를 vitest 로 옮김 — node:test 대신 vitest, 단언은 node:assert 그대로.
// 우리 이름(lib/evidenceSource)에 맞춰 상수 이름만 바꿨다(PascalCase → UPPER_SNAKE). npx vitest run harness/detail
// 객체 상세(204002 · 205003 · 206002) [근거 원문 보기] — 개발반영요청 11-25 5번 · ECA 행 284 · 310 · 324.
// 기능분해도 FUN-UFR-603006 · 403003 · 604006. 근거는 docs/t3q/samples/t3q/POST_v1_evidence_search.json 과 11-23~26 응답기록 실측 꼴.
// 실행: npm test
import assert from 'node:assert/strict'
import { describe, it } from "vitest"
import { canOpenSource, type EvidenceItem } from '@/lib/evidenceSource'

/** 사건 근거 — 재해연보 쪽 표기는 있으나 TITLE_ONLY(실측). */
const eventTitleOnly: EvidenceItem = {
  evidence_ref: 'EV-EVT-T10107-20200728-0001',
  document_id: 'DOC-2020_재해연보',
  page: 'p.153',
  title: '2020 재해연보',
  section_path: '사건ID 목록 › 2020년 7.28.~8.11. 호우',
  paragraphs: [],
  source_availability: 'TITLE_ONLY',
}

/** 사건 피해 집계 — AGGREGATE_ONLY(실측). */
const damageAggregate: EvidenceItem = {
  evidence_ref: 'EV-DMG-T10107-20200728-0001',
  document_id: null,
  page: null,
  title: '피해대장 집계',
  source_availability: 'AGGREGATE_ONLY',
}

/** 위험·취약 객체 근거 — 대장·현황 자료 한 줄(실측 UP-610). */
const riskTitleOnly: EvidenceItem = {
  evidence_ref: 'EV-OBJ-UP-610',
  document_id: null,
  page: null,
  title: '지하차도_차단시설_현황',
  source_availability: 'TITLE_ONLY',
}

const docRefUrl = '/v1/agent/query/REQ-1/doc-refs/d1'

describe('canOpenSource — 원문 접근정보가 있을 때만 [근거 원문 보기]', () => {
  it('지금 T3Q-19 가 주는 근거(TITLE_ONLY · AGGREGATE_ONLY)는 모두 숨긴다', () => {
    for (const item of [eventTitleOnly, damageAggregate, riskTitleOnly]) assert.equal(canOpenSource(item), false)
  })

  it('문서 ID 와 쪽 표기만으로는 열지 않는다 — 근거문서 패널이 받을 경로가 없다', () => {
    assert.equal(canOpenSource({ ...eventTitleOnly, source_availability: 'FULL_TEXT' }), false)
  })

  it('쪽 이미지가 없다고 밝힌 근거(DATA_NOT_AVAILABLE)는 경로가 있어도 숨긴다', () => {
    assert.equal(canOpenSource({ source_availability: 'DATA_NOT_AVAILABLE', url: docRefUrl }), false)
  })

  it('쪽 본문 경로 꼴이 아닌 주소(외부 · 문서 쪽 이미지 창구)는 열지 않는다', () => {
    assert.equal(canOpenSource({ url: 'https://elsewhere.example/doc' }), false)
    assert.equal(canOpenSource({ url: '/v1/documents/DOC-2020/pages/153' }), false)
    assert.equal(canOpenSource({ url: '   ' }), false)
  })

  it('쪽 본문 경로가 있고 열 원문이 없다고 하지 않았으면 연다', () => {
    assert.equal(canOpenSource({ url: docRefUrl }), true)
    assert.equal(canOpenSource({ url: docRefUrl, source_availability: 'FULL_TEXT' }), true)
  })
})

// evidenceOpenTarget(근거문서 패널에 건넬 묶음) 시험은 옮기지 않았다 — 우리 「근거 문서」 탭은 답(jobId) 기준이라 객체 근거를 열 길이 없어
// 그 함수를 두지 않는다(지금 T3Q-19 근거는 모두 TITLE_ONLY 라 개발서버도 단추가 늘 숨는다).
