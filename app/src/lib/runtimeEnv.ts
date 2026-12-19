/**
 * 실행환경 검사 (FUN-UFR-908007, 화면설계서 SCR-UNE-102003 · SCR-UNE-101001).
 *
 * <p>
 * 두 갈래다.
 * </p>
 * <ul>
 *   <li><b>차단</b> — Internet Explorer 처럼 서비스가 아예 동작하지 않는 브라우저. 안내만 띄우고
 *       서비스는 열지 않는다.</li>
 *   <li><b>안내(띠)</b> — 화면 해상도가 모자라거나 시험하지 않은 브라우저. 막지 않고 로그인 화면
 *       맨 위에 띠로 알린다.</li>
 * </ul>
 * <p>
 * 해상도는 <b>실제 기기 화면 해상도</b>로 본다. 브라우저 확대·글자 크기 설정으로 창이 좁아진 것은
 * 해상도 부족이 아니므로 창 크기(innerWidth)가 아니라 화면(screen)을 읽는다.
 * </p>
 */

/** 지원 기준 해상도(가로 × 세로). 시험·운영계획에서 확정한 값으로 바뀔 수 있다. */
export const MinResolution = { width: 1920, height: 1080 }

/**
 * 시험한 브라우저의 최저 주 버전(Baseline widely available 기능을 쓸 수 있는 선).
 * 목록에 없는 브라우저·이보다 낮은 버전은 「시험하지 않은 브라우저」로 띠를 띄운다.
 */
export const MinBrowserVersions: Record<string, number> = {
  Chrome: 120,
  Edge: 120,
  Firefox: 120,
  Safari: 17,
}

export interface BrowserInfo {
  /** Chrome · Edge · Firefox · Safari · Internet Explorer · 알 수 없음. */
  name: string
  /** 주 버전. 읽지 못하면 0. */
  version: number
}

export interface Resolution {
  width: number
  height: number
}

/** UserAgent 로 브라우저를 가른다. Edge·Opera 는 Chrome 글자를 함께 달고 있어 먼저 본다. */
export function parseBrowser(userAgent: string): BrowserInfo {
  const ua = userAgent ?? ''
  const major = (m: RegExpMatchArray | null) => (m ? parseInt(m[1], 10) : 0)
  if (/Trident\/|MSIE /.test(ua)) {
    return { name: 'Internet Explorer', version: major(ua.match(/(?:MSIE |rv:)(\d+)/)) }
  }
  if (/Edg(?:e|A|iOS)?\//.test(ua)) return { name: 'Edge', version: major(ua.match(/Edg(?:e|A|iOS)?\/(\d+)/)) }
  if (/OPR\/|Opera/.test(ua)) return { name: 'Opera', version: major(ua.match(/OPR\/(\d+)/)) }
  if (/Firefox\/|FxiOS\//.test(ua)) return { name: 'Firefox', version: major(ua.match(/(?:Firefox|FxiOS)\/(\d+)/)) }
  if (/Chrome\/|CriOS\//.test(ua)) return { name: 'Chrome', version: major(ua.match(/(?:Chrome|CriOS)\/(\d+)/)) }
  if (/Safari\//.test(ua) && /Version\//.test(ua)) return { name: 'Safari', version: major(ua.match(/Version\/(\d+)/)) }
  return { name: '알 수 없음', version: 0 }
}

/** 서비스가 동작하지 않아 열지 않는 브라우저. */
export function isBlockedBrowser(b: BrowserInfo): boolean {
  return b.name === 'Internet Explorer'
}

/** 시험한 브라우저·버전인가. */
export function isTestedBrowser(b: BrowserInfo): boolean {
  const min = MinBrowserVersions[b.name]
  return min !== undefined && b.version >= min
}

/** 지원 해상도 이상인가. 가로·세로가 바뀐 세로 화면은 짧은 변끼리 견준다. */
export function meetsResolution(r: Resolution): boolean {
  const long = Math.max(r.width, r.height)
  const short = Math.min(r.width, r.height)
  return long >= MinResolution.width && short >= MinResolution.height
}

/**
 * 실제 기기 해상도 추정. <c>screen</c> 은 브라우저 확대의 영향을 받지 않는 기기 화면이고,
 * 운영체제 화면 배율(125% 등)만 <c>devicePixelRatio</c> 로 되돌린다.
 */
export function deviceResolution(screenSize: Resolution, pixelRatio: number): Resolution {
  const ratio = pixelRatio > 0 ? pixelRatio : 1
  return { width: Math.round(screenSize.width * ratio), height: Math.round(screenSize.height * ratio) }
}

export interface EnvCheck {
  browser: BrowserInfo
  resolution: Resolution
  /** 서비스를 열지 않는다. */
  blocked: boolean
  /** 막지 않고 띠로 알린다. */
  warn: boolean
}

export function checkEnv(userAgent: string, screenSize: Resolution, pixelRatio: number): EnvCheck {
  const browser = parseBrowser(userAgent)
  const resolution = deviceResolution(screenSize, pixelRatio)
  const blocked = isBlockedBrowser(browser)
  const warn = !blocked && (!isTestedBrowser(browser) || !meetsResolution(resolution))
  return { browser, resolution, blocked, warn }
}

/** 지금 이 브라우저의 검사 결과. */
export function currentEnv(): EnvCheck {
  return checkEnv(
    navigator.userAgent,
    { width: window.screen.width, height: window.screen.height },
    window.devicePixelRatio,
  )
}

export const BlockedMessage =
  '이 환경에서는 서비스를 이용할 수 없습니다. 지원하는 브라우저와 화면 해상도에서 다시 접속하세요.'

/** 띠 문구. 브라우저는 「Chrome 99」, 해상도는 「1366×768」로 채운다. */
export function bandMessage(env: EnvCheck): string {
  const b = env.browser.version > 0 ? `${env.browser.name} ${env.browser.version}` : env.browser.name
  const r = `${env.resolution.width}×${env.resolution.height}`
  return `지원하지 않는 환경(${b} · ${r})이라 화면이 잘리거나 일부 기능이 동작하지 않을 수 있습니다.`
}
