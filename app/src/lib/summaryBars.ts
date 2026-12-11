/**
 * T3Q summary 에 없는 막대·점검표 값을 채워 구분별 블록으로 세운다 — 개발서버 features/search/summary/bars.ts(69175bf,
 * FUN-UFR-303010 예외 · 303008 · 303009) 이식.
 *
 * 개수·목록은 summary 그대로 두고, 템플릿이 막대·점검표를 쓰는 분류만 상세(T3Q-15 · T3Q-30)로 값을 받는다.
 * T3Q 가 이 칸을 summary 에 주면 여기의 조회만 걷어낸다.
 */
import { catalog, MAX_ROWS, type AnswerSummary, type BlockKind, type FloodTraceItem, type SummaryGroup, type SummaryRow } from "./summary";

/** 블록에 그릴 값이 하나라도 있는지 보는 칸. 하나도 없으면 목록에 그대로 둔다 */
const BAR_KEYS: Partial<Record<BlockKind, string[]>> = {
  trace: ["date", "area", "depth"],
  gantt: ["from", "to"],
  check: ["u_shaped", "near_river_500m", "casualty_risk_area", "barrier_form", "control_depth_cm"],
  gauge: ["river", "station", "l07", "l09"],
  score: ["score"],
  collapse: ["score", "households", "residents"],
  reservoir: ["people"],
};

export interface BarLoaders {
  /** T3Q-15 — 받은 줄의 f·grade 를 블록 값으로 채운다 */
  detail: (group: Pick<SummaryGroup, "block" | "rows">) => Promise<void>;
  /** T3Q-30 — 침수흔적의 호우 일자·재해명·원인 */
  traces: (ids: string[]) => Promise<FloodTraceItem[]>;
  /** 블록별 표 칸(BLOCK_COLUMNS) */
  columns: Record<BlockKind, { key: string; label: string }[]>;
}

const raw = (row: SummaryRow, label: string) => row.raw?.[label] ?? null;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** summary 가 이미 준 값은 summary 를 쓴다 */
function fromSummary(row: SummaryRow, block: BlockKind) {
  if (block === "gantt") {
    const m = /(\d{4})\s*~\s*(\d{4})/.exec(String(raw(row, "정비 사업기간") ?? ""));
    if (m) {
      row.f.from = Number(m[1]);
      row.f.to = Number(m[2]);
    }
  }
  if (block === "check" && raw(row, "차단시설") !== null) row.f.barrier_form = String(raw(row, "차단시설"));
  if (block === "trace") {
    row.f.area = num(raw(row, "침수 면적"));
    row.f.depth = num(raw(row, "침수심"));
  }
}

async function fill(block: BlockKind, rows: SummaryRow[], loaders: BarLoaders): Promise<void> {
  if (block === "trace") {
    const items = await loaders.traces(rows.map((r) => r.id)).catch(() => [] as FloodTraceItem[]);
    const byId = new Map(items.map((t) => [t.flood_trace_id, t]));
    for (const row of rows) {
      const t = byId.get(row.id);
      fromSummary(row, block);
      row.f.date = t?.started_on ?? null;
      row.f.event = t?.flood_event?.name ?? null;
      row.f.cause = t?.cause ?? null;
      row.f.area = row.f.area ?? num(t?.area_m2);
      // summary 에 침수심이 없을 때만 T3Q-30 flood_depth_m(m 확정)으로 — 면적과 같은 규칙(우리 덧붙임)
      row.f.depth = row.f.depth ?? num(t?.flood_depth_m);
    }
    return;
  }
  await loaders.detail({ block, rows }).catch(() => undefined);
  for (const row of rows) fromSummary(row, block);
}

async function barGroup(group: SummaryGroup, loaders: BarLoaders): Promise<SummaryGroup> {
  // 분류(카테고리)마다 블록 하나. 침수흔적 군은 분류가 비어 와도 흔적 블록이다
  const byCategory = new Map<string, SummaryRow[]>();
  for (const row of group.rows) {
    const category = group.key === "FLOOD_TRACE" ? "침수흔적" : row.category;
    if (!category) continue;
    byCategory.set(category, [...(byCategory.get(category) ?? []), row]);
  }

  const parts: SummaryGroup[] = [];
  await Promise.all(
    [...byCategory].map(async ([category, all], order) => {
      const kind = group.key === "FLOOD_TRACE" ? { block: "trace" as const, tone: "blue" as const, short: category } : catalog(category);
      const keys = BAR_KEYS[kind.block];
      if (!keys) return;
      // 원래 줄은 건드리지 않는다 — 카드 목록과 지도가 같은 줄을 본다
      const rows = all.slice(0, MAX_ROWS).map((r) => ({ ...r, f: { ...r.f } }));
      await fill(kind.block, rows, loaders);
      if (!rows.some((r) => keys.some((k) => r.f[k] !== null && r.f[k] !== undefined))) return;
      const count = group.key === "FLOOD_TRACE" ? group.count : (group.byCategory?.find(([n]) => n === category)?.[1] ?? all.length);
      parts.push({ key: `${group.key}:${category}`, name: category, ...kind, count, rows, order });
    }),
  );
  if (parts.length === 0) return group;
  parts.sort((a, b) => a.order - b.order);

  // 표로 보기 — 블록에 쓴 값 칸을 summary 칸 뒤에 잇는다(이름이 같은 칸은 한 번만)
  const filled = new Map(parts.flatMap((p) => p.rows.map((r) => [r.id, r] as const)));
  const cols = [...(group.cols ?? [])];
  for (const part of parts) {
    for (const col of loaders.columns[part.block]) {
      if (!cols.some((c) => c.key === col.key || c.label === col.label)) cols.push(col);
    }
  }
  return { ...group, parts, cols, rows: group.rows.map((r) => filled.get(r.id) ?? r) };
}

export async function withBars(summary: AnswerSummary, loaders: BarLoaders): Promise<AnswerSummary> {
  return { ...summary, groups: await Promise.all(summary.groups.map((g) => barGroup(g, loaders))) };
}
