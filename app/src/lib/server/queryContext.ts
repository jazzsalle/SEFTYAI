import "server-only";
import type { Account } from "../config";
import { RegionId } from "../contract/agent";
import { baseToT3q, parseBaseWire } from "../baseRegion";
import { toT3qRegion, type T3qRegion } from "../t3q/region";
import { toKstIso } from "../format";
import { isDamageItem } from "../library";

/**
 * 화면 조건 → T3Q query_context (계약 common.py:54-60)
 * 값은 사용자가 고르거나 입력한 것만 넣는다. 빈 값은 보내지 않는다(R6 — 꾸민 조건 없음).
 */
export interface ClientCondition {
  /**
   * 기준지역(R32) — 가장 아래 단계 하나 {code, name, level}(lib/baseRegion BaseWire). null = 전국.
   * 이 칸이 있으면 region·sub 는 보지 않는다. 틀린 값은 쓰지 않는다(라우트는 400 으로 거절)
   */
  base?: unknown;
  /** (예전 호출) 시범 지역 id + 고른 시·군·구 — base 칸이 없을 때만 */
  region?: RegionId;
  sub?: { code?: string; name?: string } | null;
  disasterTypes?: string[];
  referenceTime?: string | null;
  period?: { from?: string | null; to?: string | null } | null;
  warningKind?: string | null;
  warningLevel?: string | null;
  keywords?: string[];
  /** observedAt = 그 값을 조건 창에서 적용한 시각(ISO +09:00) — T3Q conditions[].observed_at(개발서버 67617f2). 없으면 보내는 시각 */
  conditions?: { item: string; label?: string; value: number; unit?: string; observedAt?: string }[];
}

/**
 * 기준지역 → T3Q region. 지자체·중앙 구분 없이 고른 지역 그대로(지자체를 관할로 묶던 규칙은 없앰 — R32).
 * base 칸이 있으면 그것(null = 전국), 없거나 틀리면 예전 region·sub, 그것도 없으면 계정 기본(지자체 = 관할 시범 지역, 그 밖 = 전국)
 */
export function regionOfCondition(acc: Account, c?: ClientCondition | null): T3qRegion | null {
  if (c && c.base !== undefined) {
    if (c.base === null) return null;
    const w = parseBaseWire(c.base);
    if (w) return baseToT3q(w);
  }
  const picked = RegionId.safeParse(c?.region);
  return toT3qRegion(picked.success ? picked.data : acc.region, c?.sub) ?? null;
}

const KST_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+09:00$/;

/**
 * defaultTypes = 정의된 질문(라이브러리)의 재난유형 — 사용자가 재난유형을 고르지 않았을 때만 쓴다.
 */
export function buildQueryContext(acc: Account, c?: ClientCondition | null, defaultTypes?: string[], now: Date = new Date()) {
  const t3qRegion = regionOfCondition(acc, c);
  const qc: Record<string, unknown> = {};
  if (c?.referenceTime) qc.reference_time = c.referenceTime;
  if (t3qRegion) qc.region = t3qRegion;
  const picked = (c?.disasterTypes ?? []).filter((t) => t && t !== "전체");
  const dt = picked.length ? picked : defaultTypes ?? [];
  if (dt.length) qc.disaster_types = dt;
  if (c?.period?.from || c?.period?.to) qc.period = { from: c.period.from ?? null, to: c.period.to ?? null };
  const detail: Record<string, unknown> = {};
  if (c?.warningKind) detail.warning_kind = c.warningKind;
  if (c?.warningLevel) detail.warning_level = c.warningLevel;
  if (c?.keywords?.length) detail.keywords = c.keywords;
  // 기상·수문 값마다 observed_at(기준시각) — 조건 창 [적용] 시각, 없거나 꼴이 틀리면 보내는 시각(개발서버 toQueryContext · FUN-UFR-102001 · T3Q v0.4.7 6.11절 ①).
  // 피해 현황(인명피해·피해규모)은 관측값이 아니라 기준시각을 붙이지 않는다(개발서버 a65bfea)
  if (c?.conditions?.length)
    detail.conditions = c.conditions.map((x) => ({
      item: x.item, label: x.label, value: x.value, unit: x.unit, source_type: "MANUAL",
      ...(isDamageItem(x.item) ? {} : { observed_at: typeof x.observedAt === "string" && KST_ISO.test(x.observedAt) ? x.observedAt : toKstIso(now) }),
    }));
  if (Object.keys(detail).length) qc.detail = detail;
  return qc;
}
