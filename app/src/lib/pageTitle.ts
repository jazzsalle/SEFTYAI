"use client";
import { useEffect } from 'react'

const ServiceName = '재난안전 AI데이터 활용 서비스'

/** 브라우저 탭 제목 — 화면 이름을 앞에 둔다. 탭이 좁아도 어느 화면인지 먼저 보인다. */
export function pageTitle(screen: string) {
  return `${screen} | ${ServiceName}`
}

/** 화면마다 제목을 다르게 한다(KWCAG 2.2 6.4.2 제목 제공). */
export function usePageTitle(screen: string) {
  useEffect(() => {
    document.title = pageTitle(screen)
  }, [screen])
}
