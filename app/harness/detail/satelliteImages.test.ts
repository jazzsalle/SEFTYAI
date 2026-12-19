// 개발서버 nia_ai-frontend/tests/satelliteImages.test.ts(b624f4d) 를 vitest 로 옮김 — 단언은 node:assert 그대로, 상수 이름만 우리 것(UPPER_SNAKE). npx vitest run harness/detail
// 사건 상세 위성영상 영역 재료 — 화면설계서 SCR-UNE-204002(14번 예외 · 아코디언 7·10번) · T3Q-32 응답 규격 초안 11/20. 실행: npm test
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import {
  capturedText,
  handleKey,
  imageAlt,
  imageMetaLine,
  satelliteView,
  type SatelliteItem,
} from "@/lib/satelliteImages";

const pre: SatelliteItem = {
  image_id: "P", phase: "PRE", sensor_type: "OPTICAL", captured_at: "2020-07-14T11:16:00+09:00",
  satellite: "Sentinel-2B", sensor: "MSI", gsd_m: 10, cloud_cover_pct: 12.4,
  access: { type: "IMAGE_URL", url: "/v1/x/image" }, registration: { pair_id: "PAIR-01" }, labels: null,
};
const post: SatelliteItem = { ...pre, image_id: "Q", phase: "POST", captured_at: "2020-07-29T11:16:00+09:00", satellite: "Sentinel-2A", cloud_cover_pct: 31 };

describe("satelliteView — 영상이 하나도 없을 때", () => {
  it("모든 시점이 전달 전이면 「아직 확인할 수 없습니다」", () => {
    const v = satelliteView({ items: [], missing_phases: [{ phase: "ALL", reason: "NOT_DELIVERED" }] });
    assert.deepEqual(v, { kind: "empty", message: "위성영상을 아직 확인할 수 없습니다." });
  });
  it("시점별로 모두 전달 전이어도 같다", () => {
    const v = satelliteView({ items: [], missing_phases: ["PRE", "EVENT", "POST"].map((phase) => ({ phase, reason: "NOT_DELIVERED" })) });
    assert.equal(v.kind === "empty" && v.message, "위성영상을 아직 확인할 수 없습니다.");
  });
  it("원천에 없거나 범위 밖이면 「연결된 위성영상이 없습니다」", () => {
    const v = satelliteView({ items: [], missing_phases: [{ phase: "PRE", reason: "OUT_OF_COVERAGE" }, { phase: "POST", reason: "OUT_OF_PERIOD" }] });
    assert.equal(v.kind === "empty" && v.message, "연결된 위성영상이 없습니다.");
  });
  it("결과 자체가 없어도 안내만 낸다", () => {
    assert.equal(satelliteView(null).kind, "empty");
    assert.equal(satelliteView({}).kind, "empty");
  });
});

describe("satelliteView — 영상이 있을 때", () => {
  it("전·후가 모두 있으면 비교 한 쌍, 재난 시점은 없다", () => {
    const v = satelliteView({ items: [pre, post], missing_phases: [] });
    assert.equal(v.kind, "ok");
    if (v.kind !== "ok") return;
    assert.equal(v.compare?.before.item?.image_id, "P");
    assert.equal(v.compare?.after.item?.image_id, "Q");
    assert.equal(v.event, null);
    assert.equal(v.hasFloodLabel, false);
  });
  it("한 시점이 없으면 그 자리에 「영상 미확보 {시점}」", () => {
    const v = satelliteView({ items: [pre], missing_phases: [{ phase: "POST", reason: "CLOUD_COVERED" }] });
    assert.equal(v.kind === "ok" && v.compare?.after.notice, "영상 미확보 재난 후");
    assert.equal(v.kind === "ok" && v.compare?.before.notice, null);
  });
  it("목록에 없고 사유도 없는 시점도 미확보로 적는다", () => {
    const v = satelliteView({ items: [post], missing_phases: [] });
    assert.equal(v.kind === "ok" && v.compare?.before.notice, "영상 미확보 재난 전");
  });
  it("전달 전 시점은 「영상 확인 전 {시점}」", () => {
    const v = satelliteView({ items: [pre], missing_phases: [{ phase: "POST", reason: "NOT_DELIVERED" }] });
    assert.equal(v.kind === "ok" && v.compare?.after.notice, "영상 확인 전 재난 후");
  });
  it("이미지 주소가 아직 없는 영상은 메타는 두고 「영상 확인 전」", () => {
    const noUrl = { ...pre, access: { type: "IMAGE_URL", url: null, available_from: "2026-12-11" } };
    const v = satelliteView({ items: [noUrl, post], missing_phases: [] });
    assert.equal(v.kind === "ok" && v.compare?.before.notice, "영상 확인 전 재난 전");
    assert.equal(v.kind === "ok" && v.compare?.before.item?.image_id, "P");
  });
  it("재난 시점은 영상이 오거나 안내 대상일 때만 나온다", () => {
    const ev: SatelliteItem = { ...pre, image_id: "E", phase: "EVENT", sensor_type: "SAR", cloud_cover_pct: null };
    assert.equal(satelliteView({ items: [pre, post, ev] }).kind === "ok" && (satelliteView({ items: [pre, post, ev] }) as { event: unknown }).event !== null, true);
    const v = satelliteView({ items: [pre, post], missing_phases: [{ phase: "EVENT", reason: "NOT_IN_ARCHIVE" }] });
    assert.equal(v.kind === "ok" && v.event?.notice, "영상 미확보 재난 시점");
  });
  it("홍수 탐지 라벨이 있을 때만 침수 영역 스위치를 보인다", () => {
    const v = satelliteView({ items: [{ ...post, labels: [{ kind: "flood" }] }, pre] });
    assert.equal(v.kind === "ok" && v.hasFloodLabel, true);
  });
});

describe("표시 문구", () => {
  it("촬영일시는 받은 KST 값을 그대로 잘라 쓴다", () => {
    assert.equal(capturedText(pre), "2020.07.14 11:16");
    assert.equal(capturedText({}), "—");
  });
  it("구름은 광학 영상만 적는다", () => {
    assert.equal(imageMetaLine(pre), "Sentinel-2B·MSI · 해상도 10m · 구름 12.4%");
    assert.equal(imageMetaLine({ ...pre, sensor_type: "SAR", cloud_cover_pct: null }), "Sentinel-2B·MSI · 해상도 10m");
  });
  it("대체 텍스트는 「{사건명} 재난 전/후 위성영상 · {촬영일시}」", () => {
    assert.equal(imageAlt("부산 호우", pre), "부산 호우 재난 전/후 위성영상 · 2020.07.14 11:16");
  });
});

describe("handleKey — 비교 손잡이", () => {
  it("←·→ 는 10%씩, 양 끝에서 멈춘다", () => {
    assert.equal(handleKey(50, "ArrowLeft"), 40);
    assert.equal(handleKey(50, "ArrowRight"), 60);
    assert.equal(handleKey(3, "ArrowLeft"), 0);
    assert.equal(handleKey(97, "ArrowRight"), 100);
  });
  it("Home·End 는 양 끝, 그 밖의 키는 건드리지 않는다", () => {
    assert.equal(handleKey(50, "Home"), 0);
    assert.equal(handleKey(50, "End"), 100);
    assert.equal(handleKey(50, "a"), null);
  });
});
