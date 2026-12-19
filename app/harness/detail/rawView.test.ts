// 개발서버 nia_ai-frontend/tests/rawView.test.ts(b624f4d) 를 vitest 로 옮김 — 단언은 node:assert 그대로, 상수 이름만 우리 것(UPPER_SNAKE). npx vitest run harness/detail
// 원본 항목 보기에 내부 DB 값이 그대로 나오지 않게(SCR-UNE-205003, FUN-UFR-205003).
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { fmtValue } from "@/lib/format";
import { readableRaw } from "@/lib/rawView";

const read = (v: unknown) => readableRaw(v, fmtValue);

describe("readableRaw", () => {
  it("ID·코드·근거 번호·영문 키를 빼고 사람이 읽는 값은 남긴다", () => {
    const got = read({
      object_id: "HZ-1567",
      spatial_object_id: "HZ-1567",
      data_group: "RISK_AREA",
      name: "삼락",
      admin_area: { admin_code: "2653010100", name: "부산광역시 사상구 삼락동" },
      has_geometry: true,
      geometry_precision: "jibun",
      risk: {
        designation_no: "부산-12",
        attributes: [{ key: "hazard_type", label: "재해유형", value: "침수위험", evidence_ref: "EV-OBJ-HZ-1567" }],
      },
      basis: {
        related_plans: [{ plan_id: "HZP-NDIZ", name: "중기정비계획" }],
        related_documents: [{ title: "총괄조서 61행", evidence_ref: "EV-OBJ-HZ-1567" }],
      },
      source: { name: "중기정비계획", row_no: 61 },
    });
    assert.deepEqual(got, {
      name: "삼락",
      admin_area: { name: "부산광역시 사상구 삼락동" },
      risk: { designation_no: "부산-12", attributes: [{ label: "재해유형", value: "침수위험" }] },
      basis: { related_plans: [{ name: "중기정비계획" }], related_documents: [{ title: "총괄조서 61행" }] },
      source: { name: "중기정비계획", row_no: 61 },
    });
  });

  it("등급은 상태 코드 없이 값만, 제공하지 않는다고 온 것은 그 말로", () => {
    assert.deepEqual(read({ grade: { value: "가", status: "PROVIDED" } }), { grade: "가" });
    assert.deepEqual(read({ grade: { value: null, status: "NOT_PROVIDED" } }), {
      grade: "해당 정보가 제공되지 않습니다.",
    });
  });

  it("연도 속성에는 천 단위 쉼표를 찍지 않고, 양은 찍는다", () => {
    const got = read([
      { key: "project_start_year", label: "사업 시작연도", value: 2022 },
      { key: "residents", label: "거주인구", value: 1200 },
    ]);
    assert.deepEqual(got, [
      { label: "사업 시작연도", value: "2022" },
      { label: "거주인구", value: "1,200" },
    ]);
  });

  it("내부 값만 있던 줄은 빈 줄로 남기지 않는다", () => {
    assert.deepEqual(read({ past_events: [{ evidence_ref: "EV-1" }] }), { past_events: [] });
  });
});
