"use client";
import { useEffect, type RefObject } from 'react'

/** 제목에 늘어놓는 열 이름 수. 더 많으면 「등」으로 줄인다. */
const MaxNames = 5

/** 머리글로 만드는 표 제목 — 「시설명, 위치, 등급 표」. 쓸 머리글이 없으면 <c>fallback</c>. */
export function tableCaption(headers: readonly string[], fallback = '표') {
  const names = [...new Set(headers.map((h) => h.replace(/\s+/g, ' ').trim()).filter(Boolean))]
  if (names.length === 0) return fallback
  return `${names.slice(0, MaxNames).join(', ')}${names.length > MaxNames ? ' 등' : ''} 표`
}

/**
 * <c>root</c> 안의 제목 없는 표에 머리글로 만든 제목을 단다(KWCAG 2.2 5.3.1 표의 구성).
 *
 * <p>
 * 그려진 글을 읽어 쓰는 까닭 — 머리글이 원문 조각(가림 처리·링크 포함)에서 오거나, KRDS Table 처럼
 * <c>caption</c> 을 넘길 길이 없는 부품이 그리는 표가 있다. 보이는 글과 제목이 어긋나지 않는다.
 * </p>
 */
export function useTableCaptions(root: RefObject<HTMLElement | null>, fallback: string) {
  useEffect(() => {
    root.current?.querySelectorAll('table').forEach((table) => {
      // 스스로 단 제목(data-auto)만 고쳐 쓴다 — 화면이 적어 준 제목은 그대로 둔다.
      if (table.caption && !table.caption.dataset.auto) return
      const caption = table.createCaption()
      caption.dataset.auto = 'true'
      caption.className = 'sr-only'
      const text = tableCaption(
        [...table.querySelectorAll('th')].map((th) => (th.querySelector('[data-blank]') ? '' : (th.textContent ?? ''))),
        fallback,
      )
      if (caption.textContent !== text) caption.textContent = text
    })
  })
}

/**
 * 화면 글을 읽는다(복사용). 보조기술에게만 들려주는 표 제목·빈 머리글 안내는 뺀다.
 * <c>innerText</c> 는 눈에 안 보이게 잘라 둔 글(sr-only)도 담으므로, 읽는 동안만 걷어 둔다.
 */
export function shownText(root: HTMLElement) {
  const hidden = [...root.querySelectorAll<HTMLElement>('caption.sr-only, [data-blank]')]
  hidden.forEach((el) => (el.style.display = 'none'))
  const text = root.innerText ?? root.textContent ?? ""
  hidden.forEach((el) => (el.style.display = ''))
  return text
}
