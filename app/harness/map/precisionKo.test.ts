// 개발서버 tests/precisionKo.test.ts(b624f4d)를 vitest 로 옮김
// 지도 위치 정밀도 이름표 — 정의서 UFR-006-001-02 · 기능분해도 FUN-UFR-305004(지도 말풍선·툴팁).
// T3Q 가 준 precision 코드를 사람이 읽는 말로만 바꾼다. 모르는 코드는 원문을 내보이지 않는다.
// 실행: npx vitest run harness/map/precisionKo.test
import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import { approxLevel, depthsOf, precisionKo } from '@/components/map/mapStyle'

describe('precisionKo', () => {
  it('개발 서버에서 실측한 설명서 밖 값도 한글로 적는다', () => {
    assert.equal(precisionKo('road_addr'), '도로명주소 위치')
    assert.equal(precisionKo('jibun'), '지번 위치')
    assert.equal(precisionKo('jibun_main'), '지번(본번) 위치')
    assert.equal(precisionKo('source_point'), '원천 지점 좌표')
  })

  it('모르는 코드는 원문 대신 「위치 정밀도 미확인」', () => {
    assert.equal(precisionKo('brand_new_code'), '위치 정밀도 미확인')
  })

  it('범위·행정구역 중심 계열은 갈래 이름으로 묶는다', () => {
    assert.equal(precisionKo('bbox_other'), '범위(사각형)')
    assert.equal(precisionKo('ri_center'), '행정구역 중심(근사)')
  })

  it('값이 없으면 null — 이름표를 붙이지 않는다', () => {
    assert.equal(precisionKo(null), null)
  })
})

describe('T3Q v1.1 정밀도 값(FUN-UFR-305004)', () => {
  it('새 값도 한글 이름이 있다', () => {
    assert.equal(precisionKo('generalized'), '표시용 간략 도형')
    assert.equal(precisionKo('substitute'), '대체 위치(근사)')
    assert.equal(precisionKo('sido_center'), '시도 중심(근사)')
  })

  it('대체점·시도 중심은 근사 위치다', () => {
    assert.deepEqual(['substitute', 'sido_center', 'exact', 'generalized'].map(approxLevel), [1, 2, 0, 0])
  })
})

describe('침수지도 침수심 등급(UFR-004-002-01)', () => {
  it('한눈 요약의 침수지도 군에서 등급과 T3Q 구간 이름을 읽는다', () => {
    const got = depthsOf({
      groups: [
        {
          group: 'FLOOD_MAP',
          items: [
            { object_id: 'A', grade: 'D2', key_attributes: [{ key: 'depth_grade_label', value: '0.5~1.0m' }] },
            { object_id: 'B', grade: null },
          ],
        },
        { group: 'RISK_AREA', items: [{ object_id: 'C', grade: 'D1' }] },
      ],
    })
    assert.deepEqual([...got], [['A', { grade: 'D2', label: '0.5~1.0m' }]])
  })
})
