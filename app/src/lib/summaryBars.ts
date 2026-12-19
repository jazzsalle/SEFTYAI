/**
 * T3Q summary 에 없는 막대·점검표 값을 채워 구분별 블록으로 세운다 — 개발서버 features/search/summary/bars.ts(69175bf,
 * FUN-UFR-303010 예외 · 303008 · 303009) 이식.
 *
 * 개수·목록은 summary 그대로 두고, 템플릿이 막대·점검표를 쓰는 분류만 상세(T3Q-15 · T3Q-30)로 값을 받는다.
 * summary 칸에 열쇠(T3Q v1.1 SUM-0.2)가 오면 막대·점검표도 그 값으로 그리고, 열쇠가 없는 옛 답만 상세로 받는다.
 */
import { catalog, MAX_ROWS, type AnswerSummary, type BlockKind, type FloodTraceItem, type SummaryGroup, type SummaryRow } from "./summary";

/** 블록 표 칸 → 같은 값을 담은 summary 칸의 열쇠(T3Q v1.1). 이름이 서로 달라 열쇠로 견준다. */
const SUMMARY_KEY_OF: Partial<Record<BlockKind, Record<string, string>>> = {
  gantt: { from: "project_start_year", to: "project_end_year", released: "released_on", type: "hazard_type" },
  check: {
    u_shaped: "u_shaped",
    near_river_500m: "near_river_500m",
    casualty_risk_area: "casualty_risk_area",
    barrier_form: "barrier_form",
    control_depth_cm: "control_depth_cm",
  },
  gauge: { river: "river_name", station: "warning_station", l07: "response_level_07", l09: "response_level_09" },
  score: { score: "score", inspected: "latest_inspection_date", result: "latest_inspection_result" },
  collapse: { score: "score", households: "households", residents: "residents" },
  reservoir: { safety: "safety_grade", people: "downstream_people", distance: "house_distance_m", storage: "storage_kt", released: "released_on" },
  names: { type: "type" },
}

/** 침수흔적 블록 칸 → summary 열쇠(T3Q v1.1 명세 부록 A-2). */
const TRACE_KEYS = { date: "started_on", event: "flood_event_name", cause: "cause", area: "area_m2", depth: "flood_depth_m" };

/** 수로 쓰는 블록 칸 — 막대·눈금 길이가 된다. */
const NUMBER_CELLS = new Set(["from", "to", "area", "depth", "l07", "l09", "score", "households", "residents", "people", "distance", "storage", "control_depth_cm"]);

/**
 * 막대 한 블록에 쓸 줄. 점수 막대(급경사지)는 값이 summary 로 다 와 있으면 상세를 더 물을 일이 없으므로 <b>전부</b> 쓰고
 * (화면은 처음 MAX_ROWS 곳 + 「외 N곳 더 보기」 — FC-010), 그 밖에는 상세를 묻는 비용 때문에 앞 MAX_ROWS 곳만 쓴다.
 */
export function barSource(block: BlockKind, rows: SummaryRow[]): SummaryRow[] {
  return block === "score" && coveredBySummary(block, rows) ? rows : rows.slice(0, MAX_ROWS);
}

/**
 * 막대에 못 그리는 곳 안내(감리 FC-010). 까닭이 둘이라 나눠 센다 — 섞어 세면 사실과 다른 안내가 나간다.
 *  · 요약에 담기지 않은 곳: T3Q 가 분류별 개수(total)는 25 로 주고 요약 항목(inSummary)은 12건만 담았다.
 *  · 요약에는 담겼지만 점수가 없는 곳: 막대 길이를 정할 값이 없다(scored 가 inSummary 보다 적다).
 * 빠진 곳이 없으면 빈 배열.
 */
export function missingNotes(total: number, inSummary: number, scored: number, unit: string, named = 0): string[] {
  const notes: string[] = [];
  if (named > 0) notes.push(`(${named}${unit}은 요약에 점수가 담기지 않아 이름만 표시합니다)`);
  const absent = total - inSummary - named;
  if (Number.isFinite(absent) && absent > 0) {
    notes.push(`(${absent}${unit}은 요약에 담기지 않아 표시할 수 없습니다. 전체 ${total}${unit}은 지도에서 확인하세요)`);
  }
  const unscored = inSummary - scored;
  if (Number.isFinite(unscored) && unscored > 0) {
    notes.push(`(${unscored}${unit}은 점수가 없어 막대로 그리지 않았습니다)`);
  }
  return notes;
}

