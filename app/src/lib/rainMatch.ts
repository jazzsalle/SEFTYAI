/**
 * 「비가 이만큼 오면」 강우 막대 — 화면·서버가 함께 쓰는 꼴과 계산(김인건 서기관 제안 2026-11-25, 11-30 재기획, 12-01 기획 보강 — components/map/RainSlider).
 *
 * 지점 자료는 우리 서버(/api/rain/points)가 기준지역으로 골라 준다. T3Q 지점 목록 API(검토 요청 R-01) 회신 전까지는
 * 영천 샘플(lib/server/rainSample)이고, 회신 뒤 서버 자리만 바꾼다.
 * 지점 = 법정동·리 하나(12-02 — 서기관 결합 방식: 복구 기록 한 건마다 그 재난 기간·가까운 관측소의 비).
 *        공공시설 피해·복구 기록은 한 건씩, 사유재산 피해는 리별 건수만(개인 재산 — 지번·금액 없음), 119 신고는 T3Q-33.
 * 막대 보기 두 가지: 누적 보기 = 막대 값 이하의 비에서 난 곳이 모두 켜진다(한 곳에 여럿이면 가장 약한 비).
 *                   강우량별 보기 = 막대 바로 아래 구간(막대 끝의 1/10)의 비에서 난 기록만 켜진다(사건마다 따로).
 */

/** 공공시설 피해·복구 기록 한 건(복구 데이터 — 에이전트 답 그대로, 없으면 null) */
export interface RainPub {
  /** 근거 ID */
  id: string;
  /** 피해 위치(지번 주소) */
  addr: string;
  /** 시설 종류 */
  type: string;
  /** 시설명 */
  name: string;
  /** 피해 내용 */
  what: string;
  /** 피해액·복구액(원) */
  dmg: number | null;
  fix: number | null;
}
/** 사유재산 피해 — 그 리의 건수와 종류별 건수(개인 재산이라 지번·금액은 받지 않는다) */
export interface RainPrv {
  n: number;
  kinds: [string, number][];
}

