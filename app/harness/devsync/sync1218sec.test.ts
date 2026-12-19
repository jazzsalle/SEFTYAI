// 개발서버 b624f4d tests/*.test.ts 를 그대로 옮긴 것(로그인·세션·접근성 묶음) — node:test → vitest, 경로만 바꿈
// npx vitest run harness/devsync/sync1218sec
import assert from "node:assert/strict";
import { describe, it, test } from "vitest";
import { shouldRescueFocus, shouldReturnToOpener } from "@/lib/focusReturn"
import { normalizeDateInput } from "@/components/explore/period"
import { countLabel, dateLabel } from "@/lib/traceLog"
import { afterLoginPath, emptyLoginFields } from "@/lib/loginRules"
import { pageTitle } from "@/lib/pageTitle"
import {
  bandMessage,
  BlockedMessage,
  checkEnv,
  deviceResolution,
  meetsResolution,
  parseBrowser,
} from "@/lib/runtimeEnv"
import { expiryWarningLeft, formatMmSs } from "@/lib/sessionExpiry"
import { tableCaption } from "@/lib/tableCaption"

describe("focusReturn", () => {
// 초점 복귀 판단 — KWCAG 2.2 6.1.2 초점 이동과 표시. 실행: npm test

const body = { name: 'body' }
const other = { name: 'other' }
const alive = { isConnected: true }
const gone = { isConnected: false }

describe('창을 닫을 때 연 단추로 초점 돌려주기', () => {
  it('초점을 잃었으면 돌려준다', () => {
    assert.equal(shouldReturnToOpener(alive, body, body, false), true)
  })
  it('닫히는 창 안에 초점이 있으면 돌려준다', () => {
    assert.equal(shouldReturnToOpener(alive, other, body, true), true)
  })
  it('사람이 다른 곳을 짚었으면 뺏지 않는다', () => {
    assert.equal(shouldReturnToOpener(alive, other, body, false), false)
  })
  it('연 단추가 없거나 사라졌으면 그대로 둔다', () => {
    assert.equal(shouldReturnToOpener(null, body, body, false), false)
    assert.equal(shouldReturnToOpener(gone, body, body, false), false)
  })
})

describe('화면 조각이 바뀐 뒤 초점 건지기', () => {
  it('초점 쥐던 요소가 없어져 초점을 잃으면 옮긴다', () => {
    assert.equal(shouldRescueFocus(gone, body, body), true)
  })
  it('요소가 남아 있으면 옮기지 않는다', () => {
    assert.equal(shouldRescueFocus(alive, body, body), false)
  })
  it('패널에 초점이 있던 적이 없으면 옮기지 않는다', () => {
    assert.equal(shouldRescueFocus(null, body, body), false)
  })
  it('초점이 다른 곳에 있으면 옮기지 않는다', () => {
    assert.equal(shouldRescueFocus(gone, other, body), false)
  })
})
});

describe("loginRules", () => {
test('빈 칸만 골라 칸별 안내를 준다', () => {
  assert.deepEqual(emptyLoginFields('  ', ''), {
    userId: '아이디를 입력하세요.',
    password: '비밀번호를 입력하세요.',
  })
  assert.deepEqual(emptyLoginFields('user1', ''), { password: '비밀번호를 입력하세요.' })
  assert.deepEqual(emptyLoginFields('user1', ' '), {})
})

test('로그인하면 어느 주소에서 왔든 첫 화면, 초기 비밀번호면 변경 화면으로 간다', () => {
  assert.equal(afterLoginPath(false), '/explore')
  assert.equal(afterLoginPath(undefined), '/explore')
  assert.equal(afterLoginPath(true), '/password')
})
});

describe("pageTitle", () => {
test('화면 이름이 앞에 오는 제목', () => {
  assert.equal(pageTitle('대화 이력'), '대화 이력 | 재난안전 AI데이터 활용 서비스')
})
});

