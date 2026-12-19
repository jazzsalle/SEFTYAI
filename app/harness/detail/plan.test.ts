// 개발서버 nia_ai-frontend/tests/plan.test.ts(b624f4d) 를 vitest 로 옮김 — 단언은 node:assert 그대로, 상수 이름만 우리 것(UPPER_SNAKE). npx vitest run harness/detail
// 계획지식 상세 패널(SCR-UNE-206002) · 대화창 계획지식 목록 재료 — 개발반영요청 11-25 6번 · 13번 · ECA 행 312~326 · 185.
// 기능분해도 FUN-UFR-604003 · 604004 · 604005 · 604006 · 604002. 값은 docs/t3q/samples 의 T3Q 실측 모양을 따른다.
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { canOpenSource } from "@/lib/evidenceSource";
import {
  isPlanRef,
  otherVersions,
  pageOf,
  PLAN_PAGE,
  planBasicRows,
  planDetailContent,
  planEvidenceRows,
  planListMeta,
  planPassage,
  planSourceCaption,
  planSourceRows,
  proseList,
  planListRow,
  planRelated,
  planSummary,
  planSummaryCells,
  type PlanDetail,
} from "@/lib/plan";

/** T3Q-17 실측(GET_v1_plans_RBP-1024180202010.json) 을 줄인 것. */
const river: PlanDetail = {
  plan_id: "RBP-1024180202010",
  plan_type: "하천기본계획",
  name: "묵현천 하천기본계획",
  target_area: "묵현천(1024180)",
  agency: null,
  plan_period: null,
  base_year: 2020,
  version: "보고 2020.10",
  other_versions: [],
  content: { plan_summary: null, risk_causes: null, mitigation_measures: null, related_passage: null },
  type_specific_items: [
    { section: "문서", items: [{ label: "과업명", value: "묵현천 등 12개 하천기본계획" }, { label: "원천 파일 수", value: 98 }] },
    { section: "수문", items: [{ label: "확률강우량", value: null }, { label: "계획홍수량", value: "470 ㎥/s (0)" }] },
    { section: "위험", items: [{ label: "홍수취약·협착구간", value: null }, { label: "대응 착안점", value: null }] },
  ],
  linked_risk_area_count: null,
};

/** T3Q-06 실측의 위험지구 정비계획. */
const hazard: PlanDetail = {
  plan_id: "HZP-NDIZ",
  plan_type: "위험지구 정비계획",
  name: "자연재해위험개선지구 중기정비계획",
  target_area: "전국",
  base_year: null,
  version: null,
  linked_risk_area_count: 2848,
};

describe("isPlanRef", () => {
  it("PLAN 갈래이거나 RBP-·HZP- 꼴 ID 면 계획이다", () => {
    assert.equal(isPlanRef({ entity_type: "PLAN", entity_id: "RBP-1" }), true);
    assert.equal(isPlanRef({ entity_id: "HZP-NDIZ" }), true);
    assert.equal(isPlanRef({ entity_type: "RISK_AREA", entity_id: "HZ-212" }), false);
    // 갈래는 PLAN 이어도 ID 가 없으면 상세를 부를 수 없다.
    assert.equal(isPlanRef({ entity_type: "PLAN", entity_id: null }), false);
  });
});

describe("planSummary", () => {
  it("content.plan_summary 가 없으면 상자를 숨긴다(목록 summary 로 대신하지 않음)", () => {
    assert.equal(planSummary(river), null);
    assert.equal(planSummary({ ...river, content: { plan_summary: " 요약 " } }), "요약");
    assert.equal(planSummary({ ...hazard, summary: "2,848곳" } as PlanDetail), null);
  });
});

describe("planSummaryCells", () => {
  it("하천기본계획은 계획유형·기준연도, 정비계획은 계획유형·연결 위험지구 수만 남긴다", () => {
    assert.deepEqual(planSummaryCells(river), [
      { label: "계획유형", value: "하천기본계획" },
      { label: "기준연도", value: "2020년" },
    ]);
    assert.deepEqual(planSummaryCells(hazard), [
      { label: "계획유형", value: "위험지구 정비계획" },
      { label: "연결 위험지구 수", value: "2,848곳" },
    ]);
    assert.deepEqual(planSummaryCells({}), []);
  });
});

