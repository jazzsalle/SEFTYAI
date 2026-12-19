// 개발서버 nia_ai-frontend/tests/summaryWhere.test.ts(b624f4d) 를 vitest 로 옮김 — 단언 그대로, 이름만 우리 것
/**
 * 「어디」 줄 — 시군구 이름과 개수(FUN-UFR-303010 · 감리 FC-012): 합계가 대상 수와 맞아야 한다.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import { sigunguNameOf, whereLine } from '@/lib/summaryWhere'
import type { SummaryRow } from '@/lib/summary'

const row = (adminCode: string | null, area: string | null) => ({ id: `${adminCode}${area}`, name: 'x', adminCode, area }) as unknown as SummaryRow
const none = new Map<string, string>()

describe('행정구역 이름에서 시군구 떼기', () => {
  it('시도 다음 낱말이 시군구다', () => {
    assert.equal(sigunguNameOf('전라남도 완도군 고금면'), '완도군')
    assert.equal(sigunguNameOf('부산광역시 해운대구 우동'), '해운대구')
  })
  it('일반 시 아래 구는 이어 적는다', () => {
    assert.equal(sigunguNameOf('경기도 수원시 장안구 파장동'), '수원시 장안구')
  })
  it('시도 다음이 읍·면·동이거나 이름이 없으면 모른다', () => {
    assert.equal(sigunguNameOf('세종특별자치시 조치원읍'), null)
    assert.equal(sigunguNameOf('전라남도'), null)
    assert.equal(sigunguNameOf(null), null)
  })
})

describe('「어디」 줄(감리 FC-012)', () => {
  const rows = [row('4728034000', '경상북도 문경시 산북면'), row('4689033000', '전라남도 완도군 고금면'), row('4887025000', '경상남도 합천군 가회면')]

  it('지역 마스터에 이름이 없어도 항목의 행정구역 이름으로 세어 합계가 맞는다', () => {
    const names = new Map([['47280', '문경시'], ['48870', '합천군']])
    assert.equal(whereLine(rows, names), '문경시 1 · 완도군 1 · 합천군 1')
  })

  // 규칙 변경(사용자 지시 2026-12-18 「T3Q 가 보내는 대로, 마스터 표에 없더라도」): 종전 「마스터 이름이 있으면 마스터를 먼저 쓴다」 → T3Q 이름이 먼저.
  it('T3Q 행정구역 이름이 있으면 마스터 이름보다 먼저 쓴다', () => {
    assert.equal(whereLine([row('4689033000', '전라남도 완도군 고금면')], new Map([['46890', '완도']])), '완도군 1')
  })

  it('T3Q 행정구역 이름이 비었을 때만 T3Q 코드로 마스터 이름을 찾는다', () => {
    assert.equal(whereLine([row('4689033000', null)], new Map([['46890', '완도군']])), '완도군 1')
  })

  it('T3Q 코드가 없어도 T3Q 행정구역 이름이 있으면 센다', () => {
    assert.equal(whereLine([row(null, '경상북도 영천시')], none), '영천시 1')
  })

  it('T3Q 가 요약에 일부만 담아 보냈으면 받지 않은 수를 「요약에 담기지 않음」으로 적어 합을 대상 수와 맞춘다', () => {
    const got = Array.from({ length: 20 }, (_, i) => row(`26350${String(10100 + i)}`, '부산광역시 해운대구 우동'))
    assert.equal(whereLine(got, none, 4, { total: 33 }), '해운대구 20 · 요약에 담기지 않음 13')
  })

  it('빈 항목(hidden)은 「행정구역 정보 없음」에 더하고 남은 수만 「요약에 담기지 않음」으로 센다', () => {
    assert.equal(whereLine(rows, none, 4, { total: 6, hidden: 1 }), '문경시 1 · 완도군 1 · 합천군 1 · 행정구역 정보 없음 1 · 요약에 담기지 않음 2')
  })

  it('받은 수가 대상 수와 같으면 덧붙이지 않는다', () => {
    assert.equal(whereLine(rows, none, 4, { total: 3 }), '문경시 1 · 완도군 1 · 합천군 1')
  })

  it('코드가 없거나 이름을 알 수 없는 곳은 「행정구역 정보 없음」으로 합계를 맞춘다', () => {
    assert.equal(whereLine([...rows, row(null, null), row('3611025000', '세종특별자치시 조치원읍')], none), '문경시 1 · 완도군 1 · 합천군 1 · 행정구역 정보 없음 2')
  })

  it('알려진 이름이 하나도 없으면 줄을 내지 않는다', () => {
    assert.equal(whereLine([row(null, null)], none), null)
  })

  it('많은 순으로 적고 max 를 넘으면 「그 밖」으로 접는다', () => {
    const many = [row('1111010100', '서울특별시 종로구 청운동'), row('1114010100', '서울특별시 중구 소공동'), row('1114010200', '서울특별시 중구 회현동'), row('1117010100', '서울특별시 용산구 후암동')]
    assert.equal(whereLine(many, none, 2), '중구 2 · 종로구 1 · 그 밖 1개 구')
  })
})

describe('「어디」 줄 — 시도가 다른 같은 이름의 구', () => {
  it('T3Q 코드로 묶어 합치지 않고, 이름이 겹치면 T3Q 시도 이름을 붙인다', () => {
    const rows = [
      row('2611010100', '부산광역시 중구 중앙동'),
      row('2611010200', '부산광역시 중구 동광동'),
      row('1114010100', '서울특별시 중구 소공동'),
      row('2726010100', '대구광역시 수성구 범어동'),
    ]
    assert.equal(whereLine(rows, none), '부산광역시 중구 2 · 서울특별시 중구 1 · 수성구 1')
  })
})
