/**
 * 「비가 이만큼 오면」 강우 막대 — 영천 샘플 데이터(김인건 서기관 제안 2026-11-25, 11-30 재기획 — components/map/RainSlider).
 *
 * 지점: T3Q 에이전트 질의 답(2026-11-30, 「영천시 호우 피해·119 신고 날의 읍면동·리와 가까운 관측소, 최대 3·12시간·누적 강수량」)의
 *       읍면동·리 + 사건별 119 신고(T3Q-33, 2024.6.29.~7.2. 호우).
 * 위치: 리 가운데 점(EXT-01 공간객체 도형), 동은 행정경계 가운데 점, 「일대」는 읍면 대표 점, 119 는 신고 100m 격자 점.
 * 강우: 가장 가까운 관측소(영천 종관·신녕·화북 자동)의 그 호우 기간 최대 3시간·12시간 강우와 기간 누적.
 *       답의 날짜별 값을 호우 기간으로 다시 묶은 것이라 응답 그대로가 아니다 — 샘플이다.
 * 신녕·화북 값은 두 질의 답이 서로 달라 T3Q 확인이 필요하다. 실제 서비스는 T3Q 지점 목록 API(요청안) 회신 뒤 이 자리를 바꾼다.
 */

/** 그 호우 때 그 자리 기록 — 강우는 가까운 관측소 값(mm, 없으면 null) */
export interface RainRec {
  /** 호우 기간 이름(「2024.7.8.~19. 호우」) */
  ev: string;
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
export interface RainSample {
  key: string;
  points: RainPoint[];
  stations: RainStation[];
}

export type RainWin = "3h" | "12h" | "tot";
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

/** 켜지는 값 — 한 곳에 기록이 여럿이면 가장 약한 비(과거 피해 기준과 같음) */
export const weakest = (p: RainPoint, key: RainWinDef["key"]): number | null => {
  const v = p.recs.map((r) => r[key]).filter((x): x is number => x != null);
  return v.length ? Math.min(...v) : null;
};
export const reportsOf = (p: RainPoint): number => p.recs.reduce((a, r) => a + r.n119, 0);
/** 영천 아닌 관측소(신녕·화북) 값이 들어간 곳 — 두 답이 달라 확인 필요 */
export const isUnsure = (p: RainPoint): boolean => p.recs.some((r) => r.v3 != null && r.st !== "영천");

export interface RainLit {
  /** 막대 값이 「그 이상」 칸 */
  over: boolean;
  on: RainPoint[];
  /** 막 켜진 곳(막대 값 바로 아래 10%) — 이름을 띄운다 */
  front: Set<string>;
  reports: number;
  noData: RainPoint[];
  /** 끝 값보다 센 비에서 난 곳 */
  overCount: number;
}

/** 이 비(막대 값) 이하에서 피해·신고가 났던 곳 — 약한 비부터 */
export function litAt(points: RainPoint[], win: RainWin, mm: number): RainLit {
  const w = WINS[win];
  const over = mm > w.cap;
  const band = w.cap * 0.1;
  const on: RainPoint[] = [];
  const front = new Set<string>();
  let overCount = 0;
  for (const p of points) {
    if (p.nodata) continue;
    const v = weakest(p, w.key);
    if (v == null) continue;
    if (v > w.cap) overCount += 1;
    if (over || v <= mm) {
      on.push(p);
      if (!over && v > mm - band) front.add(p.id);
    }
  }
  on.sort((a, b) => weakest(a, w.key)! - weakest(b, w.key)! || a.name.localeCompare(b.name, "ko"));
  return { over, on, front, reports: on.reduce((a, p) => a + reportsOf(p), 0), noData: points.filter((p) => p.nodata), overCount };
}

const YEONGCHEON: RainSample = {
  key: "yeongcheon",
  stations: [
    { name: "영천", kind: "종관", lon: 128.95141, lat: 35.97743 },
    { name: "신녕", kind: "자동", lon: 128.7923, lat: 36.0441 },
    { name: "화북", kind: "자동", lon: 128.91939, lat: 36.10825 },
  ],
  points: [
    {id:"p0",name:"도남동",level:"리동",kind:"dmg",lon:128.93694,lat:35.93036,recs:[{ev:"2024.7.8.~19. 호우",st:"영천",v3:99,v12:131.7,vt:281,dates:["07.08"],n119:0},{ev:"2025.7.16.~20. 호우",st:"영천",v3:45.1,v12:78.6,vt:200.9,dates:["07.17"],n119:0}]},
    {id:"p1",name:"서산동",level:"리동",kind:"dmg",lon:128.89108,lat:35.97836,recs:[{ev:"2024.7.8.~19. 호우",st:"영천",v3:99,v12:131.7,vt:281,dates:["07.08","07.10"],n119:0},{ev:"2025.7.16.~20. 호우",st:"영천",v3:45.1,v12:78.6,vt:200.9,dates:["07.19"],n119:0}]},
    {id:"p2",name:"쌍계동",level:"리동",kind:"dmg",lon:128.90771,lat:35.96371,recs:[{ev:"2024.7.8.~19. 호우",st:"영천",v3:99,v12:131.7,vt:281,dates:["07.08","07.10"],n119:0},{ev:"2025.7.16.~20. 호우",st:"영천",v3:45.1,v12:78.6,vt:200.9,dates:["07.19"],n119:0}]},
    {id:"p3",name:"도동",level:"리동",kind:"dmg",lon:128.93097,lat:35.9415,recs:[{ev:"2024.7.8.~19. 호우",st:"영천",v3:99,v12:131.7,vt:281,dates:["07.09"],n119:0}]},
    {id:"p4",name:"봉동",level:"리동",kind:"dmg",lon:128.9449,lat:35.93256,recs:[{ev:"2024.7.8.~19. 호우",st:"영천",v3:99,v12:131.7,vt:281,dates:["07.09"],n119:0},{ev:"2025.7.16.~20. 호우",st:"영천",v3:45.1,v12:78.6,vt:200.9,dates:["07.19","07.20"],n119:0}]},
    {id:"p5",name:"금노동",level:"리동",kind:"dmg",lon:128.93158,lat:35.95833,recs:[{ev:"2024.7.8.~19. 호우",st:"영천",v3:99,v12:131.7,vt:281,dates:["07.09"],n119:0}]},
    {id:"p6",name:"녹전동",level:"리동",kind:"dmg",lon:128.91574,lat:36.00374,recs:[{ev:"2024.7.8.~19. 호우",st:"영천",v3:99,v12:131.7,vt:281,dates:["07.09"],n119:0},{ev:"2025.7.16.~20. 호우",st:"영천",v3:45.1,v12:78.6,vt:200.9,dates:["07.19"],n119:0}]},
    {id:"p7",name:"대전동",level:"리동",kind:"dmg",lon:128.91445,lat:35.98549,recs:[{ev:"2024.7.8.~19. 호우",st:"영천",v3:99,v12:131.7,vt:281,dates:["07.09"],n119:0},{ev:"2025.7.16.~20. 호우",st:"영천",v3:45.1,v12:78.6,vt:200.9,dates:["07.19"],n119:0}]},
    {id:"p8",name:"도림동",level:"리동",kind:"dmg",lon:128.93157,lat:36.01645,recs:[{ev:"2024.7.8.~19. 호우",st:"영천",v3:99,v12:131.7,vt:281,dates:["07.09"],n119:0},{ev:"2025.7.16.~20. 호우",st:"영천",v3:45.1,v12:78.6,vt:200.9,dates:["07.19"],n119:0}]},
    {id:"p9",name:"매산동",level:"리동",kind:"dmg",lon:128.92077,lat:36.01916,recs:[{ev:"2024.7.8.~19. 호우",st:"영천",v3:99,v12:131.7,vt:281,dates:["07.09"],n119:0},{ev:"2025.7.16.~20. 호우",st:"영천",v3:45.1,v12:78.6,vt:200.9,dates:["07.19"],n119:0}]},
    {id:"p10",name:"조교동",level:"리동",kind:"dmg",lon:128.95962,lat:35.97464,recs:[{ev:"2024.7.8.~19. 호우",st:"영천",v3:99,v12:131.7,vt:281,dates:["07.09"],n119:0}]},
    {id:"p11",name:"금호읍 일대(21개 리)",level:"읍면",kind:"dmg",lon:128.88633,lat:35.926,recs:[{ev:"2024.7.8.~19. 호우",st:"영천",v3:99,v12:131.7,vt:281,dates:["07.09"],n119:0}]},
    {id:"p12",name:"고경면 일대(26개 리)",level:"읍면",kind:"dmg",lon:128.97722,lat:35.98088,recs:[{ev:"2024.7.8.~19. 호우",st:"영천",v3:99,v12:131.7,vt:281,dates:["07.09"],n119:0}]},
    {id:"p13",name:"북안면 일대(16개 리)",level:"읍면",kind:"dmg",lon:129.04249,lat:35.92092,recs:[{ev:"2024.7.8.~19. 호우",st:"영천",v3:99,v12:131.7,vt:281,dates:["07.09"],n119:0}]},
    {id:"p14",name:"화북면 일대(7개 리)",level:"읍면",kind:"dmg",lon:128.95798,lat:36.1404,recs:[{ev:"2024.7.8.~19. 호우",st:"화북",v3:69,v12:114.5,vt:223.5,dates:["07.09"],n119:0}]},
    {id:"p15",name:"화남면 안천리",level:"리동",kind:"dmg",lon:128.8948,lat:36.08441,recs:[{ev:"2024.7.8.~19. 호우",st:"화북",v3:69,v12:114.5,vt:223.5,dates:["07.09"],n119:0}]},
    {id:"p16",name:"자양면 일대(보현리, 용산리)",level:"읍면",kind:"dmg",lon:129.07129,lat:36.08273,recs:[{ev:"2024.7.8.~19. 호우",st:"화북",v3:69,v12:114.5,vt:223.5,dates:["07.09"],n119:0}]},
    {id:"p17",name:"완산동",level:"리동",kind:"dmg",lon:128.93863,lat:35.96253,recs:[{ev:"2024.7.8.~19. 호우",st:"영천",v3:99,v12:131.7,vt:281,dates:["07.10"],n119:0},{ev:"2025.7.16.~20. 호우",st:"영천",v3:45.1,v12:78.6,vt:200.9,dates:["07.18"],n119:0}]},
    {id:"p18",name:"망정동",level:"리동",kind:"dmg",lon:128.95188,lat:35.9789,recs:[{ev:"2024.7.8.~19. 호우",st:"영천",v3:99,v12:131.7,vt:281,dates:["07.10","07.11"],n119:0},{ev:"2024.6.29.~7.2. 호우",st:"영천",v3:21.2,v12:35.8,vt:82.9,dates:["07.02"],n119:1}]},
    {id:"p19",name:"야사동",level:"리동",kind:"dmg",lon:128.94379,lat:35.97479,recs:[{ev:"2024.7.8.~19. 호우",st:"영천",v3:99,v12:131.7,vt:281,dates:["07.10"],n119:0}]},
    {id:"p20",name:"창구동",level:"리동",kind:"dmg",lon:128.93046,lat:35.96821,recs:[{ev:"2024.7.8.~19. 호우",st:"영천",v3:99,v12:131.7,vt:281,dates:["07.10"],n119:0}]},
    {id:"p21",name:"화룡동",level:"리동",kind:"dmg",lon:128.91962,lat:35.96706,recs:[{ev:"2024.7.8.~19. 호우",st:"영천",v3:99,v12:131.7,vt:281,dates:["07.10"],n119:0}]},
    {id:"p22",name:"임고면 일대(남부 10개 리)",level:"읍면",kind:"dmg",lon:128.99402,lat:36.02742,recs:[{ev:"2024.7.8.~19. 호우",st:"영천",v3:99,v12:131.7,vt:281,dates:["07.10"],n119:0}]},
    {id:"p23",name:"언하동",level:"리동",kind:"dmg",lon:128.964,lat:35.99261,recs:[{ev:"2024.7.8.~19. 호우",st:"영천",v3:99,v12:131.7,vt:281,dates:["07.11"],n119:0}]},
    {id:"p24",name:"신녕면 치산리",level:"리동",kind:"dmg",lon:128.71469,lat:36.0568,recs:[{ev:"2024.7.8.~19. 호우",st:"신녕",v3:75.5,v12:121.5,vt:240.5,dates:["07.17"],n119:0}]},
    {id:"p25",name:"오수동",level:"리동",kind:"dmg",lon:128.91669,lat:35.95893,recs:[{ev:"2025.7.16.~20. 호우",st:"영천",v3:45.1,v12:78.6,vt:200.9,dates:["07.17","07.19"],n119:0}]},
    {id:"p26",name:"신녕면 연정리",level:"리동",kind:"dmg",lon:128.81375,lat:36.04869,recs:[{ev:"2025.7.16.~20. 호우",st:"신녕",v3:56.5,v12:83,vt:194,dates:["07.17","07.19"],n119:0}]},
    {id:"p27",name:"금호읍 오계리",level:"리동",kind:"dmg",lon:128.89023,lat:35.90692,recs:[{ev:"2025.7.16.~20. 호우",st:"영천",v3:45.1,v12:78.6,vt:200.9,dates:["07.18"],n119:0}]},
    {id:"p28",name:"북안면 유상리",level:"리동",kind:"dmg",lon:128.9755,lat:35.91688,recs:[{ev:"2025.7.16.~20. 호우",st:"영천",v3:45.1,v12:78.6,vt:200.9,dates:["07.18"],n119:0}]},
    {id:"p29",name:"청통면 치일리",level:"리동",kind:"dmg",lon:128.80024,lat:35.99166,recs:[{ev:"2025.7.16.~20. 호우",st:"신녕",v3:56.5,v12:83,vt:194,dates:["07.18"],n119:0}]},
    {id:"p30",name:"오미동",level:"리동",kind:"dmg",lon:128.93372,lat:35.9955,recs:[{ev:"2025.7.16.~20. 호우",st:"영천",v3:45.1,v12:78.6,vt:200.9,dates:["07.19"],n119:0}]},
    {id:"p31",name:"신녕면 부산리",level:"리동",kind:"dmg",lon:128.73801,lat:36.06403,recs:[{ev:"2025.7.16.~20. 호우",st:"신녕",v3:56.5,v12:83,vt:194,dates:["07.19"],n119:0}]},
    {id:"p32",name:"화북면 일대(오산리)",level:"읍면",kind:"dmg",lon:128.91106,lat:36.08493,recs:[{ev:"2025.7.16.~20. 호우",st:"화북",v3:35.5,v12:68.5,vt:194.5,dates:["07.19"],n119:0}]},
    {id:"p33",name:"화남면 일대(신호리, 죽곡리)",level:"읍면",kind:"dmg",lon:128.93349,lat:36.03509,recs:[{ev:"2025.7.16.~20. 호우",st:"화북",v3:35.5,v12:68.5,vt:194.5,dates:["07.19"],n119:0}]},
    {id:"p34",name:"임고면 선원리",level:"리동",kind:"dmg",lon:128.97456,lat:36.04255,recs:[{ev:"2025.7.16.~20. 호우",st:"화북",v3:35.5,v12:68.5,vt:194.5,dates:["07.19"],n119:0}]},
    {id:"p35",name:"신녕면 매양리",level:"리동",kind:"dmg",lon:128.78178,lat:36.04146,recs:[{ev:"2024.9.19.~21. 호우",st:"신녕",v3:48,v12:112,vt:154,dates:["09.18"],n119:1}]},
    {id:"p36",name:"신녕면 왕산리",level:"리동",kind:"dmg",lon:128.78214,lat:36.04532,recs:[{ev:"2024.9.19.~21. 호우",st:"신녕",v3:48,v12:112,vt:154,dates:["09.18"],n119:1}]},
    {id:"p37",name:"고경면 창하리",level:"리동",kind:"dmg",lon:128.98245,lat:35.98514,recs:[{ev:"2024.9.19.~21. 호우",st:"영천",v3:30.8,v12:74.7,vt:127.3,dates:["09.21"],n119:0}]},
    {id:"p38",name:"화산면 당곡리",level:"리동",kind:"dmg",lon:128.86696,lat:36.02092,recs:[{ev:"2024.9.19.~21. 호우",st:"신녕",v3:48,v12:112,vt:154,dates:["09.21"],n119:0}]},
    {id:"p39",name:"화산면 연계리",level:"리동",kind:"dmg",lon:128.84572,lat:36.02202,recs:[{ev:"2024.9.19.~21. 호우",st:"신녕",v3:48,v12:112,vt:154,dates:["09.21"],n119:0}]},
    {id:"p40",name:"고경면 도암리",level:"리동",kind:"119",lon:129.00435,lat:35.99297,recs:[{ev:"2024.6.29.~7.2. 호우",st:"영천",v3:21.2,v12:35.8,vt:82.9,dates:["07.02"],n119:1}]},
    {id:"p41",name:"북안면 신촌리",level:"리동",kind:"119",lon:129.04285,lat:35.91946,recs:[{ev:"2024.6.29.~7.2. 호우",st:"영천",v3:21.2,v12:35.8,vt:82.9,dates:["07.01"],n119:1}]},
    {id:"p42",name:"신녕면 완전리",level:"리동",kind:"119",nodata:"가까운 신녕 관측소의 그 기간(2024.6.29.~7.2.) 강우 자료 없음",lon:128.79756,lat:36.03325,recs:[{ev:"2024.6.29.~7.2. 호우",st:"신녕",v3:null,v12:null,vt:null,dates:["06.30"],n119:1}]},
    {id:"p43",name:"문내동",level:"리동",kind:"dmg",nodata:"피해 등록일(2021.6.25.·2022.5.25.) 강수 0mm 또는 관측값 없음 — 호우 기간과 연결 안 됨",lon:128.93169,lat:35.97266,recs:[{ev:"호우 기간 미지정",st:"영천",v3:null,v12:null,vt:null,dates:["2021.06.25","2022.05.25"],n119:0}]},
    {id:"p44",name:"문외동",level:"리동",kind:"dmg",nodata:"피해 등록일(2021.6.25.) 강수 0mm — 호우 기간과 연결 안 됨",lon:128.93548,lat:35.97389,recs:[{ev:"호우 기간 미지정",st:"영천",v3:null,v12:null,vt:null,dates:["2021.06.25"],n119:0}]},
    {id:"p45",name:"본촌동",level:"리동",kind:"dmg",nodata:"피해 등록일(2021.6.25.) 강수 0mm — 호우 기간과 연결 안 됨",lon:128.95835,lat:35.92344,recs:[{ev:"호우 기간 미지정",st:"영천",v3:null,v12:null,vt:null,dates:["2021.06.25"],n119:0}]}
  ],
};

const SAMPLES: Record<string, RainSample> = { yeongcheon: YEONGCHEON };

/** 그 지역 샘플(없으면 막대를 띄우지 않는다) */
export const rainSampleFor = (region: string): RainSample | null => SAMPLES[region] ?? null;