/**
 * 모듈 「외 N곳 더 보기」의 수 — 접혀 있는 줄 수(rest)와, T3Q 대상 수보다 요약에 덜 담겨 와 펼쳐도 그릴 수 없는 수(notSent).
 * <c>size</c> 는 블록이 실제로 세우는 줄 수(값 있는 줄만 등), 없으면 받은 줄 수. 빈 항목(hidden)은 받은 것으로 친다.
 */
export function foldCounts(g: { rows: unknown[]; count: number; hidden?: number }, size?: number, noMore = false): { rest: number; notSent: number } {
  if (noMore) return { rest: 0, notSent: 0 };
  return {
    rest: Math.max((size ?? g.rows.length) - MAX_ROWS, 0),
    notSent: Math.max(g.count - g.rows.length - (g.hidden ?? 0), 0),
  }
}

/** 간트로 그릴 수 있는 줄(사업 시작·끝 해가 숫자) · 대응수위 값이 있는 줄 · 하류 거주인구가 있는 줄(큰 순). */
export const isDated = (r: SummaryRow) => typeof r.f.from === "number" && typeof r.f.to === "number";
export const hasLevel = (r: SummaryRow) => r.f.l07 !== null || r.f.l09 !== null;
export const byPeople = (rows: SummaryRow[]) =>
  rows.filter((r) => typeof r.f.people === "number").sort((a, b) => (b.f.people as number) - (a.f.people as number));
/** 펼치기로 나눌 줄 수 — 블록이 실제로 줄을 세우는 대상만 센다(없으면 이름 목록으로 받은 줄 전부). */
export const pageable = (picked: SummaryRow[], rows: SummaryRow[]) => (picked.length > 0 ? picked.length : rows.length);

/** 처음 MAX_ROWS 줄만(all 이면 전부)과 접혀 있는 줄 수. */
export function pageRows<T>(rows: T[], all: boolean): { shown: T[]; rest: number } {
  return { shown: all ? rows : rows.slice(0, MAX_ROWS), rest: Math.max(rows.length - MAX_ROWS, 0) };
}

const keysOf = (block: BlockKind): Record<string, string> | undefined => (block === "trace" ? TRACE_KEYS : SUMMARY_KEY_OF[block]);

/**
 * 줄마다 이 블록의 열쇠가 <b>모두</b> 왔는가. T3Q v1.1 summary 는 분류의 칸을 값이 없어도(null) 다 싣고 상세와 같은
 * 조회에서 만들므로(명세 6.15절), 다 왔으면 상세를 물어도 더 얻을 값이 없다. 일부만 왔으면 상세로 채운다.
 */
function coveredBySummary(block: BlockKind, rows: SummaryRow[]): boolean {
  const keys = Object.values(keysOf(block) ?? {}).filter((k) => k !== "type" && k !== "hazard_type");
  return keys.length > 0 && rows.length > 0 && rows.every((r) => keys.every((k) => r.byKey !== undefined && k in r.byKey));
}

