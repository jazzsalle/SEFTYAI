/**
 * 「비가 이만큼 오면」 강우 막대 — 화면·서버가 함께 쓰는 꼴과 계산(김인건 서기관 제안 2026-11-25, 11-30 재기획, 12-01 기획 보강 — components/map/RainSlider).
 *
 * 지점 자료는 우리 서버(/api/rain/points)가 기준지역으로 골라 준다. T3Q 지점 목록 API(검토 요청 R-01) 회신 전까지는
 * 영천 샘플(lib/server/rainSample)이고, 회신 뒤 서버 자리만 바꾼다.
 * 막대 보기 두 가지: 누적 보기 = 막대 값 이하의 비에서 난 곳이 모두 켜진다(한 곳에 여럿이면 가장 약한 비).
 *                   강우량별 보기 = 막대 바로 아래 구간(막대 끝의 1/10)의 비에서 난 기록만 켜진다(사건마다 따로).
 */

/** 그 호우 때 그 자리 기록 — 강우는 가까운 관측소 값(mm, 없으면 null) */
export interface RainRec {
  /** 호우 기간 이름(「2024.7.8.~19. 호우」) */
  ev: string;
  /** 그때 119 신고를 찾을 T3Q 사건 ID(T3Q-33) — 119 신고가 있는 기록만 */
  eid?: string;
  /** 가장 가까운 관측소 */
  st: string;
  v3: number | null;
  v12: number | null;
  vt: number | null;
  /** 피해 등록·신고 날(月.日) */
  dates: string[];
  /** 그때 그 자리 119 신고 건수 */
  n119: number;
}
export interface RainPoint {
  id: string;
  name: string;
  /** 읍·면·동 코드(8자리) — 기준지역 거르기·위험·취약지역 조회 */
  emd: string;
  /** 읍면 = 여러 리를 묶은 답(「일대」) — 크게 번진다 */
  level: "리동" | "읍면";
  /** dmg = 피해(119 신고가 함께 있을 수 있음), 119 = 119 신고만 */
  kind: "dmg" | "119";
  /** 강우 자료가 없는 까닭 — 있으면 막대와 상관없이 무채색으로 늘 보인다 */
  nodata?: string;
  lon: number;
  lat: number;
  recs: RainRec[];
}
export interface RainStation {
  name: string;
  kind: "종관" | "자동";
  lon: number;
  lat: number;
}
/** /api/rain/points 응답 — 기준지역 안 지점 */
export interface RainPoints {
  status: "SUCCESS" | "NO_RESULT";
  /** T3Q 회신 전 샘플인지 */
  sample: boolean;
  /** 지점 이름 앞에 붙는 시·도 시·군·구(「경상북도 영천시」) */
  area: string;
  points: RainPoint[];
  stations: RainStation[];
}

export type RainWin = "3h" | "12h" | "tot";
export type RainMode = "cum" | "band";
export interface RainMark {
  mm: number;
  text: string;
  kind: "adv" | "warn";
}
export interface RainWinDef {
  label: string;
  key: "v3" | "v12" | "vt";
  /** 이 값을 넘는 비는 막대 끝 「그 이상」 빗금 칸 하나로 */
  cap: number;
  /** 기상청 호우 특보 기준(3시간 60·90, 12시간 110·180) */
  marks: RainMark[];
  scale: number[];
  basis: string;
}

export const WINS: Record<RainWin, RainWinDef> = {
  "3h": {
    label: "3시간 누적", key: "v3", cap: 120, scale: [0, 30, 60, 90, 120], basis: "가장 가까운 관측소의 3시간 누적 강우 기준",
    marks: [{ mm: 60, text: "호우주의보 60mm", kind: "adv" }, { mm: 90, text: "호우경보 90mm", kind: "warn" }],
  },
  "12h": {
    label: "12시간 누적", key: "v12", cap: 200, scale: [0, 50, 100, 150, 200], basis: "가장 가까운 관측소의 12시간 누적 강우 기준",
    marks: [{ mm: 110, text: "호우주의보 110mm", kind: "adv" }, { mm: 180, text: "호우경보 180mm", kind: "warn" }],
  },
  tot: { label: "호우 기간 누적", key: "vt", cap: 300, scale: [0, 100, 200, 300], basis: "가장 가까운 관측소의 호우 기간 누적 강우 기준", marks: [] },
};
export const WIN_ORDER: RainWin[] = ["3h", "12h", "tot"];

