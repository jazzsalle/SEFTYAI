// 개발서버 nia_ai-frontend/tests/similarityFactors.test.ts(origin/dev) 를 vitest 로 옮김 — node:test 대신 vitest, 단언은 node:assert 그대로.
// 우리 이름(lib/similarityFactors)에 맞춰 상수 이름만 바꿨다(PascalCase → UPPER_SNAKE). npx vitest run harness/detail
// 사건 상세 「유사도 근거」 요인 비교 표 — 여러 칸 값(강우 1·3·6·12·24시간)을 칸마다 한 줄로(사용자 지시 2026-11-24).
import { test } from "vitest"
import assert from 'node:assert/strict'
import { factorRows, slotName, slotOrder, type SimilarityFactor } from '@/lib/similarityFactors'

const f = (over: Partial<SimilarityFactor>): SimilarityFactor => ({
  factor_group: '기상·수문',
  factor: '강우',
  unit: 'mm',
  current_value: null,
  past_value: null,
  match: null,
  contribution: null,
  ...over,
})
const t = (c: { text: string; span: number } | null) => (c === null ? null : `${c.text}/${c.span}`)

test('factorRows_강우시간대별값_칸마다한줄로나눈다', () => {
  const rows = factorRows(
    f({
      current_value: { '1h': 50, '3h': 90, '6h': 130, '12h': 160, '24h': 210 },
      past_value: { '1h': 92.2, '3h': 175.8, '6h': 201, '12h': 230.5, '24h': 260 },
      match: 0.8,
      contribution: 12.5,
    }),
  )
  assert.deepEqual(
    rows.map((r) => r.name),
    [
      '기상·수문 · 강우 1시간 (mm)',
      '기상·수문 · 강우 3시간 (mm)',
      '기상·수문 · 강우 6시간 (mm)',
      '기상·수문 · 강우 12시간 (mm)',
      '기상·수문 · 강우 24시간 (mm)',
    ],
  )
  assert.deepEqual(rows.map((r) => [t(r.current), t(r.past)]), [
    ['50/1', '92.2/1'],
    ['90/1', '175.8/1'],
    ['130/1', '201/1'],
    ['160/1', '230.5/1'],
    ['210/1', '260/1'],
  ])
})

test('factorRows_일치도기여도는첫줄에만_합친줄수', () => {
  const rows = factorRows(f({ current_value: { '1h': 50, '3h': 90 }, past_value: { '1h': 40, '3h': 80 }, match: 0.9, contribution: 7 }))
  assert.deepEqual(rows.map((r) => [t(r.match), t(r.contribution)]), [
    ['0.9/2', '7/2'],
    [null, null],
  ])
})

test('factorRows_한칸값은한줄그대로', () => {
  const rows = factorRows(f({ factor: '하천 수위', unit: 'm', current_value: 3.5, past_value: 4.1, match: 0.7, contribution: 3 }))
  assert.equal(rows.length, 1)
  assert.equal(rows[0].name, '기상·수문 · 하천 수위 (m)')
  assert.deepEqual([t(rows[0].current), t(rows[0].past), t(rows[0].match), t(rows[0].contribution)], ['3.5/1', '4.1/1', '0.7/1', '3/1'])
})

test('factorRows_칸이서로다르면합치고없는쪽은대시_시간순', () => {
  const rows = factorRows(f({ current_value: { '1h': 50, '24h': 200 }, past_value: { '1h': 40, '3h': 80, '24h': 190 } }))
  assert.deepEqual(rows.map((r) => [r.name, t(r.current), t(r.past)]), [
    ['기상·수문 · 강우 1시간 (mm)', '50/1', '40/1'],
    ['기상·수문 · 강우 3시간 (mm)', '—/1', '80/1'],
    ['기상·수문 · 강우 24시간 (mm)', '200/1', '190/1'],
  ])
})

test('factorRows_한쪽만칸묶음이면다른쪽값은버리지않고합친칸으로', () => {
  const rows = factorRows(f({ current_value: { '1h': 50, '3h': 90 }, past_value: 120 }))
  assert.deepEqual(rows.map((r) => t(r.past)), ['120/2', null])
  assert.deepEqual(rows.map((r) => t(r.current)), ['50/1', '90/1'])
})

test('factorRows_한쪽만칸묶음이고다른쪽이비면대시', () => {
  const rows = factorRows(f({ current_value: { '1h': 50, '3h': 90 }, past_value: null }))
  assert.deepEqual(rows.map((r) => t(r.past)), ['—/2', null])
})

test('factorRows_빈값은대시', () => {
  const rows = factorRows(f({ unit: null, current_value: '', past_value: undefined }))
  assert.deepEqual([rows[0].name, t(rows[0].current), t(rows[0].past), t(rows[0].match)], ['기상·수문 · 강우', '—/1', '—/1', '—/1'])
})

test('slotOrder_시간칸이아니면받은차례', () => {
  assert.deepEqual(slotOrder({ peak: 1, mean: 2 }, { min: 3 }), ['peak', 'mean', 'min'])
})

test('slotName_시간칸만바꾸고나머지는그대로', () => {
  assert.equal(slotName('24h'), '24시간')
  assert.equal(slotName('peak'), 'peak')
})
