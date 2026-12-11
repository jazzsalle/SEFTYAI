// 개발서버 nia_ai-frontend/tests/eventReport.test.ts(origin/dev) 를 vitest 로 옮김 — node:test 대신 vitest, 단언은 node:assert 그대로.
// 우리 이름(lib/eventReport)에 맞춰 상수 이름만 바꿨다(PascalCase → UPPER_SNAKE). npx vitest run harness/detail
/**
 * 중대본·상황보고서 요약(FUN-UFR-503001) — lib/eventReport.
 * 표본은 T3Q-13 reports 실측(2026-12-10) 2022 동해안 산불 상황보고를 줄인 것.
 */
import assert from 'node:assert/strict'
import { describe, it } from "vitest"
import { asOfText, missingReports, REPORT_EXTRACT_TEXT, reportNotice, reportViews } from '@/lib/eventReport'

const report = {
  report_id: 'CR-20220305-84e920',
  title: '울진·삼척 산불 대처상황',
  report_no: null,
  as_of: '2022-03-05T06:00:00',
  as_of_precision: 'MINUTE',
  headlines: ['(급유‧인력 지원) 헬기 유류 지원'],
  sections: [
    { heading: '피해 상황', lines: ['※ 인명피해 없음', '#### □ 대응상황 : 진화율 확인 중', ''] },
    { heading: '빈 절', lines: [] },
  ],
  disclosure_level: '비공개',
  agency: '중앙재난안전대책본부',
  link: { selection_criteria: '재난유형·기준 시각이 맞고 사건 이름의 지명이 보고서 본문에 있음' },
}

describe('중대본보고서 요약', () => {
  it('제목·공개등급·기준 시각·발행기관·연결 기준을 받은 그대로 담는다', () => {
    const [v] = reportViews({ reports: [report] })
    assert.equal(v.title, '울진·삼척 산불 대처상황')
    assert.equal(v.disclosure, '비공개')
    assert.equal(v.nonPublic, true)
    assert.deepEqual(v.meta, [
      { label: '기준 시각', value: '2022.03.05 06:00' },
      { label: '발행기관', value: '중앙재난안전대책본부' },
    ])
    assert.equal(v.linkBasis, report.link.selection_criteria)
  })

  it('요약은 머리글과 절의 원문 줄 — 마크다운 제목 표시만 걷고 빈 줄·빈 절은 뺀다', () => {
    const [v] = reportViews({ reports: [report] })
    assert.deepEqual(v.headlines, ['(급유‧인력 지원) 헬기 유류 지원'])
    assert.deepEqual(v.sections, [{ heading: '피해 상황', lines: ['※ 인명피해 없음', '□ 대응상황 : 진화율 확인 중'] }])
  })

  it('보고 차수는 있을 때만, 날짜까지만 아는 보고서에는 시각을 붙이지 않는다', () => {
    const [v] = reportViews({ reports: [{ report_no: 3, as_of: '2025-07-16T00:00:00', as_of_precision: 'DATE' }] })
    assert.deepEqual(v.meta, [
      { label: '기준 시각', value: '2025.07.16' },
      { label: '보고 차수', value: '3' },
    ])
    assert.equal(v.title, '—')
    assert.equal(asOfText(null), null)
  })

  it('결과가 없으면(미제공 응답) 빈 목록', () => {
    assert.deepEqual(reportViews(null), [])
    assert.deepEqual(reportViews({ reports: null }), [])
  })

  it('발췌·잠정 집계 안내는 T3Q 안내문, 없으면 처리 조건 문구', () => {
    assert.equal(reportNotice([{ code: 'REPORT_EXTRACT', message: '원문 발췌 안내' }]), '원문 발췌 안내')
    assert.equal(reportNotice([{ code: 'OTHER', message: 'x' }]), REPORT_EXTRACT_TEXT)
    assert.equal(reportNotice(undefined), REPORT_EXTRACT_TEXT)
  })

  it('받은 건수가 전체보다 적으면 알린다', () => {
    assert.equal(missingReports({ total_count: 25, reports: [report] }), '전체 25건 중 1건만 받았습니다.')
    assert.equal(missingReports({ total_count: 1, reports: [report] }), null)
  })
})