describe("planBasicRows", () => {
  it("수립기관·수립기간·판·기준연도·연결 위험지구 수는 없으면 줄째 숨기고, 기준연도에 「(계획 수립 기준)」을 붙인다", () => {
    assert.deepEqual(planBasicRows(river), [
      { label: "계획유형", value: "하천기본계획" },
      { label: "계획명·문서명", value: "묵현천 하천기본계획" },
      { label: "대상지역", value: "묵현천(1024180)" },
      { label: "기준연도", value: "2020년 (계획 수립 기준)" },
      { label: "판", value: "보고 2020.10" },
    ]);
    assert.deepEqual(
      planBasicRows(hazard).map((r) => r.label),
      ["계획유형", "계획명·문서명", "대상지역", "연결 위험지구 수"],
    );
  });

  it("계획유형·계획명·대상지역이 비면 지어내지 않고 「—」", () => {
    assert.deepEqual(planBasicRows({}).map((r) => r.value), ["—", "—", "—"]);
  });
});

describe("otherVersions", () => {
  it("글자(ID)나 객체 꼴을 모두 받고, ID 없는 판은 뺀다", () => {
    assert.deepEqual(otherVersions(river), []);
    assert.deepEqual(
      otherVersions({ other_versions: ["RBP-2", { plan_id: "RBP-3", version: "보고 2015.03" }, { version: "ID 없음" }] }),
      [
        { id: "RBP-2", label: "RBP-2" },
        { id: "RBP-3", label: "보고 2015.03" },
      ],
    );
  });
});

describe("planDetailContent", () => {
  it("고유 항목은 구역 소제목 아래 값 있는 줄만, 값이 모두 없는 구역은 숨긴다", () => {
    assert.deepEqual(planDetailContent(river), {
      rows: [],
      sections: [
        { title: "문서", rows: [{ label: "과업명", value: "묵현천 등 12개 하천기본계획" }, { label: "원천 파일 수", value: "98" }] },
        { title: "수문", rows: [{ label: "계획홍수량", value: "470 ㎥/s (0)" }] },
      ],
    });
  });

  it("위험원인·저감대책은 글자 목록이어도 줄로 잇는다", () => {
    const got = planDetailContent({ content: { risk_causes: ["협착", "월류"], mitigation_measures: "제방 보강" } });
    assert.deepEqual(got?.rows, [
      { label: "위험원인", value: "협착\n월류" },
      { label: "저감대책", value: "제방 보강" },
    ]);
  });

  it("상세내용이 통째로 없으면 null — 화면이 안내 문구를 적는다", () => {
    assert.equal(planDetailContent(hazard), null);
    assert.equal(planDetailContent({ type_specific_items: [{ section: "위험", items: [{ label: "대응 착안점", value: null }] }] }), null);
  });
});

describe("planRelated", () => {
  // T3Q-18 실측(POST_v1_kg_query.json) — 계획→하천 하나, 하천끼리의 관계 셋.
  const kg = {
    nodes: [
      { id: "RV-1024180", entity_type: "RIVER", name: "묵현천", has_geometry: false },
      { id: "RBP-1024180202010", entity_type: "PLAN", name: "묵현천 하천기본계획", has_geometry: false },
      { id: "RV-1002710", entity_type: "RIVER", name: "북한강", has_geometry: false },
    ],
    edges: [
      { source_id: "RBP-1024180202010", relation_type: "PLAN_TARGET_RIVER", target_id: "RV-1024180" },
      { source_id: "RV-1024180", relation_type: "TRIBUTARY_OF", target_id: "RV-1002710" },
    ],
  };

  it("계획과 직접 이어진 객체만 — 하천→상위 하천은 넣지 않는다", () => {
    assert.deepEqual(planRelated(kg, "RBP-1024180202010"), [
      { id: "RV-1024180", entityType: "RIVER", typeLabel: "하천", name: "묵현천", hasGeometry: false },
    ]);
  });

  it("모르는 갈래는 배지 글을 비우고, 도형은 T3Q 가 true 라 할 때만 있다고 본다", () => {
    const got = planRelated(
      {
        nodes: [
          { id: "HZ-1", entity_type: "RISK_AREA", name: "범천2지구", has_geometry: true },
          { id: "X-1", entity_type: "SOMETHING", name: "모르는 것" },
        ],
        edges: [
          { source_id: "HZP-NDIZ", target_id: "HZ-1" },
          { source_id: "X-1", target_id: "HZP-NDIZ" },
          { source_id: "HZP-NDIZ", target_id: "HZ-1" },
        ],
      },
      "HZP-NDIZ",
    );
    assert.deepEqual(
      got.map((r) => [r.id, r.typeLabel, r.hasGeometry]),
      [
        ["HZ-1", "위험·취약지역", true],
        ["X-1", null, false],
      ],
    );
  });

  it("관계가 없으면 빈 목록(영역 숨김)", () => {
    assert.deepEqual(planRelated(null, "RBP-1"), []);
    assert.deepEqual(planRelated({ nodes: [], edges: [] }, "RBP-1"), []);
  });
});

