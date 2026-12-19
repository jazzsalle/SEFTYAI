/**
 * 대화창 답 아래 「대응절차」 목록 재료 — 화면 시안 「행동매뉴얼_대응절차_답변표시_확인요청_1211」 ·
 * T3Q 명세 v1.1 T3Q-28(result.manual · action_items[]). 개발서버 search/lib/actionItems.ts 이식.
 *
 * 값은 T3Q 가 준 그대로 옮긴다. 정하는 것은 ① 같은 단계 이름의 표기 차이 맞추기 ② 줄 구분 키 ③ 단계 소제목 자리
 * ④ 처음 5건 · 5건씩 더보기 뿐이다.
 */
import type { DocRow } from "./docRefs";

/** 처음 보이는 건수와 「더보기」 한 번에 늘리는 건수(시안). */
export const ACTION_PAGE_SIZE = 5;

/** 근거 쪽 — T3Q 는 객체로 주지만 옛 답은 글(「p.41」)일 수 있다. */
export interface ActionEvidenceRef {
  document_id?: string | null;
  title?: string | null;
  page?: string | number | null;
  pdf_page?: number | null;
  url?: string | null;
}

/** result.action_items[] 한 건 — 쓰는 칸만. */
export interface ActionItem {
  action_item_id?: string | null;
  order?: number | null;
  title?: string | null;
  summary?: string | null;
  detail?: string | null;
  department?: string | null;
  support_departments?: string[] | null;
  partner_agencies?: string[] | null;
  applied_stage?: string | null;
  evidence_ref?: ActionEvidenceRef | string | null;
  page?: string | number | null;
  pdf_page?: number | null;
}

/** result.manual — 쓰는 칸만. */
export interface ActionManual {
  document_id?: string | null;
  title?: string | null;
  applied_stage?: { label?: string | null; basis?: string | null; source?: string | null } | null;
}

export interface ActionData {
  manual?: ActionManual | null;
  action_items?: ActionItem[] | null;
  action_item_total?: number | null;
}

/** 화면 한 줄. */
export interface ActionRow {
  key: string;
  /** 실행 순서(없으면 목록 차례). */
  order: number;
  /** 절차 이름. */
  name: string;
  /** 「코드 1-1」 — 매뉴얼 원문 코드번호. */
  code: string | null;
  department: string | null;
  support: string[];
  partner: string[];
  stage: string | null;
  /** 「p.41」 에서 쓰는 쪽 글자(매뉴얼에 인쇄된 쪽, 없으면 null → 숨김). */
  page: string | null;
  /** 같은 곳의 PDF 쪽 — doc_refs[].page 는 PDF 쪽이라 근거를 찾을 때는 이것으로 견준다. */
  pdfPage: string | null;
  evidence: ActionEvidenceRef | null;
}

/**
 * 「수습・복구」(가운뎃점)·「수습 복구」 → 「수습복구」 — T3Q 가 한 건을 다르게 적어 보내는 표기차(PDF 5.).
 * 가운뎃점을 <b>모두</b> 지우지 않는다 — 영천 「지대본 비상 2·3단계」의 점이 사라져 「23단계」로 보였다.
 */
export function normalizeStage(s: string | null | undefined): string | null {
  const t = (s ?? "").trim();
  if (!t) return null;
  return t.replace(/^수습\s*[・·ㆍ]?\s*복구$/, "수습복구");
}

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(text).filter((x): x is string => x !== null) : []);

const pageText = (v: unknown): string | null => {
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  const t = text(v);
  if (!t) return null;
  const m = /(\d+)/.exec(t);
  return m ? m[1] : null;
}

/** 「코드 1-1」 로 쓸 코드 — 원문 코드번호(「1-1」 · 「①-2-1」)에서 앞의 「코드」·공백을 뗀 것. */
const codeOf = (id: string | null): string | null => (id ? id.replace(/^코드\s*/, "") : null);

/** result 의 대응절차 줄들. 배열이 아니거나 비었으면 빈 배열(매뉴얼 없는 지역 — 목록을 그리지 않는다). 순서는 T3Q order → 받은 차례. */
export function actionRows(data: ActionData | null | undefined): ActionRow[] {
  const items = Array.isArray(data?.action_items) ? data.action_items : [];
  const rows: ActionRow[] = [];
  const seen = new Set<string>();
  items.forEach((it, i) => {
    if (!it || typeof it !== "object") return;
    const name = text(it.summary) ?? text(it.title);
    if (!name) return;
    const ev = it.evidence_ref && typeof it.evidence_ref === "object" ? it.evidence_ref : null;
    const evText = typeof it.evidence_ref === "string" ? it.evidence_ref : null;
    const page = pageText(ev?.page) ?? pageText(it.page) ?? pageText(evText);
    const pdf = ev?.pdf_page ?? it.pdf_page ?? null;
    const id = text(it.action_item_id);
    const stage = normalizeStage(it.applied_stage);
    // 같은 코드가 두 단계에 겹쳐 온다(18-1) — 코드번호 + 쪽 + 단계로 가른다. 똑같은 줄이 두 번 오면 한 줄로.
    const key = `${id ?? `#${i}`}|${pdf ?? page ?? ""}|${stage ?? ""}|${name}`;
    if (seen.has(key)) return;
    seen.add(key);
    rows.push({
      key,
      order: typeof it.order === "number" && Number.isFinite(it.order) ? it.order : i + 1,
      name,
      code: codeOf(id),
      department: text(it.department),
      support: list(it.support_departments),
      partner: list(it.partner_agencies),
      stage,
      page,
      pdfPage: pageText(pdf),
      evidence: ev,
    });
  });
  return rows;
}

