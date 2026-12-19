// 개발서버 nia_ai-frontend/tests/relatedMeta.test.ts(b624f4d) 를 vitest 로 옮김 — 단언은 node:assert 그대로, 상수 이름만 우리 것(UPPER_SNAKE). npx vitest run harness/detail
// 사건 상세 연관 객체 줄의 덧말(FUN-UFR-504001) — 객체 ID 는 화면에 적지 않는다(상세·지도 연결에만 쓴다).
import { test } from "vitest";
import assert from "node:assert/strict";
import { relatedMeta, relatedRows } from "@/lib/eventSections";

const kg = {
  nodes: [
    { id: "HZ-5282", entity_type: "RISK_AREA", kind_label: "붕괴위험지역(정비 중기계획)", name: "고흥3", region: { sido_name: "전라남도", sigungu_name: "고흥군" }, has_geometry: true, map: { key: "k", value: "v" } },
    { id: "HZ-530", entity_type: "RISK_AREA", kind_label: "자연재해위험개선지구", name: "구영1", region: { sido_name: "경상남도", sigungu_name: "거제시" } },
  ],
  edges: [
    { source_id: "EV-1", target_id: "HZ-5282", relation_type_label: "피해·복구 기록 연결 지구", link_rule_label: "지구 300m 안" },
    { source_id: "EV-1", target_id: "HZ-530", relation_type_label: "피해·복구 기록 연결 지구", link_rule_label: "지구 이름 일치" },
  ],
};

test("relatedMeta_연관객체줄_지역관계근거만적고객체ID는적지않는다", () => {
  const rows = relatedRows("EV-1", kg as never);
  assert.deepEqual(rows.map(relatedMeta), [
    "전라남도 고흥군 · 피해·복구 기록 연결 지구 · 지구 300m 안",
    "경상남도 거제시 · 피해·복구 기록 연결 지구 · 지구 이름 일치",
  ]);
  for (const r of rows) assert.ok(!relatedMeta(r).includes(r.id), r.id);
});

test("relatedMeta_객체ID는연결에남는다_상세와지도는그대로연다", () => {
  const [row] = relatedRows("EV-1", kg as never);
  assert.equal(row.id, "HZ-5282");
  assert.equal(row.ref.entity_id, "HZ-5282");
});

test("relatedMeta_근거없음과빈지역_빼고적는다", () => {
  assert.equal(relatedMeta({ region: "", relation: "피해·복구 기록 연결 지구", basis: "—" }), "피해·복구 기록 연결 지구");
  assert.equal(relatedMeta({ region: "", relation: "", basis: "—" }), "");
});