describe("runtimeEnv", () => {
// 실행환경 검사 — 기능분해도 FUN-UFR-908007, 화면설계서 SCR-UNE-102003 · SCR-UNE-101001. 실행: npm test

const UA = {
  chrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  oldChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/99.0.0.0 Safari/537.36',
  edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  firefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0',
  safari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  ie11: 'Mozilla/5.0 (Windows NT 10.0; WOW64; Trident/7.0; rv:11.0) like Gecko',
  ie10: 'Mozilla/5.0 (compatible; MSIE 10.0; Windows NT 6.1; Trident/6.0)',
}
const FHD = { width: 1920, height: 1080 }

describe('parseBrowser', () => {
  it('Edge 는 Chrome 글자가 있어도 Edge 로 가른다', () => {
    assert.deepEqual(parseBrowser(UA.edge), { name: 'Edge', version: 131 })
  })
  it('Chrome · Firefox · Safari 의 주 버전을 읽는다', () => {
    assert.deepEqual(parseBrowser(UA.chrome), { name: 'Chrome', version: 131 })
    assert.deepEqual(parseBrowser(UA.firefox), { name: 'Firefox', version: 128 })
    assert.deepEqual(parseBrowser(UA.safari), { name: 'Safari', version: 17 })
  })
  it('IE 10·11 은 Internet Explorer 로 읽는다', () => {
    assert.deepEqual(parseBrowser(UA.ie11), { name: 'Internet Explorer', version: 11 })
    assert.equal(parseBrowser(UA.ie10).name, 'Internet Explorer')
  })
  it('모르는 글자는 알 수 없음', () => {
    assert.deepEqual(parseBrowser(''), { name: '알 수 없음', version: 0 })
  })
})

describe('meetsResolution', () => {
  it('1920×1080 이상이면 통과', () => {
    assert.equal(meetsResolution(FHD), true)
    assert.equal(meetsResolution({ width: 2560, height: 1440 }), true)
  })
  it('가로나 세로가 모자라면 미달', () => {
    assert.equal(meetsResolution({ width: 1366, height: 768 }), false)
    assert.equal(meetsResolution({ width: 1920, height: 900 }), false)
  })
  it('세로로 돌린 화면은 짧은 변끼리 견준다', () => {
    assert.equal(meetsResolution({ width: 1080, height: 1920 }), true)
  })
})

describe('deviceResolution', () => {
  it('운영체제 화면 배율을 되돌린다 — 125% 의 1536×864 는 1920×1080', () => {
    assert.deepEqual(deviceResolution({ width: 1536, height: 864 }, 1.25), FHD)
  })
  it('배율을 모르면 1 로 본다', () => {
    assert.deepEqual(deviceResolution(FHD, 0), FHD)
  })
})

describe('checkEnv', () => {
  it('IE 는 차단하고 띠는 달지 않는다', () => {
    const e = checkEnv(UA.ie11, FHD, 1)
    assert.equal(e.blocked, true)
    assert.equal(e.warn, false)
  })
  it('지원 브라우저·해상도면 아무것도 하지 않는다', () => {
    const e = checkEnv(UA.chrome, FHD, 1)
    assert.equal(e.blocked, false)
    assert.equal(e.warn, false)
  })
  it('해상도가 모자라면 막지 않고 띠만 단다', () => {
    const e = checkEnv(UA.chrome, { width: 1366, height: 768 }, 1)
    assert.equal(e.blocked, false)
    assert.equal(e.warn, true)
  })
  it('시험하지 않은 브라우저(낮은 버전·알 수 없음)도 띠를 단다', () => {
    assert.equal(checkEnv(UA.oldChrome, FHD, 1).warn, true)
    assert.equal(checkEnv('curl/8', FHD, 1).warn, true)
  })
  it('브라우저 확대로 좁아진 창은 해상도 부족이 아니다 — 기기 화면만 본다', () => {
    // 200% 확대: 창(innerWidth)은 960 이지만 screen 은 그대로 1920×1080, 배율만 2.
    assert.equal(checkEnv(UA.chrome, FHD, 2).warn, false)
  })
})

describe('문구', () => {
  it('차단 문구', () => {
    assert.equal(
      BlockedMessage,
      '이 환경에서는 서비스를 이용할 수 없습니다. 지원하는 브라우저와 화면 해상도에서 다시 접속하세요.',
    )
  })
  it('띠 문구는 브라우저·해상도를 채운다', () => {
    const e = checkEnv(UA.chrome, { width: 1366, height: 768 }, 1)
    assert.equal(
      bandMessage(e),
      '지원하지 않는 환경(Chrome 131 · 1366×768)이라 화면이 잘리거나 일부 기능이 동작하지 않을 수 있습니다.',
    )
  })
})
});

describe("sessionExpiry", () => {
test('로그인 전에는 안내하지 않는다', () => {
  assert.equal(expiryWarningLeft(null, 1_000), null)
})

test('1분보다 많이 남으면 안내하지 않는다', () => {
  assert.equal(expiryWarningLeft(61_001, 1_000), null)
})

test('1분 남으면 안내한다', () => {
  assert.equal(expiryWarningLeft(61_000, 1_000), 60_000)
})

test('시간이 지나도 서버 답이 올 때까지 0 으로 남는다', () => {
  assert.equal(expiryWarningLeft(1_000, 5_000), 0)
})

test('남은 시간은 MM:SS 로 쓴다', () => {
  assert.equal(formatMmSs(59_900), '00:59')
  assert.equal(formatMmSs(60_000), '01:00')
  assert.equal(formatMmSs(0), '00:00')
})
});

describe("tableCaption", () => {
test('머리글을 이어 제목을 만든다', () => {
  assert.equal(tableCaption(['시설명', '위치', '등급']), '시설명, 위치, 등급 표')
})

test('빈 머리글·같은 머리글·줄바꿈은 정리한다', () => {
  assert.equal(tableCaption(['', ' 일시\n(시각) ', '일시 (시각)', '  ']), '일시 (시각) 표')
})

test('머리글이 많으면 다섯까지만', () => {
  assert.equal(tableCaption(['a', 'b', 'c', 'd', 'e', 'f']), 'a, b, c, d, e 등 표')
})

test('머리글이 없으면 대신할 이름', () => {
  assert.equal(tableCaption([''], '행동매뉴얼 표'), '행동매뉴얼 표')
})
});

describe("normalizeDateInput · traceLog", () => {
  test("숫자만·-·/ 로 적은 날짜를 2026.07.25 꼴로 맞춘다(감리 FC-033)", () => {
    for (const v of ["20260725", "2026-07-25", "2026/07/25", " 2026.07.25 "]) assert.equal(normalizeDateInput(v), "2026.07.25");
  });
  test("없는 날짜·알아볼 수 없는 글자는 그대로 둔다", () => {
    for (const v of ["20261345", "2026.02.31", "2026.7.5", "어제", ""]) assert.equal(normalizeDateInput(v), v);
  });
  test("추적로그 날짜와 건수", () => {
    assert.equal(dateLabel("20261217"), "2026-12-17");
    assert.equal(dateLabel("memo"), "memo");
    assert.equal(countLabel(1536), "1,536건");
  });
});
