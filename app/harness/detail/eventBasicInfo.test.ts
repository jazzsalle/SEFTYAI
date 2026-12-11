// 개발서버 nia_ai-frontend/tests/eventBasicInfo.test.ts(origin/dev) 를 vitest 로 옮김 — node:test 대신 vitest, 단언은 node:assert 그대로.
// 우리 이름(lib/eventBasicInfo)에 맞춰 상수 이름만 바꿨다(PascalCase → UPPER_SNAKE). npx vitest run harness/detail
// 사건 상세 기본정보 줄(FUN-UFR-403001) · 유사도 점수와 도움말(FUN-UFR-404004) — 화면설계서 SCR-UNE-204002 v1.5 슬라이드 59.
// 실행: npm test
import assert from 'node:assert/strict'
import { describe, it } from "vitest"
import { basicInfoRows } from '@/lib/eventBasicInfo'
import { similarityBadge } from '@/lib/similarityHelp'

const row = (rows: { label: string; value: string }[], label: string) => rows.find((r) => r.label === label)?.value

describe('basicInfoRows', () => {
  const full = {
    disaster_types: ['호우', '태풍'],
    time_profile: { started_at: '2020-07-28', ended_at: '2020-08-11' },
    representative_admin_area: { name: '부산광역시' },
    affected_admin_areas: [{ name: '서울특별시' }, null, { name: '부산광역시' }],
    lead_agency: '행정안전부',
  }

  it('발생시각과 종료시각을 따로 줄로 보여 준다', () => {
    const rows = basicInfoRows(full, '종료')
    assert.equal(row(rows, '발생시각'), '2020-07-28')
    assert.equal(row(rows, '종료시각'), '2020-08-11')
  })

  it('재난유형·진행 상태·대표지역·영향지역·주관기관을 받은 그대로 적는다', () => {
    const rows = basicInfoRows(full, '종료')
    assert.equal(row(rows, '재난유형'), '호우, 태풍')
    assert.equal(row(rows, '진행 상태'), '종료')
    assert.equal(row(rows, '대표지역'), '부산광역시')
    assert.equal(row(rows, '영향지역'), '서울특별시, 부산광역시')
    assert.equal(row(rows, '주관기관'), '행정안전부')
  })

  it('영향지역이 더 있다고 하면 끝에 「 외」 를 붙인다', () => {
    assert.equal(row(basicInfoRows({ ...full, affected_admin_areas_more: true }, null), '영향지역'), '서울특별시, 부산광역시 외')
  })

  it('값이 없는 칸은 0이나 빈칸이 아니라 「—」 이다', () => {
    const rows = basicInfoRows({}, null)
    for (const label of ['재난유형', '진행 상태', '발생시각', '종료시각', '대표지역', '영향지역', '주관기관']) {
      assert.equal(row(rows, label), '—', label)
    }
  })

  it('종료시각이 비어 와도 발생시각은 그대로 둔다(진행 중 사건)', () => {
    const rows = basicInfoRows({ time_profile: { started_at: '2026-07-01', ended_at: null } }, '진행 중')
    assert.equal(row(rows, '발생시각'), '2026-07-01')
    assert.equal(row(rows, '종료시각'), '—')
  })

  it('T3Q 응답에 칸이 없는 강우 관측 요약·피해 유형은 만들지 않는다', () => {
    const labels = basicInfoRows(full, '종료').map((r) => r.label)
    assert.ok(!labels.includes('강우 관측 요약'))
    assert.ok(!labels.includes('피해 유형'))
  })
})

describe('similarityBadge', () => {
  it('점수·척도·안내문을 T3Q 가 준 그대로 돌려 준다', () => {
    const b = similarityBadge({
      similarity: { score: 68.24, scale: '0~100', rank: 43 },
      disclaimer: '유사도는 현재 위험도·발생확률·피해규모의 예측 결과가 아님',
    })
    assert.deepEqual(b, {
      score: 68.24,
      scale: '0~100',
      help: '유사도는 현재 위험도·발생확률·피해규모의 예측 결과가 아님',
    })
  })

  it('안내문이 없으면 고정 문구를 만들지 않고 도움말은 null 이다', () => {
    assert.deepEqual(similarityBadge({ similarity: { score: 50, scale: '0~100' } }), { score: 50, scale: '0~100', help: null })
  })

  it('안내문이 공백뿐이어도 도움말은 null 이다', () => {
    assert.equal(similarityBadge({ similarity: { score: 1 }, disclaimer: '   ' })?.help, null)
  })

  it('점수가 없고 안내문만 있으면 안내문은 살린다', () => {
    assert.deepEqual(similarityBadge({ disclaimer: '안내' }), { score: null, scale: null, help: '안내' })
  })

  it('점수도 안내문도 없으면 null 이다', () => {
    assert.equal(similarityBadge({ similarity: {} }), null)
    assert.equal(similarityBadge(null), null)
    assert.equal(similarityBadge(undefined), null)
  })

  it('숫자가 아닌 점수는 버린다', () => {
    assert.equal(similarityBadge({ similarity: { score: '68' }, disclaimer: 'x' })?.score, null)
  })
})