function fillByKey(block: BlockKind, row: SummaryRow) {
  for (const [cell, key] of Object.entries(keysOf(block) ?? {})) {
    const value = row.byKey?.[key];
    if (value === undefined) continue;
    if (value === null || value === "") row.f[cell] = null;
    else if (NUMBER_CELLS.has(cell)) row.f[cell] = Number.isFinite(Number(value)) ? Number(value) : null;
    else row.f[cell] = typeof value === "boolean" ? (value ? "예" : "아니오") : String(value);
  }
}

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
  if (coveredBySummary(block, rows)) {
    for (const row of rows) {
      fromSummary(row, block);
      fillByKey(block, row);
    }
    return;
  }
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
      const rows = barSource(kind.block, all).map((r) => ({ ...r, f: { ...r.f } }));
      await fill(kind.block, rows, loaders);
      if (!rows.some((r) => keys.some((k) => r.f[k] !== null && r.f[k] !== undefined))) return;
      const count = group.key === "FLOOD_TRACE" ? group.count : (group.byCategory?.find(([n]) => n === category)?.[1] ?? all.length);
      // 등급별 개수는 T3Q 가 군 전체로 준다 — 이 분류가 그 군의 전부일 때만 블록의 것으로 쓴다.
      const byGrade = count === group.count ? group.byGrade : undefined;
      const unlisted = kind.block === "score" ? group.unlisted : undefined;
      parts.push({ key: `${group.key}:${category}`, name: category, ...kind, count, rows, order, byGrade, unlisted });
    }),
  );
  if (parts.length === 0) return group;
  parts.sort((a, b) => a.order - b.order);

  // 표로 보기 — 블록에 쓴 값 칸을 summary 칸 뒤에 잇는다(이름이 같은 칸은 한 번만)
  const filled = new Map(parts.flatMap((p) => p.rows.map((r) => [r.id, r] as const)));
  const cols = [...(group.cols ?? [])];
  for (const part of parts) {
    for (const col of loaders.columns[part.block]) {
      const summaryKey = SUMMARY_KEY_OF[part.block]?.[col.key];
      // summary 가 같은 값을 주면 칸을 더 세우지 않는다. summary 가 비워 둔 곳만 상세에서 받은 값으로 채운다.
      if (summaryKey && part.rows.some((r) => r.attrKeys?.[summaryKey])) {
        for (const row of part.rows) {
          const label = row.attrKeys?.[summaryKey];
          const value = row.f[col.key];
          if (label && value != null && value !== "" && (row.f[`attr:${label}`] ?? "—") === "—") {
            // 상세는 수를 글자로 주기도 한다 — 같은 열의 summary 값과 같은 꼴(단위 포함)로 적는다.
            const unit = row.attrUnits?.[label];
            const n = Number(value);
            row.f[`attr:${label}`] = !unit ? String(value) : Number.isFinite(n) ? `${n.toLocaleString("ko-KR", { maximumFractionDigits: 3 })}${unit}` : `${value} ${unit}`;
          }
        }
      } else if (!cols.some((c) => c.key === col.key || c.label === col.label)) cols.push(col);
    }
  }
  return { ...group, parts, cols, rows: group.rows.map((r) => filled.get(r.id) ?? r) };
}

/** 막대 한 줄 [이름, 값, 값 글]. */
export type BarRow = [string, number, string];

/**
 * 침수지도 군의 그림 두 칸(Figma [확정] 203001 「침수지도 그림 줄」 4510:3846, Missions PR #153 디자인 검수).
 * 왼쪽 「침수심 구간」 = 구역마다 T3Q 면적(area_m2) 막대(넓은 순 전부 — 화면은 처음 MAX_ROWS 곳 + 「외 N건 더 보기」),
 * 오른쪽 「침수심 등급」 = T3Q 등급별 건수(by_grade) 막대(받은 차례). 값은 받은 그대로이고 길이로만 견준다.
 * 빈도가 한 가지일 때만 제목 옆에 「{빈도}년 빈도」를 적는다.
 */
export function floodMapBars(group: SummaryGroup): { areas: BarRow[]; frequency: string | null; grades: BarRow[] } {
  const areaOf = (r: SummaryRow) => {
    const v = r.byKey?.area_m2;
    return typeof v === "number" && Number.isFinite(v) ? v : null;
  }
  const areas = group.rows
    .filter((r) => areaOf(r) !== null)
    .sort((a, b) => (areaOf(b) as number) - (areaOf(a) as number))
    .map((r): BarRow => [r.name, areaOf(r) as number, `${(areaOf(r) as number).toLocaleString("ko-KR")}㎡`]);
  const freqs = [...new Set(group.rows.map((r) => r.byKey?.flood_frequency_yr).filter((v) => v !== null && v !== undefined && v !== "").map(String))];
  const grades = (group.byGrade ?? []).map(([g, n]): BarRow => [g, n, `${n.toLocaleString("ko-KR")}건`]);
  return { areas, frequency: freqs.length === 1 ? freqs[0] : null, grades };
}

export async function withBars(summary: AnswerSummary, loaders: BarLoaders): Promise<AnswerSummary> {
  return { ...summary, groups: await Promise.all(summary.groups.map((g) => barGroup(g, loaders))) };
}