/** 막대 끝 값 — 끝 12% 는 「그 이상」 칸 */
export const winMax = (w: RainWinDef): number => Math.round((w.cap / 0.88) * 2) / 2;
/** 강우량별 보기 구간 폭 — 막대 끝의 1/10 */
export const bandOf = (w: RainWinDef): number => w.cap * 0.1;

/** 켜지는 값 — 한 곳에 기록이 여럿이면 가장 약한 비(과거 피해 기준과 같음) */
export const weakest = (p: RainPoint, key: RainWinDef["key"]): number | null => {
  const v = p.recs.map((r) => r[key]).filter((x): x is number => x != null);
  return v.length ? Math.min(...v) : null;
};
export const reportsOf = (p: RainPoint): number => p.recs.reduce((a, r) => a + r.n119, 0);
/** 영천 아닌 관측소(신녕·화북) 값이 들어간 곳 — 두 답이 달라 확인 필요 */
export const isUnsure = (p: RainPoint): boolean => p.recs.some((r) => r.v3 != null && r.st !== "영천");

/** 이 막대 값에서 켜지는 기록 — 누적 = 막대 값 이하 모두, 강우량별 = 막대 바로 아래 구간(끝 칸이면 끝 값을 넘는 비) */
export function litRecs(p: RainPoint, win: RainWin, mm: number, mode: RainMode = "cum"): RainRec[] {
  if (p.nodata) return [];
  const w = WINS[win];
  const over = mm > w.cap;
  const band = bandOf(w);
  return p.recs.filter((r) => {
    const v = r[w.key];
    if (v == null) return false;
    if (mode === "band") return over ? v > w.cap : v <= mm && v > mm - band;
    return over || v <= mm;
  });
}

/** 줄 세우는 값 — 누적은 가장 약한 비, 강우량별은 켜진 기록 가운데 가장 센 비 */
export function shownValue(p: RainPoint, win: RainWin, mm: number, mode: RainMode = "cum"): number | null {
  const key = WINS[win].key;
  if (mode === "band") {
    const v = litRecs(p, win, mm, mode).map((r) => r[key]!);
    if (v.length) return Math.max(...v);
  }
  return weakest(p, key);
}

export interface RainLit {
  /** 막대 값이 「그 이상」 칸 */
  over: boolean;
  on: RainPoint[];
  /** 막 켜진 곳(누적 = 막대 값 바로 아래 구간, 강우량별 = 켜진 곳 모두) — 이름을 띄운다 */
  front: Set<string>;
  /** 그때 119 신고 — 누적 = 켜진 곳의 신고 모두, 강우량별 = 켜진 기록의 신고만 */
  reports: number;
  /** 지도 119 태그(지점 → 건수) — 켜진 곳 가운데 신고가 있는 곳만, 합은 reports 와 같다.
   *  강우 자료 없는 곳은 막대로 켜지지 않으니 태그도 없다(신고는 점 카드·목록에서 본다) */
  tags: Map<string, number>;
  noData: RainPoint[];
  /** 끝 값보다 센 비에서 난 곳 */
  overCount: number;
}

/** 이 비(막대 값)에서 켜지는 곳 — 약한 비부터 */
export function litAt(points: RainPoint[], win: RainWin, mm: number, mode: RainMode = "cum"): RainLit {
  const w = WINS[win];
  const over = mm > w.cap;
  const band = bandOf(w);
  const on: RainPoint[] = [];
  const front = new Set<string>();
  let overCount = 0;
  let reports = 0;
  const tags = new Map<string, number>();
  for (const p of points) {
    if (p.nodata) continue;
    const v = weakest(p, w.key);
    if (v == null) continue;
    if (v > w.cap) overCount += 1;
    const recs = litRecs(p, win, mm, mode);
    if (!recs.length) continue;
    on.push(p);
    const n = mode === "band" ? recs.reduce((a, r) => a + r.n119, 0) : reportsOf(p);
    reports += n;
    if (n) tags.set(p.id, n);
    if (mode === "band" || (!over && v > mm - band)) front.add(p.id);
  }
  on.sort((a, b) => shownValue(a, win, mm, mode)! - shownValue(b, win, mm, mode)! || a.name.localeCompare(b.name, "ko"));
  return { over, on, front, reports, tags, noData: points.filter((p) => p.nodata), overCount };
}