describe("pageOf", () => {
  it("처음 5건, 「{N}건 더보기」 한 번에 5건씩", () => {
    const list = Array.from({ length: 12 }, (_, i) => i);
    assert.deepEqual(pageOf(list, PLAN_PAGE), { visible: [0, 1, 2, 3, 4], rest: 7 });
    assert.equal(pageOf(list, PLAN_PAGE * 2).rest, 2);
    assert.equal(pageOf(list, PLAN_PAGE * 3).rest, 0);
  });
});

describe("planEvidenceRows · canOpenSource", () => {
  it("TITLE_ONLY 근거는 문서명만 서고 [근거 원문 보기]가 없다", () => {
    const item = { title: "2020 재해연보", page: "p.153", section_path: null, paragraphs: [], source_availability: "TITLE_ONLY" };
    assert.deepEqual(planEvidenceRows(item), [
      { label: "문서명", value: "2020 재해연보" },
      { label: "페이지", value: "p.153" },
    ]);
    assert.equal(canOpenSource(item), false);
  });

  it("쪽 본문 경로가 있고 열 원문이 있다고 할 때만 [근거 원문 보기]", () => {
    const url = "/v1/agent/query/REQ-1/doc-refs/d1";
    assert.equal(canOpenSource({ source_availability: "FULL_TEXT", url }), true);
    assert.equal(canOpenSource({ source_availability: "AGGREGATE_ONLY", url }), false);
    assert.equal(canOpenSource({ source_availability: "FULL_TEXT" }), false);
    assert.equal(canOpenSource({ url: "https://elsewhere.example/doc" }), false);
  });

  it("절·항목과 관련 인용을 받은 그대로", () => {
    assert.deepEqual(planEvidenceRows({ section_title: "3.2 홍수량", paragraphs: ["첫 문단", { text: "둘째 문단" }] }), [
      { label: "절·항목", value: "3.2 홍수량" },
      { label: "관련 인용", value: "첫 문단\n둘째 문단" },
    ]);
  });
});

describe("planListMeta · planListRow", () => {
  it("「{계획유형} · {대상지역} · {기준연도}년」, 기준연도가 없으면 「-」", () => {
    assert.equal(planListMeta(river), "하천기본계획 · 묵현천(1024180) · 2020년");
    assert.equal(planListMeta(hazard), "위험지구 정비계획 · 전국 · -");
  });

  it("이름은 T3Q-06 name — 아직 없으면 답의 이름만 두고 작은 글은 비운다", () => {
    assert.deepEqual(planListRow("용역명", river), { name: "묵현천 하천기본계획", meta: ["하천기본계획 · 묵현천(1024180) · 2020년", "RBP-1024180202010"] });
    assert.deepEqual(planListRow("용역명", undefined), { name: "용역명", meta: [] });
  });

  it("계획 ID · 수립기간 · 요약은 값이 온 것만 잇는다(FUN-UFR-604002)", () => {
    const full = { plan_id: "HZP-1", plan_type: "위험지구 정비계획", name: "중기계획", target_area: "전국", plan_period: "2021~2025", summary: "2,848곳" };
    assert.deepEqual(planListRow("", full).meta, ["위험지구 정비계획 · 전국 · -", "HZP-1", "수립기간 2021~2025", "2,848곳"]);
    assert.deepEqual(planListRow("", { ...full, plan_id: null, plan_period: null, summary: " " }).meta, ["위험지구 정비계획 · 전국 · -"]);
  });
});

