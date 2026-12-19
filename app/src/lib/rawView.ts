import { NOT_PROVIDED } from "./riskObject";

/**
 * 개발서버 features/panel/lib/rawView.ts(ec68d8f) 이식.
 *
 * 「대상 원본 항목 전체 보기」에 넘길 값 — 내부 DB 값(영문 키·ID·코드·근거 번호·상태 코드)을 걸러낸다(FUN-UFR-205003).
 *
 * <p>값은 지어내지 않는다. 담당자가 읽을 수 없는 칸만 빼고, 남는 값은 받은 그대로다.</p>
 */
/** 숫자 표기 — 화면은 lib/format 의 fmtValue 를 넘긴다(연도·번호는 쉼표 없이). */
type Format = (key: string, n: number) => string;

/** 통째로 빼는 칸 — 이름 구실이 아니라 시스템끼리 쓰는 값. `_id`·`_code`·`_ref` 로 끝나는 칸은 아래 식으로 뺀다. */
const HIDDEN_KEYS = new Set([
  "id",
  "data_group", // RISK_AREA 같은 갈래 코드 — 「분류」가 따로 온다.
  "entity_type",
  "has_geometry",
  "geometry_precision",
  "quality_status",
  "contains_pii",
]);
const HIDDEN_SUFFIX = /(^|_)(ids?|codes?|refs?)$/;

export function readableRaw(v: unknown, format: Format): unknown {
  if (Array.isArray(v)) return v.map((x) => readableRaw(x, format)).filter((x) => !isEmptyObject(x));
  if (!v || typeof v !== "object") return v;

  const o = v as Record<string, unknown>;
  const keys = Object.keys(o);

  // {value, status} — 상태 코드(PROVIDED) 없이 값만. 상류가 «없다» 고 밝힌 때는 그 말을 적는다.
  if (keys.includes("status") && keys.every((k) => k === "status" || k === "value")) {
    return o.value ?? (o.status === "NOT_PROVIDED" ? NOT_PROVIDED : null);
  }

  // 속성 한 줄 {key, label, value} — 영문 key 는 감추되, 연도·번호가 «2,022» 가 되지 않게 먼저 글자로 바꾼다.
  const attrKey = typeof o.key === "string" ? o.key : null;

  return Object.fromEntries(
    keys
      .filter((k) => k !== "key" && !HIDDEN_KEYS.has(k) && !HIDDEN_SUFFIX.test(k))
      .map((k) => {
        const x = o[k];
        if (k === "value" && attrKey && typeof x === "number") return [k, format(attrKey, x)];
        return [k, readableRaw(x, format)];
      }),
  );
}

const isEmptyObject = (x: unknown) => !!x && typeof x === "object" && !Array.isArray(x) && Object.keys(x).length === 0;