/** 그 재난 때 그 리 기록 — 강우는 가까운 관측소의 그 재난 기간 값(mm, 없으면 null) */
export interface RainRec {
  /** 재난 이름(「2024.7.8.~19. 호우」) */
  ev: string;
  /** 복구 데이터에 적힌 재난 기간 */
  period?: string;
  /** 그때 119 신고를 찾을 T3Q 사건 ID(T3Q-33) — 119 신고가 있는 기록만 */
  eid?: string;
  /** 가장 가까운 관측소 */
  st: string;
  v3: number | null;
  v12: number | null;
  /** 그 재난 기간의 최대 24시간(12-03 — 막대 셋째 탭을 「호우 기간 누적」에서 바꿈, 기간 길이가 기록마다 달라 견줄 수 없어서) */
  v24: number | null;
  /** 재난 기간 합계 — 막대에는 쓰지 않고 점 카드·상세에 정보로만 */
  vt: number | null;
  /** 119 신고 날(月.日) — 피해 기록은 날 대신 재난 기간 */
  dates: string[];
  /** 그때 그 자리 119 신고 건수 */
  n119: number;
  /** 공공시설 피해·복구 기록 */
  pub?: RainPub[];
  /** 사유재산 피해(리별 건수) */
  prv?: RainPrv;
}
export interface RainPoint {
  /** 법정동·리 코드(10자리) */
  id: string;
  name: string;
  /** 읍·면·동 코드(8자리) — 기준지역 거르기·위험·취약지역 조회 */
  emd: string;
  /** 읍면 = 여러 리를 묶은 답(「일대」) — 크게 번진다 */
  level: "리동" | "읍면";
  /** dmg = 공공시설 피해(사유재산·119 가 함께 있을 수 있음), prv = 사유재산 피해(119 가 함께 있을 수 있음), 119 = 119 신고만 */
  kind: "dmg" | "prv" | "119";
  /** 강우 자료가 없는 까닭 — 있으면 막대와 상관없이 무채색으로 늘 보인다 */
  nodata?: string;
  lon: number;
  lat: number;
  recs: RainRec[];
}
export interface RainStation {
  name: string;
  /** 종관 = 종관기상관측(ASOS), 방재 = 방재기상관측(AWS) */
  kind: "종관" | "방재";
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

export type RainWin = "3h" | "12h" | "24h";
export type RainMode = "cum" | "band";
export interface RainMark {
  mm: number;
  text: string;
  kind: "adv" | "warn";
}
export interface RainWinDef {
  label: string;
  key: "v3" | "v12" | "v24";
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
  "24h": { label: "24시간 누적", key: "v24", cap: 200, scale: [0, 50, 100, 150, 200], basis: "가장 가까운 관측소의 24시간 누적 강우 기준", marks: [] },
};
export const WIN_ORDER: RainWin[] = ["3h", "12h", "24h"];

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
/** 질의 답마다 그 기간 자료가 있다·없다가 달라 확인 필요한 관측소 — 신녕·화북(11-30), 기계·황성·산내(12-03 24시간 질의에서 2024.7 자료 없음) */
export const UNSURE_ST = ["신녕", "화북", "기계", "황성", "산내"];
export const isUnsure = (p: RainPoint): boolean => p.recs.some((r) => r.v3 != null && UNSURE_ST.includes(r.st));

const hasRain = (r: RainRec) => r.v3 != null || r.v12 != null || r.v24 != null;
/** 기록으로 정하는 지점 종류 */
export const kindOf = (recs: RainRec[]): RainPoint["kind"] =>
  recs.some((r) => r.pub?.length) ? "dmg" : recs.some((r) => r.prv) ? "prv" : "119";
/** 모든 기록에 강우 자료가 없으면 그 까닭(막대와 상관없이 무채색) */
export const noDataOf = (recs: RainRec[]): string | undefined => {
  if (!recs.length || recs.some(hasRain)) return undefined;
  const r = recs[0];
  return `가까운 ${r.st} 관측소의 그 기간(${r.ev.replace(/ 호우$/, "")}) 강우 자료 없음`;
};
/** 이 탭에서 강우 자료가 없는 곳 — 모든 기록에 이 시간 값이 없으면 그 까닭을 달아 무채색으로(3시간·12시간 값만 있고 24시간이 없는 곳 등, 12-03) */
export function forWin(points: RainPoint[], win: RainWin): RainPoint[] {
  const w = WINS[win];
  return points.map((p) => {
    if (p.nodata || weakest(p, w.key) != null) return p;
    const r = p.recs.find((x) => x.v3 != null || x.v12 != null) ?? p.recs[0];
    return { ...p, nodata: `가까운 ${r.st} 관측소의 그 기간(${r.ev.replace(/ 호우$/, "")}) ${w.label.replace(" 누적", "")} 강우 자료 없음` };
  });
}
/** 사유재산 피해를 뺀 지점 — 사유재산뿐인 곳은 빠지고, 종류·자료 없음은 남은 기록으로 다시 정한다 */
export function withoutPrv(points: RainPoint[]): RainPoint[] {
  return points.flatMap((p) => {
    if (!p.recs.some((r) => r.prv)) return [p];
    const recs = p.recs.flatMap((r) => {
      if (!r.prv) return [r];
      if (!r.pub?.length && !r.n119) return [];
      const { prv: _drop, ...rest } = r;
      void _drop;
      return [rest];
    });
    return recs.length ? [{ ...p, recs, kind: kindOf(recs), nodata: noDataOf(recs) }] : [];
  });
}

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
  /** 그때 119 신고 — 켜진 기록의 신고(누적 = 막대 값 이하의 비, 강우량별 = 그 구간의 비) */
  reports: number;
  /** 켜진 기록의 공공시설 피해 기록 수 · 사유재산 피해 건수 */
  pub: number;
  prv: number;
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
  let pub = 0;
  let prv = 0;
  const tags = new Map<string, number>();
  for (const p of points) {
    if (p.nodata) continue;
    const v = weakest(p, w.key);
    if (v == null) continue;
    if (v > w.cap) overCount += 1;
    const recs = litRecs(p, win, mm, mode);
    if (!recs.length) continue;
    on.push(p);
    let n = 0;
    for (const r of recs) {
      n += r.n119;
      pub += r.pub?.length ?? 0;
      prv += r.prv?.n ?? 0;
    }
    reports += n;
    if (n) tags.set(p.id, n);
    if (mode === "band" || (!over && v > mm - band)) front.add(p.id);
  }
  on.sort((a, b) => shownValue(a, win, mm, mode)! - shownValue(b, win, mm, mode)! || a.name.localeCompare(b.name, "ko"));
  return { over, on, front, reports, pub, prv, tags, noData: points.filter((p) => p.nodata), overCount };
}
