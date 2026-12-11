/**
 * 시연 모드의 받아 둔 답 자리 고르기 — 개발서버 features/search/lib/storedPin.ts(6d3c72d · a68d934) 이식(FUN-UFR-301006).
 *  · 브리핑은 질문 글과 「지역」이 모두 같을 때만 받아 둔 답을 쓴다 — 브리핑 기본 세트 글은 지역마다 같아(「우리 지역에서 …」)
 *    글만 보면 영천·인제 브리핑에 부산 답이 놓인다(개발서버 사용자 지시 2026-11-24).
 *  · 지역 열쇠는 기준지역 코드(lib/baseRegion baseKey — 가장 아래 단계 법정동 코드)다. 개발서버는 지역 이름(region_name)으로 견준다.
 *  · 받았는지(received)·시연 모드 대상 계정인지·질문 글이 받아 둔 답과 같은지는 서버가 본다(lib/server/jobs submitJob) — 화면은 자리만 고른다.
 * 화면·서버가 함께 쓴다(브라우저 전용 코드 없음).
 */
import { DAY_ITEMS, DEMO_SHOW, type DemoItem, type PilotRegion } from "./library";

export interface StoredPinLike {
  pin_id: string;
  question: string;
  /** 받은 시각 — null = 아직 받지 않음, 없으면(undefined) 화면이 모름(서버가 본다) */
  received_at?: string | null;
}

export interface RegionPinLike extends StoredPinLike {
  /** 지역 열쇠 — 우리는 기준지역 코드 */
  region: string;
}

/** 브리핑 받아 둔 자리 — 예열이 받아 두고 브리핑이 쓴다(BF-지역-번호) */
const BRIEFING_PIN_PREFIX = "BF-";

/**
 * 브리핑 항목에 쓸 받아 둔 자리 — 질문 글과 지역이 모두 같고, 아직 받지 않은 것으로 알려진 자리는 뺀다(개발서버 pickBriefingPin).
 */
export function pickBriefingPin<T extends RegionPinLike>(pins: readonly T[], question: string, region: string): T | null {
  return pins.find((p) => p.question.trim() === question.trim() && p.region === region && p.received_at !== null) ?? null;
}

/** 이 지역의 브리핑 예열 대상 — 브리핑 받아 둘 자리 가운데 지역이 같은 것. 차례는 목록 차례(묶음·자리 순서) 그대로(개발서버 briefingWarmTargets) */
export function briefingWarmTargets<T extends RegionPinLike>(pins: readonly T[], region: string): T[] {
  return pins.filter((p) => p.pin_id.startsWith(BRIEFING_PIN_PREFIX) && p.region === region);
}

/**
 * 받아 둔 답 자리의 지역 = 개발서버 DemoPinSeed 의 기준지역(부산광역시 2600000000 · 영천시 4723000000 · 인제군 5181000000 · 대전광역시 · 서울특별시)을
 * 우리 기준지역 코드로. 자동 시연 DemoRegions 와 같은 단계(부산·대전·서울은 시·도, 영천·인제는 시·군·구)
 */
export const PIN_REGION_CODE: Record<PilotRegion, string> = { busan: "26", yeongcheon: "47230", inje: "51810", daejeon: "30", seoul: "11" };

const briefingPin = (id: string, region: PilotRegion, scene: string, title: string, text: string): DemoItem => ({
  id, regions: [region], scene, stage: "특보", category: scene === "B1" ? "위험·취약지역" : scene === "B2" ? "과거 피해 이력" : "통제·대피 대상", title, text, cond: {},
});
/** 브리핑 기본 세트 네 글 — 부산(lib/library BF-BS-01~04)과 같은 글(개발서버 DemoPinSeed) */
const BRIEFING_SET: [scene: string, title: string, text: string][] = [
  ["B1", "브리핑 — 위험·취약지역", "우리 지역에서 먼저 점검해야 할 위험·취약지역은 어디인가요?"],
  ["B2", "브리핑 — 과거 피해 이력", "위험·취약지역 중 과거 재난 때 실제로 피해가 났던 곳과 피해 내용은?"],
  ["B3", "브리핑 — 통제·대피 대상", "통제하거나 주민 대피가 필요할 수 있는 도로·지하차도·인명피해 우려지역은?"],
  ["B4", "브리핑 — 홍수취약지구", "우리 지역 하천의 홍수취약지구와 특보지점, 대응수위를 알려줘"],
];

/**
 * 영천·인제 브리핑 받아 둘 자리(BF-YC-01~04 · BF-IJ-01~04) — 개발서버 DemoPinSeed(6d3c72d). 브리핑 예열이 받아 두고 브리핑이 쓴다.
 * 한눈 요약 질의 목록에는 내지 않는다(개발서버 dayScript 에도 없음 — 부산 BF-BS 만 목록에 있다)
 */
export const BRIEFING_PINS: DemoItem[] = [
  ...BRIEFING_SET.map(([scene, title, text], i) => briefingPin(`BF-YC-0${i + 1}`, "yeongcheon", scene, title, text)),
  ...BRIEFING_SET.map(([scene, title, text], i) => briefingPin(`BF-IJ-0${i + 1}`, "inje", scene, title, text)),
];

/** 받아 둘 자리 → 지역 열쇠를 붙인 꼴 */
export const regionPins = (items: readonly DemoItem[]): (RegionPinLike & { item: DemoItem })[] =>
  items.map((d) => ({ pin_id: d.id, question: d.text, region: PIN_REGION_CODE[d.regions[0]], item: d }));

/** 브리핑이 찾아볼 받아 둔 자리 전부 — 질문 모음 「시연」·「한눈 요약 질의」(부산 BF-BS 포함) + 영천·인제 브리핑 자리 */
export const BRIEFING_PIN_POOL = regionPins([...DEMO_SHOW, ...DAY_ITEMS, ...BRIEFING_PINS]);
