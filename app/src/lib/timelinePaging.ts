/**
 * 사건 이력(타임라인) 더보기·이어받기 — 개발서버 features/panel/lib/timelinePaging.ts(745c72c) 이식.
 * 화면설계서 SCR-UNE-204002 v1.5 슬라이드 59 ⑪ · 60 ② · 61, 기능분해도 FUN-UFR-501001.
 * 처음 5건 → 더보기로 5건씩 → 받은 기록을 다 보이면 다음 쪽 이어받기(FUN-UFR-402006 과 같은 방식).
 * 전체 건수는 T3Q 가 준 total_count 를 그대로 쓰고, 이어받다 실패해도 이미 받은 기록은 그대로 둔다.
 * 판정은 모두 순수 함수 — 화면(EventDetail)은 이 결과를 그리기만 한다.
 *
 * 우리 꼴에 맞춘 곳은 isTransientError 하나 — 우리 프록시(/api/t3q/data)는 봉투 없는 실패를 502 로 바꾸고,
 * 연결이 끊기면 fetch 가 status 없는 TypeError 를 던진다(개발서버는 status 0 NETWORK_ERROR).
 */

/** 처음 보이는 건수(슬라이드 59 ⑪). */
export const TIMELINE_FIRST_SHOW = 5;
/** 더보기 한 번에 더 보이는 건수(슬라이드 60 ②). */
export const TIMELINE_MORE_STEP = 5;
/** T3Q-12 한 쪽에 요청할 건수(T3Q-04 와 같은 100). */
export const TIMELINE_PAGE_SIZE = 100;
/** 이어받기가 끝없이 도는 것을 막는 한도 — 100건씩 20쪽. */
export const TIMELINE_MAX_PAGES = 20;
/** 일부 실패 알럿 문구(슬라이드 60 ② · 61 ①). */
export const TIMELINE_PARTIAL_FAIL_TEXT = "사건 이력 일부를 불러오지 못했습니다.";

export interface TimelinePage<T> {
  items: T[];
  total: number | null;
}

export interface TimelineFeed<T> {
  /** 지금까지 받은 기록(받은 순서 그대로). */
  items: T[];
  /** T3Q 가 첫 쪽에 준 total_count 그대로. 없으면 null. */
  total: number | null;
  /** 화면에 보이는 건수(받은 건수를 넘지 않는다). */
  shown: number;
  /** 다음에 받을 쪽 번호(못 받은 쪽부터 다시 받기 위해 실패해도 그대로 둔다). */
  nextPage: number;
  /** 빈 쪽을 받아 더 받을 것이 없다고 본 상태. */
  exhausted: boolean;
  /** 마지막 이어받기가 실패했으면 그 성격. 성공하면 null. */
  failure: { retryable: boolean } | null;
}

export type MoreAction = "reveal" | "fetch" | "none";

/** 첫 쪽으로 시작한다. 처음에는 TIMELINE_FIRST_SHOW 건만 보인다. */
export function startFeed<T>(first: TimelinePage<T>): TimelineFeed<T> {
  return {
    items: [...first.items],
    total: typeof first.total === "number" ? first.total : null,
    shown: Math.min(TIMELINE_FIRST_SHOW, first.items.length),
    nextPage: 2,
    exhausted: false,
    failure: null,
  };
}

/** 받은 만큼만 있고 T3Q 전체 건수(total_count)에는 못 미쳐 이어 받을 쪽이 남았는가. */
export function hasMoreToFetch<T>(feed: TimelineFeed<T>): boolean {
  if (feed.exhausted) return false;
  if (feed.total === null) return false;
  if (feed.nextPage > TIMELINE_MAX_PAGES) return false;
  return feed.items.length < feed.total;
}

/**
 * 더보기를 누르면 무엇을 하는가.
 * reveal = 받아 둔 기록을 5건 더 보인다 · fetch = 받은 기록을 다 보였으니 다음 쪽을 받는다 · none = 남은 기록이 없다(버튼 숨김).
 */
export function moreAction<T>(feed: TimelineFeed<T>): MoreAction {
  if (feed.shown < feed.items.length) return "reveal";
  return hasMoreToFetch(feed) ? "fetch" : "none";
}