/** 한 줄의 둘째 줄 글 — 「코드 1-1 · 주관 부서 · 지원 … · 협력 …」. 빈 조각은 뺀다. */
export function actionMeta(r: ActionRow): string {
  const parts: string[] = [];
  if (r.code) parts.push(`코드 ${r.code}`);
  if (r.department) parts.push(r.department);
  if (r.support.length) parts.push(`지원 ${r.support.join("·")}`);
  if (r.partner.length) parts.push(`협력 ${r.partner.join("·")}`);
  return parts.join(" · ");
}

/**
 * 매뉴얼의 단계 이름 → 몇 단계(공백·가운뎃점 모양을 가린 이름으로 찾는다).
 * 부산·인제는 징후 감지 · 초기 대응 · 비상 대응 · 수습복구, 영천은 영천 매뉴얼 단계 순서로 고정한다
 * (평시 및 초기대응 1 → 지대본 비상 1단계 2 → 지대본 비상 2·3단계 3 → 수습복구 4). 대응절차 탭의 번호와 같다.
 * 여기에 없는 이름은 번호를 붙이지 않거나(지금 단계 줄) 나온 순서로 붙인다(소제목).
 */
const STAGE_NUMBER: Record<string, number> = {
  "징후감지": 1,
  "초기대응": 2,
  "비상대응": 3,
  "수습복구": 4,
  "평시및초기대응": 1,
  "지대본비상1단계": 2,
  "지대본비상2·3단계": 3,
}
const stageKey = (s: string): string => s.replace(/\s+/g, "").replace(/[・ㆍ]/g, "·");

/** 「3단계(비상 대응)」 — 번호를 모르는 이름이면 이름만. */
export function stageTitle(stage: string): string {
  const n = STAGE_NUMBER[stageKey(stage)];
  return n ? `${n}단계(${stage})` : stage;
}

/** 「지금 단계 3단계(비상 대응) · 호우경보 기준」 — 단계가 정해진 답에만. 아니면 null. */
export function currentStageLine(manual: ActionManual | null | undefined): string | null {
  const label = normalizeStage(manual?.applied_stage?.label);
  if (!label) return null;
  const basis = text(manual?.applied_stage?.basis);
  return `지금 단계 ${stageTitle(label)}${basis ? ` · ${basis} 기준` : ""}`;
}

/** 줄 앞에 소제목을 붙일지 — 단계가 안 정해져 전 단계가 오고, 앞 줄과 단계가 다를 때. 소제목 글은 「1단계 징후 감지」. */
export function stageHeading(rows: readonly ActionRow[], index: number, fixedStage: boolean): string | null {
  if (fixedStage) return null;
  const stage = rows[index]?.stage;
  if (!stage) return null;
  if (index > 0 && rows[index - 1].stage === stage) return null;
  // 번호: 이름을 아는 단계는 그 번호, 모르면 등장 순서.
  const known = STAGE_NUMBER[stageKey(stage)];
  const seen: string[] = [];
  for (let i = 0; i <= index; i++) {
    const s = rows[i].stage;
    if (s && !seen.includes(s)) seen.push(s);
  }
  const n = known ?? seen.indexOf(stage) + 1;
  return `${n}단계 ${stage}`;
}

/** 「N건 더보기」 의 N(남은 건수), 더 없으면 0. */
export const remaining = (total: number, shown: number): number => Math.max(0, total - shown);

/** 쪽 본문 경로의 근거 번호 — 우리 서버(/api/agent/jobs/{id}/doc-refs/{doc})가 이 번호로 대신 받는다 */
const PAGE_PATH = /^\/v1\/agent\/query\/[^/\s]+\/doc-refs\/(d[0-9]{1,4})$/;
export const actionDocOf = (url: unknown): string | null => (typeof url === "string" ? (PAGE_PATH.exec(url)?.[1] ?? null) : null);

/**
 * 「p.41」 을 눌렀을 때 열 근거 — ① 이 답의 doc_refs 에 같은 문서·같은 PDF 쪽이 있으면 그 근거(인쇄 쪽 번호와는 견주지 않는다 —
 * 다른 쪽이 열린다) ② 근거 쪽에 쪽 본문 주소(url)가 있으면 그것으로 만든 한 건짜리 묶음 ③ 둘 다 없으면 null(쪽은 글자로만)
 */
export function openTarget(row: ActionRow, docs: readonly DocRow[]): { row: DocRow; rows: DocRow[] } | null {
  const ev = row.evidence;
  if (ev?.document_id && row.pdfPage) {
    const hit = docs.find((r) => r.documentId === ev.document_id && pageText(r.page) === row.pdfPage && r.doc);
    if (hit) return { row: hit, rows: [...docs] };
  }
  const doc = actionDocOf(ev?.url);
  if (!doc) return null;
  const one: DocRow = { key: `m-${row.key}`, title: text(ev?.title) ?? "행동매뉴얼", page: row.pdfPage, url: null, source: null, highlight: [], doc, documentId: ev?.document_id ?? null, figures: [] };
  return { row: one, rows: [one] };
}
