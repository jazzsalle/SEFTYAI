/**
 * 사건 기본정보 칸 — 개발서버 features/panel/lib/eventBasicInfo.ts(15fb1f5) 이식.
 * SCR-UNE-204002 v1.5 슬라이드 59 ①, 기능분해도 FUN-UFR-403001 — 받은 값을 그대로 줄로 만든다.
 * 값이 없으면 「—」 로 두고 지어내지 않는다. 강우 관측 요약·피해 유형은 T3Q-10 응답에 칸이 없어 만들지 않는다.
 */
export interface EventInfoLike {
  disaster_types?: (string | null)[] | null;
  time_profile?: { started_at?: string | null; ended_at?: string | null } | null;
  representative_admin_area?: { name?: string | null } | null;
  affected_admin_areas?: ({ name?: string | null } | null)[] | null;
  affected_admin_areas_more?: boolean | null;
  lead_agency?: string | null;
}

export interface BasicInfoRow {
  label: string;
  value: string;
}

const DASH = "—";
const text = (v: unknown): string => (v === null || v === undefined || v === "" ? DASH : String(v));

/**
 * 기본정보 줄 — 재난유형 · 진행 상태 · 발생시각 · 종료시각 · 대표지역 · 영향지역 · 주관기관.
 * 영향지역이 더 있다고(affected_admin_areas_more) 하면 끝에 「 외」 를 붙인다.
 */
export function basicInfoRows(r: EventInfoLike, lifecycleLabel: string | null): BasicInfoRow[] {
  const types = (r.disaster_types ?? []).filter((t): t is string => typeof t === "string" && t !== "");
  const areas = (r.affected_admin_areas ?? []).map((a) => a?.name).filter((n): n is string => typeof n === "string" && n !== "");
  const affected = areas.length > 0 ? `${areas.join(", ")}${r.affected_admin_areas_more ? " 외" : ""}` : DASH;
  return [
    { label: "재난유형", value: types.length > 0 ? types.join(", ") : DASH },
    { label: "진행 상태", value: text(lifecycleLabel) },
    { label: "발생시각", value: text(r.time_profile?.started_at) },
    { label: "종료시각", value: text(r.time_profile?.ended_at) },
    { label: "대표지역", value: text(r.representative_admin_area?.name) },
    { label: "영향지역", value: affected },
    { label: "주관기관", value: text(r.lead_agency) },
  ];
}