/** 더보기 버튼을 보일 것인가 — 실패해 다시 시도 버튼이 대신하는 동안(받은 기록을 다 본 뒤)에는 숨긴다. */
export function showMoreButton<T>(feed: TimelineFeed<T>): boolean {
  const a = moreAction(feed);
  if (a === "reveal") return true;
  return a === "fetch" && feed.failure === null;
}

/** 다시 시도 버튼을 보일 것인가 — 일시 오류로 못 받은 쪽이 남았고, 다시 받는 중이 아닐 때만(슬라이드 61 ②). */
export function showRetryButton<T>(feed: TimelineFeed<T>, fetching: boolean): boolean {
  return !fetching && feed.failure !== null && feed.failure.retryable && hasMoreToFetch(feed);
}

/** 일부 실패 알럿을 보일 것인가 — 실패가 남아 있는 동안(다시 받는 중에는 숨긴다). */
export function showPartialFail<T>(feed: TimelineFeed<T>, fetching: boolean): boolean {
  return !fetching && feed.failure !== null;
}

/** 받아 둔 기록을 TIMELINE_MORE_STEP 건 더 보인다(받은 건수를 넘지 않는다). */
export function reveal<T>(feed: TimelineFeed<T>): TimelineFeed<T> {
  return { ...feed, shown: Math.min(feed.shown + TIMELINE_MORE_STEP, feed.items.length) };
}

/** 다음 쪽을 받았다 — 기록을 이어 붙이고 실패 표시를 지우고 5건 더 보인다. 빈 쪽이면 더 받을 것이 없다고 본다. */
export function appendPage<T>(feed: TimelineFeed<T>, page: TimelinePage<T>): TimelineFeed<T> {
  const items = [...feed.items, ...page.items];
  return reveal({
    ...feed,
    items,
    nextPage: feed.nextPage + 1,
    exhausted: page.items.length === 0,
    failure: null,
  });
}

/** 다음 쪽을 못 받았다 — 받은 기록·쪽 번호는 그대로 두고 실패만 적는다. */
export function failPage<T>(feed: TimelineFeed<T>, error: unknown): TimelineFeed<T> {
  return { ...feed, failure: { retryable: isTransientError(error) } };
}

/**
 * 일시 오류(통신·서버·시간초과)인가. 다시 시도해 볼 만한 것만 true — 그 밖의 오류(요청·권한·없는 사건 등)는 false.
 * - 서버 오류 5xx(우리 프록시가 봉투 없는 실패를 바꾼 502 · T3Q 가 준 502 UPSTREAM_ERROR · 504 TIMEOUT 포함), 시간 초과 408, status 0
 * - 연결 끊김 — fetch 가 status 없이 던지는 TypeError(개발서버의 status 0 NETWORK_ERROR 자리)
 * 그만둔 요청(AbortError)·status 없는 그 밖의 오류는 일시 오류로 보지 않는다.
 */
export function isTransientError(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;
  if (typeof status === "number") return status === 0 || status === 408 || status >= 500;
  return error instanceof TypeError;
}

/**
 * 받은 봉투가 실패를 알리는가 — 우리 프록시는 T3Q 가 실패 봉투(504 TIMEOUT · 502 UPSTREAM_ERROR · 403 FORBIDDEN ·
 * 상세 API 의 404 NO_RESULT)를 주면 그 봉투를 200 으로 넘긴다. 개발서버(httpClient)는 이때 그 HTTP 상태로 거부하므로
 * 같은 판정이 되도록 그 상태를 단 오류를 돌려준다(lib/t3q/schemas HTTP_OF_STATUS 와 같은 대응). 정상이면 null.
 */
const FAIL_HTTP: Record<string, number> = { TIMEOUT: 504, UPSTREAM_ERROR: 502, FORBIDDEN: 403, NO_RESULT: 404 };
export function envelopeFailure(env: { status?: string | null } | null | undefined): { status: number } | null {
  const http = env?.status ? FAIL_HTTP[env.status] : undefined;
  return http === undefined ? null : { status: http };
}
