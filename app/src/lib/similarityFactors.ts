/**
 * 사건 상세 「유사도 근거」 요인 비교 표의 줄(T3Q-11 factors) — 개발서버 features/panel/lib/similarityFactors.ts(c60a28d · 8e42306 · 2352fb4) 이식.
 *
 * 요인 값이 여러 칸으로 오면(강우 {"1h": 92.2, "3h": 175.8, "6h": …}) 칸마다 한 줄로 나눈다(사용자 지시 2026-11-24).
 * 일치도·기여도는 요인 하나의 값이라 첫 줄에만 두고 아래 줄과 합친다(rowSpan).
 * 값은 받은 그대로다 — 큰 숫자에 쉼표를 찍고, 「원」만 천원 단위로 줄여 적는다(사용자 지시 2026-12-15). 칸 이름만 「1h」→「1시간」으로 읽기 쉽게 적는다.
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
  /** 일치도 % — T3Q v1.1. 있으면 match 대신 이것을 적는다. */
  match_pct?: number | null;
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

/** 숫자 글자 — 정수 부분에 천 단위 쉼표, 소수부는 받은 그대로(lib/format 과 같은 규칙). */
export const grouped = (n: number): string => {
  const s = String(n);
  if (!/^-?\d+(\.\d+)?$/.test(s)) return s;
  const [int, frac] = s.split(".");
  return int.replace(/\B(?=(\d{3})+$)/g, ",") + (frac === undefined ? "" : `.${frac}`);
};

/** 연도처럼 쉼표를 찍지 않는 숫자의 요인인가. */
const isPlainFactor = (name: string): boolean => /연도|년도|year/i.test(name);

/** 받은 값 글자 — 빈 값은 「—」(EventDetail 의 txt 와 같은 규칙). 숫자는 천 단위 쉼표(plain 이면 그대로). */
export const factorText = (v: unknown, plain = false): string => {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "number") return plain ? String(v) : grouped(v);
  // 지역·특보처럼 여러 값(배열)은 띄어 적는다 — 붙여 적으면 좁은 칸에서 줄을 바꾸지 못해 옆 칸과 겹친다.
  return Array.isArray(v) ? v.join(", ") || "—" : String(v);
};

/**
 * 단위가 「원」인 값 — 자릿수가 너무 커 읽기 어려워 <b>천원 단위</b>로 보인다(사용자 지시 2026-12-15).
 * 1,000 원 미만은 버리고(올림·반올림 없음) 천 단위 쉼표를 찍는다. 숫자가 아니면 받은 그대로.
 */
export const wonThousandText = (v: unknown): string =>
  typeof v === "number" && Number.isFinite(v) ? grouped(Math.trunc(v / 1000)) : factorText(v);

/** 일치도 — T3Q 가 % 로 준 match_pct 를 그대로 쓴다(v1.1). 그 칸이 없으면 받은 match 그대로. */
const matchText = (f: SimilarityFactor): string => (typeof f.match_pct === "number" ? `${f.match_pct}%` : factorText(f.match));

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
  const won = f.unit === "원";
  const plain = isPlainFactor(f.factor);
  const unit = f.unit ? ` (${won ? "천원" : f.unit})` : "";
  const text = (v: unknown): string => (won ? wonThousandText(v) : factorText(v, plain));
  const cur = asRecord(f.current_value);
  const past = asRecord(f.past_value);
  const keys = slotOrder(cur, past);
  if (keys.length === 0) {
    // 칸 묶음이 없거나 빈 묶음({})이다 — 빈 묶음은 「—」, 값 하나는 받은 그대로.
    const one = (rec: Record<string, unknown> | null, v: unknown): FactorCell => ({ text: rec ? "—" : text(v), span: 1 });
    return [
      {
        name: `${name}${unit}`,
        current: one(cur, f.current_value),
        past: one(past, f.past_value),
        match: { text: matchText(f), span: 1 },
        contribution: { text: factorText(f.contribution), span: 1 },
      },
    ];
  }
  const n = keys.length;
  // 칸 묶음이 아닌 쪽은 값 하나다 — 칸마다 나눌 수 없으니 첫 줄에 합친 칸으로 받은 그대로 둔다.
  const side = (rec: Record<string, unknown> | null, raw: unknown, k: string, i: number): FactorCell | null =>
    rec ? { text: text(rec[k]), span: 1 } : i === 0 ? { text: text(raw), span: n } : null;
  return keys.map((k, i) => ({
    name: `${name} ${slotName(k)}${unit}`,
    current: side(cur, f.current_value, k, i),
    past: side(past, f.past_value, k, i),
    match: i === 0 ? { text: matchText(f), span: n } : null,
    contribution: i === 0 ? { text: factorText(f.contribution), span: n } : null,
  }));
}