describe("계획 출처·관련 구절(FUN-UFR-604004)", () => {
  it("문서·절·쪽 — 같은 쪽이면 한 번만, 없는 구역은 만들지 않는다", () => {
    const rows = planSourceRows({
      content: { sources: { plan_summary: { document: "기본계획", heading: "1.1 목적", page: 51, page_to: 51 }, risk_causes: { document: "기본계획", page: 109, page_to: 115 } } },
    });
    assert.deepEqual(rows, [
      { label: "계획요약", value: "기본계획 · 1.1 목적 · p.51" },
      { label: "위험원인", value: "기본계획 · p.109~115" },
    ]);
    assert.deepEqual(planSourceRows({ content: {} }), []);
  });

  it("출처 범위가 REPORT 면 여러 하천 공통 글임을 알린다", () => {
    const rows = planSourceRows({
      content: { sources: { plan_summary: { document: "기본계획", scope: "REPORT" }, risk_causes: { document: "기본계획", scope: "RIVER" } } },
    });
    assert.deepEqual(rows.map((r) => r.value), ["기본계획 · 여러 하천에 공통인 글", "기본계획"]);
  });

  it("출처 캡션은 칸마다 「출처 · 문서명 · p.쪽」, 없으면 null", () => {
    const plan = {
      content: { sources: { plan_summary: { document: "매포천_20220570", heading: "1.1 목적", page: 216, page_to: 218 }, risk_causes: { page: 550 } } },
    };
    assert.equal(planSourceCaption(plan, "계획요약"), "출처 · 매포천_20220570 · p.216~218");
    assert.equal(planSourceCaption(plan, "위험원인"), "출처 · p.550");
    assert.equal(planSourceCaption(plan, "저감대책"), null);
    assert.equal(planSourceCaption(plan, "그 밖"), null);
  });

  it("기호 목록 글만 줄 목록으로 — 문단은 null", () => {
    assert.deepEqual(proseList("∘ 하천 협착\n∘ 제방 월류\n - 저지대 침수"), ["∘ 하천 협착", "∘ 제방 월류", "- 저지대 침수"]);
    assert.equal(proseList("매포천의 경우 1992년 1월에 지방하천으로 지정되어\n2004년 기본계획을 수립했다."), null);
    assert.equal(proseList("∘ 한 줄뿐"), null);
  });

  it("관련 구절은 글이 있을 때만", () => {
    assert.deepEqual(planPassage({ content: { related_passage: { heading: "목적", text: " 본문 " } } }), { heading: "목적", text: "본문" });
    assert.equal(planPassage({ content: { related_passage: null } }), null);
  });
});

describe("planRelated — T3Q v1.1 노드 칸(FUN-UFR-604005)", () => {
  it("저수지는 T3Q 지구 종류 이름, 시군구·관계 이름, 도형 열쇠를 옮긴다", () => {
    const [r] = planRelated(
      {
        nodes: [
          {
            id: "HZ-3216",
            entity_type: "FACILITY",
            name: "갈계",
            kind_label: "재해위험저수지",
            region: { sigungu_name: "거창군" },
            has_geometry: true,
            map: { key: "spatial_object_id", value: "HZ-3216" },
          },
        ],
        edges: [{ source_id: "HZP-1", target_id: "HZ-3216", relation_type_label: "계획 수록 지구" }],
      },
      "HZP-1",
    );
    assert.deepEqual([r.typeLabel, r.detail, r.map], ["재해위험저수지", "거창군 · 계획 수록 지구", { key: "spatial_object_id", value: "HZ-3216" }]);
  });

  it("지구 종류 이름이 없는 시설도 배지가 빠지지 않는다", () => {
    const [r] = planRelated(
      { nodes: [{ id: "UP-1", entity_type: "FACILITY", name: "지하차도" }], edges: [{ source_id: "HZP-1", target_id: "UP-1" }] },
      "HZP-1",
    );
    assert.equal(r.typeLabel, "잠재 위험요소·취약시설");
  });
});
