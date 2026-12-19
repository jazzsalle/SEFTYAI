// 개발서버 nia_ai-frontend/tests/escapedMask.test.ts(b624f4d) 를 vitest 로 옮김 — 단언 그대로, 이름만 우리 것
// 이스케이프된 가림 별표(FUN-UFR-903005) — T3Q 답 글이 가림 별표를 마크다운 이스케이프로 보낸다
// (개발서버 실측 2026-12-14, 재난문자 「부산진구 주민 \*\*\*(\*\*\*)를 찾습니다」). 가림은 「가림」 칩으로,
// 가림이 아닌 「\*」 는 글자 별표로 보여야 하고, 기울임으로 읽혀 역슬래시가 남으면 안 된다.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { toSpans } from '@/lib/evidence/parse'
import { MASK_CHAR, markMasks, splitMasks } from '@/lib/piiMask'

/** 답 글 한 줄을 화면처럼 읽는다 — 가림은 [가림], 기울임은 <em>, 굵게는 <b>. */
const render = (line: string, strict = false) =>
  toSpans(markMasks(line, strict))
    .map((s) => {
      const text = splitMasks(s.text).join('[가림]')
      return s.em ? `<em>${text}</em>` : s.strong ? `<b>${text}</b>` : text
    })
    .join('')

// ── markMasks ──

test('markMasks_이스케이프별표셋_가림표지로바꾼다', () => {
  assert.equal(markMasks(String.raw`주민 \*\*\*(\*\*\*)를 찾습니다`), `주민 ${MASK_CHAR}(${MASK_CHAR})를 찾습니다`)
})

test('markMasks_이스케이프와맨별표가섞인셋_가림표지로바꾼다', () => {
  assert.equal(markMasks(String.raw`연락처 \**\* 확인`), `연락처 ${MASK_CHAR} 확인`)
})

test('markMasks_이스케이프별표하나둘_그대로둔다', () => {
  assert.equal(markMasks(String.raw`3 \* 4 와 \*\* 표시`), String.raw`3 \* 4 와 \*\* 표시`)
})

test('markMasks_strict이스케이프별표하나_가림으로본다', () => {
  assert.equal(markMasks(String.raw`성명 \*(\*) 확인`, true), `성명 ${MASK_CHAR}(${MASK_CHAR}) 확인`)
})

// ── 답 글 한 줄(markMasks → toSpans → 가림 칩) ──

test('toSpans_재난문자이스케이프가림_가림칩만보이고역슬래시가남지않는다', () => {
  assert.equal(
    render(String.raw`수영구 주민인 \*\*\*(\*\*\*)를 찾습니다 - \*\*\* vo.la/\*\*\* /☎112 [부산경찰청]`),
    '수영구 주민인 [가림]([가림])를 찾습니다 - [가림] vo.la/[가림] /☎112 [부산경찰청]',
  )
})

test('toSpans_이스케이프별표하나_기울임이아니라글자별표로보인다', () => {
  assert.equal(render(String.raw`곱하기 3 \* 4 와 별표 \* 하나`), '곱하기 3 * 4 와 별표 * 하나')
})

test('toSpans_이스케이프별표둘_가림도기울임도아니다', () => {
  assert.equal(render(String.raw`별표 둘 \*\* 은 가림이 아니다`), '별표 둘 ** 은 가림이 아니다')
})

test('toSpans_이스케이프없는가림과꾸밈_전과같다', () => {
  assert.equal(render('부산진구 주민 ***(***)를 찾습니다'), '부산진구 주민 [가림]([가림])를 찾습니다')
  assert.equal(render('연락처 051-****-**** 확인'), '연락처 051-[가림]-[가림] 확인')
  assert.equal(render('보통 *기울임* 과 **굵게** 는 그대로'), '보통 <em>기울임</em> 과 <b>굵게</b> 는 그대로')
})

test('toSpans_굵게기울임표지에붙은이스케이프별표_표지를가림으로세지않는다', () => {
  assert.equal(render(String.raw`**주의**\* 표시`), '<b>주의</b>* 표시')
  assert.equal(render(String.raw`*기울임*\*\* 표시`), '<em>기울임</em>** 표시')
  assert.equal(render(String.raw`**굵게**\*\*\* 표시`), '<b>굵게</b>[가림] 표시')
})

test('toSpans_굵게안의이스케이프가림_굵게와가림칩이함께보인다', () => {
  assert.equal(render(String.raw`**\*\*\*(57세)**`), '<b>[가림](57세)</b>')
  assert.equal(render(String.raw`**연락처: 010-\*\*\*\*-\*\*\*\***`), '<b>연락처: 010-[가림]-[가림]</b>')
  assert.equal(render(String.raw`**김\*\***`), '<b>김**</b>')
})

test('toSpans_strict굵게뒤이스케이프별표하나_굵게는두고별표만가린다', () => {
  assert.equal(render(String.raw`**주의**\*`, true), '<b>주의</b>[가림]')
})

test('toSpans_링크안이스케이프별표_보이는글은별표주소는원문그대로', () => {
  const link = toSpans(String.raw`[a\*b](https://x.kr/p\*q)`).find((s) => s.href !== undefined)
  assert.equal(link?.text, 'a*b')
  assert.equal(link?.href, String.raw`https://x.kr/p\*q`)
})

test('toSpans_근거쪽strict이스케이프한개짜리_가림칩으로보인다', () => {
  assert.equal(render(String.raw`근거 쪽 \*(\*) 한 개짜리`, true), '근거 쪽 [가림]([가림]) 한 개짜리')
})
