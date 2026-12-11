/**
 * 사건 상세 「유사도 근거」 요인 비교 표의 줄(T3Q-11 factors) — 개발서버 features/panel/lib/similarityFactors.ts(c60a28d) 이식.
 *
 * 요인 값이 여러 칸으로 오면(강우 {"1h": 92.2, "3h": 175.8, "6h": …}) 칸마다 한 줄로 나눈다(사용자 지시 2026-11-24).
 * 일치도·기여도는 요인 하나의 값이라 첫 줄에만 두고 아래 줄과 합친다(rowSpan).
 * 값은 받은 그대로다 — 더하거나 바꾸지 않는다. 칸 이름만 「1h」→「1시간」으로 읽기 쉽게 적는다.
 * 한쪽만 칸 묶음이고 다른 쪽이 값 하나면, 그 값은 버리지 않고 합친 칸에 받은 그대로 둔다.
 * 칸 이름은 모두 시간 칸이면 시간 순, 칸이 하나뿐인 묶음도 요인 이름에 그 칸 이름(「1시간」)을 붙인다.
 */
export interface SimilarityFactor {
  factor_group: string;
  factor: string;
  unit?: string | null;
  current_value?: unknown;
  past_value?: unknown;
  match?: number | null;
  contribution?: number | null;
}

/** 표의 칸 — 아래 줄과 합칠 때 span 이 2 이상. 합쳐져 그 줄에 칸이 없으면 FactorRow 쪽이 null. */
export interface FactorCell {
  text: string;
  span: number;
}

export interface FactorRow {
  /** 「요인군 · 요인 1시간 (mm)」 */
  name: string;
  current: FactorCell | null;
  past: FactorCell | null;
  match: FactorCell | null;
  contribution: FactorCell | null;
}

/** 받은 값 글자 — 빈 값은 「—」(EventDetail 의 txt 와 같은 규칙). */
export const factorText = (v: unknown): string => (v === null || v === undefined || v === "" ? "—" : String(v));

const asRecord = (v: unknown): Record<string, unknown> | null =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/** 칸 이름 — 「1h」·「24h」는 「1시간」·「24시간」, 그 밖은 받은 그대로. */
export const slotName = (k: string): string => k.replace(/^(\d+)h$/i, "$1시간");

const hours = (k: string): number | null => {
  const m = /^(\d+)h$/i.exec(k);
  return m ? Number(m[1]) : null;
};

/**
 * 두 쪽 칸 이름을 합친 차례. 모두 시간 칸(1h·3h…)이면 시간 순, 아니면 현재 쪽 차례 뒤에 과거 쪽에만 있는 칸.
 * 현재 {1h,24h} · 과거 {1h,3h,24h} 가 1·24·3 시간으로 어긋나지 않게 한다.
 */
export function slotOrder(cur: Record<string, unknown> | null, past: Record<string, unknown> | null): string[] {
  const keys = [...new Set([...Object.keys(cur ?? {}), ...Object.keys(past ?? {})])];
  if (keys.length > 0 && keys.every((k) => hours(k) !== null)) return [...keys].sort((a, b) => (hours(a) ?? 0) - (hours(b) ?? 0));
  return keys;
}

export function factorRows(f: SimilarityFactor): FactorRow[] {
  const name = `${f.factor_group} · ${f.factor}`;
  const unit = f.unit ? ` (${f.unit})` : "";
  const cur = asRecord(f.current_value);
  const past = asRecord(f.past_value);
  const keys = slotOrder(cur, past);
  if (keys.length === 0) {
    // 칸 묶음이 없거나 빈 묶음({})이다 — 빈 묶음은 「—」, 값 하나는 받은 그대로.
    const one = (rec: Record<string, unknown> | null, v: unknown): FactorCell => ({ text: rec ? "—" : factorText(v), span: 1 });
    return [
      {
        name: `${name}${unit}`,
        current: one(cur, f.current_value),
        past: one(past, f.past_value),
        match: { text: factorText(f.match), span: 1 },
        contribution: { text: factorText(f.contribution), span: 1 },
      },
    ];
  }
  const n = keys.length;
  // 칸 묶음이 아닌 쪽은 값 하나다 — 칸마다 나눌 수 없으니 첫 줄에 합친 칸으로 받은 그대로 둔다.
  const side = (rec: Record<string, unknown> | null, raw: unknown, k: string, i: number): FactorCell | null =>
    rec ? { text: factorText(rec[k]), span: 1 } : i === 0 ? { text: factorText(raw), span: n } : null;
  return keys.map((k, i) => ({
    name: `${name} ${slotName(k)}${unit}`,
    current: side(cur, f.current_value, k, i),
    past: side(past, f.past_value, k, i),
    match: i === 0 ? { text: factorText(f.match), span: n } : null,
    contribution: i === 0 ? { text: factorText(f.contribution), span: n } : null,
  }));
}
