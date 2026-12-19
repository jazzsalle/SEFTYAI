// 개발서버 nia_ai-frontend/tests/briefingItem.test.ts(b624f4d) 를 vitest 로 옮김 — 단언 그대로, 이름만 우리 것
import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import { briefingViewOf } from '@/lib/briefingItem'

describe('briefingViewOf (UFR-006-001-05)', () => {
  it('요약·건수·단위와 대상 목록을 옮기고, 답의 ref 가 있으면 그것을 쓴다', () => {
    const ref = { ref: 'r1', entity_type: 'RISK_AREA', entity_id: 'HZ-1235', display_name: '용호', map: { key: 'k', value: 'v' } }
    const view = briefingViewOf({
      refs: [ref],
      briefing_item: {
        summary: '위험·취약지역 2건입니다.',
        count: 2,
        unit: '건',
        objects: [
          { entity_type: 'RISK_AREA', entity_id: 'HZ-1235', display_name: '용호', headline: { label: '유형', value: '자연재해위험개선지구' } },
          { entity_type: 'RISK_AREA', entity_id: 'HZ-3449', display_name: '대평지' },
        ],
      },
    })
    assert.equal(view?.count, '2건')
    assert.equal(view?.objects[0].entity, ref)
    assert.equal(view?.objects[0].headline, '유형 자연재해위험개선지구')
    assert.deepEqual([view?.objects[1].entity.entity_id, view?.objects[1].headline], ['HZ-3449', null])
  })

  it('확정된 대상이 없어 null 이면 「—」', () => {
    const view = briefingViewOf({ briefing_item: { summary: null, count: null, unit: null, objects: [] } })
    assert.deepEqual(view, { summary: '—', count: '—', objects: [] })
  })

  it('구조 칸이 없는 옛 답은 null', () => {
    assert.equal(briefingViewOf({ answer: '글' } as object), null)
  })
})
