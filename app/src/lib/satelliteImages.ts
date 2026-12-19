// 개발서버 features/panel/lib/satelliteImages.ts(3b72720) 이식.
// 사건 상세 「위성영상」 영역의 재료(FUN-UFR-802001 · 802002 · 802004, 화면설계서 SCR-UNE-204002 14번·아코디언 7·10번).
// T3Q-32 응답 규격은 11/20 초안이다(값 꼴이 바뀔 수 있다) — 칸 이름은 그 초안 그대로 쓰고, 없는 칸은 「없음」으로 다룬다.
// T3Q 가 영상을 아직 전달받지 못해 지금은 늘 빈 목록 + missing_phases(NOT_DELIVERED) 로 온다.

export type Phase = "PRE" | "EVENT" | "POST";

export type SatelliteItem = {
  image_id?: string | null;
  phase?: string | null;
  sensor_type?: "OPTICAL" | "SAR" | string | null;
  captured_at?: string | null;
  captured_period?: string | null;
  satellite?: string | null;
  sensor?: string | null;
  gsd_m?: number | null;
  cloud_cover_pct?: number | null;
  footprint?: { bbox?: number[] | null; crs?: string | null } | null;
  comparable_with?: string[] | null;
  access?: { type?: string | null; url?: string | null; available_from?: string | null } | null;
  registration?: { pair_id?: string | null } | null;
  /** 홍수 탐지 라벨 — 품질 검증 뒤에 온다(지금은 늘 null). */
  labels?: unknown;
};

export type MissingPhase = { phase?: string | null; reason?: string | null; note?: string | null };

export type SatelliteResult = {
  event_master_id?: string | null;
  total_count?: number | null;
  items?: SatelliteItem[] | null;
  missing_phases?: MissingPhase[] | null;
};

export const PHASE_KO: Record<Phase, string> = { PRE: "재난 전", EVENT: "재난 시점", POST: "재난 후" };

/** 화면설계서 문구 그대로. */
export const SATELLITE_TEXT = {
  none: "연결된 위성영상이 없습니다.",
  notYet: "위성영상을 아직 확인할 수 없습니다.",
  missing: (phase: string) => `영상 미확보 ${phase}`,
  beforeCheck: (phase: string) => `영상 확인 전 ${phase}`,
} as const;

export type ImageSlot = {
  phase: Phase;
  /** 영상이 있으면 그 메타. 없으면 null 이고 notice 가 이유를 말한다. */
  item: SatelliteItem | null;
  /** 영상 자리에 쓸 안내(영상이 없거나 이미지 주소가 아직 없을 때). */
  notice: string | null;
};

export type SatelliteView =
  | { kind: "empty"; message: string }
  | {
      kind: "ok";
      /** 「재난 전·후 비교」 — 전·후 중 하나라도 있으면 만든다. 둘 다 있으면 겹쳐 비교, 하나뿐이면 한 장. */
      compare: { before: ImageSlot; after: ImageSlot } | null;
      /** 「재난 시점」 — 이 영상이 오거나 이 시점이 안내 대상일 때만. */
      event: ImageSlot | null;
      /** 홍수 탐지 라벨이 하나라도 있을 때만 침수 영역 스위치를 보인다. */
      hasFloodLabel: boolean;
    };

const isPhase = (p: unknown): p is Phase => p === "PRE" || p === "EVENT" || p === "POST";

function noticeFor(phase: Phase, missing: MissingPhase[]): string {
  const m = missing.find((x) => x.phase === phase);
  const ko = PHASE_KO[phase];
  return m?.reason === "NOT_DELIVERED" ? SATELLITE_TEXT.beforeCheck(ko) : SATELLITE_TEXT.missing(ko);
}

function slot(phase: Phase, items: SatelliteItem[], missing: MissingPhase[]): ImageSlot {
  const item = items.find((i) => i.phase === phase) ?? null;
  if (!item) return { phase, item: null, notice: noticeFor(phase, missing) };
  // 영상 메타는 왔지만 이미지 주소가 아직 없다(available_from) — 미확보가 아니라 확인 전이다.
  const url = item.access?.url;
  return { phase, item, notice: url ? null : SATELLITE_TEXT.beforeCheck(PHASE_KO[phase]) };
}

/** T3Q-32 결과를 화면이 그릴 모양으로. result 가 없거나 비어 있으면 안내만 돌려준다. */
export function satelliteView(result: SatelliteResult | null | undefined): SatelliteView {
  const items = (result?.items ?? []).filter((i) => isPhase(i.phase));
  const missing = result?.missing_phases ?? [];
  if (items.length === 0) {
    // 모든 시점이 전달 전이면 «없음»이 아니라 «아직 확인할 수 없음».
    const all = missing.find((m) => m.phase === "ALL");
    const phases = missing.filter((m) => isPhase(m.phase));
    const notDelivered =
      all?.reason === "NOT_DELIVERED" || (phases.length > 0 && phases.every((m) => m.reason === "NOT_DELIVERED"));
    return { kind: "empty", message: notDelivered ? SATELLITE_TEXT.notYet : SATELLITE_TEXT.none };
  }
  const before = slot("PRE", items, missing);
  const after = slot("POST", items, missing);
  const eventItem = items.some((i) => i.phase === "EVENT") || missing.some((m) => m.phase === "EVENT");
  return {
    kind: "ok",
    compare: { before, after },
    event: eventItem ? slot("EVENT", items, missing) : null,
    hasFloodLabel: items.some((i) => i.labels !== null && i.labels !== undefined),
  };
}

/** 촬영일시 「YYYY.MM.DD HH:mm」 — 받은 값(KST)을 그대로 잘라 쓴다. */
export function capturedText(i: SatelliteItem): string {
  const v = i.captured_at ?? i.captured_period;
  if (!v) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(v);
  return m ? `${m[1]}.${m[2]}.${m[3]}${m[4] ? ` ${m[4]}:${m[5]}` : ""}` : v;
}

/** 「(위성·센서) · 해상도 {N}m · 구름 {N}%」 — 구름은 광학 영상만. */
export function imageMetaLine(i: SatelliteItem): string {
  const sat = [i.satellite, i.sensor].filter((x): x is string => !!x).join("·");
  const parts = [sat || "—"];
  if (typeof i.gsd_m === "number") parts.push(`해상도 ${i.gsd_m}m`);
  if (i.sensor_type === "OPTICAL" && typeof i.cloud_cover_pct === "number") parts.push(`구름 ${i.cloud_cover_pct}%`);
  return parts.join(" · ");
}

/** 영상의 대체 텍스트 — 「{사건명} 재난 전/후 위성영상 · {촬영일시}」. */
export function imageAlt(eventName: string, i: SatelliteItem): string {
  return `${eventName} 재난 전/후 위성영상 · ${capturedText(i)}`;
}

/** 비교 손잡이 키 입력(화면설계서 10번) — ←·→ 는 10%씩, Home·End 는 양 끝. 해당 없는 키는 null. */
export function handleKey(pos: number, key: string): number | null {
  const clamp = (n: number) => Math.min(100, Math.max(0, n));
  if (key === "ArrowLeft") return clamp(pos - 10);
  if (key === "ArrowRight") return clamp(pos + 10);
  if (key === "Home") return 0;
  if (key === "End") return 100;
  return null;
}
