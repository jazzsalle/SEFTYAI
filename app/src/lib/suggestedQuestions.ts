/**
 * 질문 모음 「추천 질문」 갈피 — T3Q-03 추천 질문을 부르고 묶는 규칙(FUN-UFR-301006).
 * 개발서버 features/search/lib/suggestedQuestions.ts(defdc8a · 4c45685) 이식 — 화면과 떼어 둔 까닭은 단위 테스트.
 * 질문 글은 T3Q 가 준 그대로 보이고 보낸다(지역 이름을 우리가 바꿔 넣지 않는다 — T3Q 는 시·도 단위로 맞춰 준다).
 * 화면·서버가 함께 쓴다(브라우저 전용 코드 없음).
 */

/** 추천 질문 한 건(GET /v1/suggested-questions items[]) — 글·분류만 쓴다 */
export interface SuggestedQuestion {
  question_id: string;
  group?: string | null;
  /** 분류 이름 — 묶음 제목 */
  group_label?: string | null;
  /** 누르면 그대로 질문이 된다 */
  text: string;
  data_api?: string | null;
}

/** 우리가 읽는 봉투 칸 — 상태·빈 칸 사유·질문 목록 */
export interface SuggestedEnvelope {
  status?: string | null;
  data_gaps?: { component?: string | null; reason?: string | null }[] | null;
  result?: { items?: SuggestedQuestion[] | null } | null;
}

/** 분류마다 받는 질문 수. T3Q 의 상한이 10이다(설명서 T3Q-03 · 11/20 메일) */
export const SUGGESTED_PER_GROUP = 10;

/**
 * T3Q 에 붙일 조건 — 분류당 10건, 기준지역이 있으면 그 법정동 코드(10자리로 채움 — query_context region 과 같은 꼴).
 * 전국(null · 빈 글)이면 지역 칸 자체를 보내지 않는다. 재난상황 조건은 싣지 않는다 — 질문 모음은 조건 없이 질문 글만 다룬다(UFR-006-001-11)
 */
export function suggestedQuery(adminCode: string | null): Record<string, string | number> {
  const q: Record<string, string | number> = { per_group: SUGGESTED_PER_GROUP };
  if (adminCode !== null && adminCode.trim() !== "") q.region_admin_code = adminCode.trim().padEnd(10, "0");
  return q;
}

/** ok · empty = 정상 0건(NO_RESULT) · unavailable = 미제공(DATA_NOT_AVAILABLE) */
export type SuggestedOutcome = "ok" | "empty" | "unavailable";

/** 글이 있는 질문인가 — 글이 빈 항목은 누를 것이 없으니 뺀다 */
const hasText = (it: SuggestedQuestion | null | undefined): it is SuggestedQuestion => !!it && typeof it.text === "string" && it.text.trim() !== "";

/**
 * 받은 봉투를 화면 상태로 가른다 — 정상 0건과 미제공을 따로 알린다.
 * 상태가 미제공이거나 빈 칸 사유가 미제공이면 미제공, 질문이 하나도 없으면 0건
 */
export function suggestedOutcome(env: SuggestedEnvelope | null | undefined): SuggestedOutcome {
  const unavailable = env?.status === "DATA_NOT_AVAILABLE" || (env?.data_gaps ?? []).some((g) => g?.reason === "DATA_NOT_AVAILABLE");
  const raw = env?.result?.items;
  if ((Array.isArray(raw) ? raw : []).some(hasText)) return "ok";
  return unavailable ? "unavailable" : "empty";
}

export interface SuggestedGroup {
  label: string;
  items: SuggestedQuestion[];
}

/**
 * 분류(group_label)로 묶는다. 분류 차례와 분류 안 차례는 T3Q 가 준 차례 그대로다. 글이 빈 항목은 뺀다.
 * 분류 이름이 비면 「기타」로 묶는다 — 묶음 제목 자리일 뿐 값이 아니라서 예외로 둔다(개발서버 사용자 결정 2026-11-24).
 * 개발서버는 이름이 비면 분류 코드(group, 영문)를 먼저 쓰지만 우리 화면은 영어를 내지 않아 바로 「기타」로 묶는다
 */
export function groupSuggested(items: readonly (SuggestedQuestion | null | undefined)[]): SuggestedGroup[] {
  const groups: SuggestedGroup[] = [];
  for (const it of items) {
    if (!hasText(it)) continue;
    const label = (typeof it.group_label === "string" ? it.group_label.trim() : "") || "기타";
    let g = groups.find((x) => x.label === label);
    if (!g) {
      g = { label, items: [] };
      groups.push(g);
    }
    g.items.push(it);
  }
  return groups;
}
