/**
 * 유사사례 답이 T3Q 에 물을 조건 — 답 카드와 우측 「한눈 요약」 탭이 같은 값을 쓴다(FUN-UFR-401001 · 404001).
 * 개발서버 features/search/lib/caseContext.ts(ef4ab4c) 이식. 우리 사건 상세 탭은 비교 대상을 ctx 하나로 받으므로
 * T3Q-11 요청 본문(lib/dataGroups similarityBasis)을 ctx 로 접고(eventCtx) 다시 펴는(basisOf) 짝을 함께 둔다.
 */
import { judgeSimilar, similarityBasis, type SimilarityBasis } from "./dataGroups";
import { wantsSimilarSummary, withDisasterType } from "./similarCases";

type Ctx = Record<string, unknown>;

/** 한 답에서 보는 것 — 받은 result, 보낸 요청(query_context), 질문 글 */
export interface CaseSource {
  result: { answer?: unknown; context_used?: unknown } | null | undefined;
  request: unknown;
  question: string;
}

/**
 * 유사사례 질문이면 그 답을 보낸 조건(+ 질문에서 읽은 재난유형), 아니면 null.
 * T3Q(v0.4.8~)가 유사사례 순위를 매긴 답인지 context_used 로 알려 주면 그대로 따르고, 없는 옛 답만 질문 낱말로 짐작한다(개발서버 3e03b0f)
 */
export function caseContext({ result, request, question }: CaseSource): Ctx | null {
  const answer = typeof result?.answer === "string" ? result.answer : "";
  if (!answer) return null;
  const qc = (request as { query_context?: Ctx | null } | null | undefined)?.query_context;
  if (!qc || typeof qc !== "object") return null;
  const judged = judgeSimilar(result?.context_used);
  if (judged) {
    if (!judged.similar) return null;
    const hasType = Array.isArray(qc.disaster_types) && qc.disaster_types.length > 0;
    return judged.disasterTypes.length > 0 && !hasType ? { ...qc, disaster_types: judged.disasterTypes } : qc;
  }
  return wantsSimilarSummary(question, answer) ? withDisasterType(qc, question) : null;
}

/** 이 답에서 사건 상세를 열 때 넘기는 ctx — 기준 사건이 있으면 { reference_event_id }, 아니면 질의 조건 */
export function eventCtx(source: CaseSource): Ctx | null {
  const basis = similarityBasis(source.result?.context_used, caseContext(source));
  if (!basis) return null;
  return "reference_event_id" in basis ? basis : basis.query_context;
}

/** 사건 상세 탭의 ctx → T3Q-11 요청 본문. 비교할 것이 없으면 null */
export function basisOf(ctx: Ctx | null | undefined): SimilarityBasis | null {
  if (!ctx) return null;
  return typeof ctx.reference_event_id === "string" ? { reference_event_id: ctx.reference_event_id } : { query_context: ctx };
}
