"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Advisory, DisasterType, RegionId, WeatherResponse } from "./contract/agent";
import { api, ApiError } from "./api";
import { endReason, ping, useHeartbeat } from "./heartbeat";
import type { Account } from "./config";
import { isActive, locksBase, sourceLocksBase, type JobFull, type JobSource, type JobSummary, type T3qRef } from "./jobTypes";
import { baseKey, basePilot, baseWire, defaultBase, type BaseRegion } from "./baseRegion";
import { presetCondition, wireCondition, type CondPreset } from "./library";
import { aimTargetOf } from "./aiMode";
import { defaultPeriod } from "../components/explore/period";

/** 체크 비우기 옵션 — 지난 상황 보관(D40)은 개발서버와 같게 뺐다(2026-11-19). 비우기는 늘 보관 없이 비운다.
 *  archive:false 는 자동 시연이 보내는 값(예전 호출과 맞추려고 받아 둔다 — 뜻은 같다) */
export interface CheckArchiveMeta { archive?: boolean }

/** 대화의 한 턴 — 답은 작업(jobId)의 T3Q 원응답에서 읽는다(중복 저장 없음, DB 설계 §3) */
export interface Turn {
  id: string;
  /** 접수 전(보내는 중)·접수 실패면 빈 문자열 */
  jobId: string;
  /** 보내는 중(접수 응답 대기) */
  pending?: boolean;
  /** 접수 실패 문구 — 같은 내용으로 다시 보낼 수 있게 args 를 함께 둔다 */
  error?: string;
  args?: Omit<SubmitArgs, "convId" | "turnNo">;
  q: string;
  source: JobSource;
  libraryId?: string | null;
  at: string;
  /** 브리핑 세트로 함께 보낸 묶음 */
  group?: { id: string; no: number; total: number; title: string };
  refAdv?: { type: string; level: string; area: string; issuedAt: string; scenario?: boolean };
}
export interface Conversation {
  id: string;
  title: string;
  /** 시범 지역 id(기준지역에서 끌어낸 값 — lib/baseRegion basePilot) */
  region: RegionId;
  /** 대화를 시작할 때의 기준지역 이름(R32 — 대화 이력 표시). 예전 대화에는 없다 */
  baseName?: string;
  /** 대화를 시작할 때의 기준지역 코드(가장 아래 단계, 「」 = 전국 — 대화 이력 지역 검색). 예전 대화에는 없다 */
  baseCode?: string;
  /** 사람이 제목을 고쳤는지 — 고친 제목은 상류가 준 제목(conversation_title)으로 덮지 않는다(개발서버 RecordTurn) */
  renamed?: boolean;
  /** 대화를 시작할 때의 재난유형 조건(대화 이력 표시·필터, UFR-006-001-06) */
  disasterType?: string;
  createdAt: string;
  updatedAt: string;
  turns: Turn[];
  v?: 2;
}

/** 재난상황 조건 — 사용자가 고르거나 입력한 값만 (R6) */
export interface Cond {
  /** 기준지역(R32) — 시·도 → 시·군·구 → 읍·면·동(브이월드 이름·코드 그대로). null = 전국. 바꿀 때는 setBase 로만 */
  base: BaseRegion | null;
  /** 시범 지역 id — base 에서 끌어낸 값(질문 모음·시작 화면·지도 첫 화면·대화 이력). 직접 바꾸지 않는다 */
  region: RegionId;
  disasterType?: DisasterType;
  referenceTime?: string;
  periodFrom?: string;
  periodTo?: string;
  warningKind?: string;
  warningLevel?: string;
  keywords?: string[];
  /** observedAt = 그 값을 조건 창에서 적용한 시각(ISO +09:00) — T3Q conditions[].observed_at(개발서버 67617f2). 없으면 보내는 시각 */
  conditions?: { item: string; label?: string; value: number; unit?: string; observedAt?: string }[];
}

export interface SubmitArgs {
  question: string;
  source: JobSource;
  libraryId?: string | null;
  convId?: string | null;
  turnNo?: number;
  warnings?: Record<string, unknown> | null;
  briefing?: Record<string, unknown> | null;
  quickQueryId?: string | null;
  aiMode?: Record<string, unknown> | null;
  followUp?: { jobId: string; refs?: { display_name?: string | null; entity_type?: string | null }[] } | null;
  noCache?: boolean;
  /** 질문별 조건 프리셋(질문 모음 「재난담당자의 하루」) — 이 질문 요청에만 싣는다. 세션 조건은 바꾸지 않는다 */
  cond?: CondPreset | null;
  /** 시연 고정 답 항목(질문 모음 「시연」) · 새로 받기 */
  pinId?: string | null;
  /** 시연 모드일 때만 받아 둔 답(pinId) — 아니면 실시간 */
  pinDemo?: boolean;
  pinFresh?: boolean;
  /**
   * 이 질문에만 싣는 기준지역 — 특보 상세 「이 특보로 질의」가 그 특보가 걸린 행정구역으로 묻는다(개발 서버 kjw 998facb, lib/wxAskRegion).
   * 없으면(undefined) 세션 기준지역. 세션 기준지역은 바꾸지 않는다
   */
  base?: BaseRegion | null;
  /**
   * 이 질문에 얹는 조건(특보 종류·단계 — 「이 특보로 질의」, 질문 모음은 재난상황 조건을 비움 — lib/dialogue BARE_COND). 프리셋(cond)이 없을 때 세션 조건 위에 덮는다.
   * 세션 조건은 바꾸지 않는다
   */
  condPatch?: Partial<Omit<Cond, "base" | "region">>;
  /** 고정 답을 바로 받았을 때 화면에 내보이기까지 기다리는 시간(ms) — AI 모드 점검·브리핑 시연(사용자 지시 2026-11-02). 요청에는 넣지 않는다 */
  revealMs?: number;
}

/**
 * 질의 접수 본문(POST /api/agent/jobs) — 세션 조건을 함께 싣는다. 기준지역(R32)은 가장 아래 단계 하나(코드·시·도부터 이은 이름·단계), 전국이면 null.
 * 프리셋(a.cond)이 있으면 기준지역만 세션 값, 나머지 조건은 프리셋 값만 — 세션 조건(c)은 읽기만 한다
 */
export function submitBody(c: Cond, a: SubmitArgs) {
  const { cond: preset, base, condPatch, ...rest } = a;
  delete rest.revealMs; // 화면 쪽 값 — 요청에 넣지 않는다
  const b = base !== undefined ? base : c.base;
  return { ...rest, condition: preset ? presetCondition(baseWire(b), preset) : wireCondition(baseWire(b), { ...c, ...condPatch }) };
}

interface SessionState {
  ready: boolean;
  account: Account | null;
  /** force = 다른 곳의 접속을 끊고 들어간다(SCR-UNE-101003). 다른 곳에서 접속 중이면 409 AUTH_SESSION_EXISTS 로 되묻는다 */
  /** 로그인한 계정을 돌려준다 — 첫 로그인(mustChangePw)이면 화면이 /password 로 보낸다(개발서버 LoginPage) */
  login: (id: string, password: string, force?: boolean) => Promise<Account>;
  logout: () => Promise<void>;
  sessionExpired: boolean;
  /** 이 접속이 끝나는 시각(epoch ms) — 로그인·[시간 연장]부터 240분(개발서버 AuthProvider expiresAt — R57). 사용자 메뉴 「로그아웃까지 남은 시간」 */
  expiresAt: number | null;
  /** [시간 연장] — 수명을 지금부터 다시 센다(개발서버 renew). 성공하면 true */
  renew: () => Promise<boolean>;
  /** 다른 곳에서 같은 계정으로 로그인해 이 접속이 끊겼다(SCR-UNE-101004) */
  sessionTaken: boolean;
  cond: Cond;
  /** 기준지역 밖의 조건(재난유형·기준시각·상황 상세정보) */
  setCond: (c: Partial<Omit<Cond, "base" | "region">>) => void;
  /** 기준지역 바꾸기 — 답변 중에도 바꾼다(R62 — 늘 true). 바꾸면 특보 참조를 뗀다. AI 모드는 전국으로 바꿀 때만 끄고, 그 밖에는 켠 채 새 지역으로 점검한다(개발서버 f8956b7) */
  setBase: (b: BaseRegion | null) => boolean;
  /**
   * 이 계정의 질의·응답이 진행 중(보내는 중이거나 작업이 대기·제출·답변 생성 중). 기준지역 잠금에는 이제 쓰지 않는다(R62).
   * AI 모드 점검(AI_MODE)은 세지 않는다(R44 — jobTypes locksBase · sourceLocksBase)
   */
  asking: boolean;
  weather: WeatherResponse | null;
  reloadWeather: () => void;
  convs: Conversation[];
  /** 대화 이력을 서버에서 불러오지 못함(개발서버 ConversationListPage 「대화 이력을 불러오지 못했습니다.」, R60) */
  convsFailed: boolean;
  /** 대화 이력을 불러오는 중(개발서버 ConversationListPage 「대화 이력을 불러오는 중입니다.」) */
  convsLoading: boolean;
  saveConv: (c: Conversation) => void;
  /** 고른 대화를 지운다 — 서버가 지운 건수. 못 지우면 거절(화면은 목록을 그대로 둔다) */
  deleteConvs: (ids: string[]) => Promise<number>;
  checks: Record<string, boolean>;
  checkInfo: Record<string, { by: string; at: string }>;
  toggleCheck: (k: string) => void;
  resetChecks: (prefix?: string, meta?: CheckArchiveMeta) => Promise<number>;
  /** where = header 면 헤더 아래 가운데(「새 대화를 시작했습니다」), 없으면 화면 아래 가운데 */
  toast: (m: string, where?: "header") => void;
  toastMsg: string | null;
  toastAt: "header" | "bottom";
  /** AI 모드 켜짐 — 이 화면의 것(적어 두지 않음 — R52). 전국으로 바꾸면 꺼진다 */
  aimOn: boolean;
  setAimOn: (v: boolean) => void;
  wxRef: Advisory | null;
  setWxRef: (a: Advisory | null) => void;
  /** 질문 큐 (R2) */
  jobs: Record<string, JobSummary>;
  jobOrder: string[];
  medianMs: number | null;
  submit: (a: SubmitArgs) => Promise<JobSummary>;
  cancel: (jobId: string) => Promise<void>;
  /** 완료 작업의 원응답(raw·preview·geo) — 한 번 받으면 기억 */
  full: Record<string, JobFull>;
  loadFull: (jobId: string) => Promise<JobFull | null>;
  watch: (jobId: string) => void;
  t3qOk: boolean | null;
  /** 스트리밍 중인 답(T3Q v0.4 STREAM) — 받은 글 조각을 그대로 이은 것·진행 단계·답변 대상. 끝나면 저장된 원응답으로 바뀐다 */
  live: Record<string, LiveAnswer>;
}

export interface LiveAnswer {
  text: string;
  /** progress 의 message 그대로 */
  stage: string | null;
  refs: T3qRef[];
}

const Ctx = createContext<SessionState | null>(null);
/** 화면 쪽 특보 조회 실패(fetch 실패·2xx 아님·계정 다름)로 만든 응답 — 서버가 답한 조회 실패와 가른다(참조 특보 떼기) */
const LOCAL_WX_FAIL = new WeakSet<WeatherResponse>();
/** 서버에 닿지 못해 화면이 만든 조회 실패인가 — AI 모드 1분 확인은 이때 들고 있던 확인을 버린다(개발서버 useAiMode catch → setLive(null)) */
export const isLocalWxFail = (w: WeatherResponse | null | undefined) => !!w && LOCAL_WX_FAIL.has(w);
/** AI 모드 켬/끔 기록의 지역 — 실제로 점검하는 지역(기준지역이 점검 대상에 없으면 그 시·도 — 개발서버 aiTarget). 전국이면 빈 글자 */
const aimRegionOf = (b: BaseRegion | null | undefined) => aimTargetOf(b)?.code ?? baseKey(b);
/** 로그인·세션 복원 때의 조건 — 기준지역은 계정 기본(지자체 = 자기 지역, 그 밖 = 전국), 발생기간은 최근 한 달(개발서버 defaultConditions), 나머지는 비움 */
const condFor = (acc: Account): Cond => {
  const base = defaultBase(acc);
  const { from, to } = defaultPeriod();
  return { base, region: basePilot(base), periodFrom: from.toISOString(), periodTo: to.toISOString() };
};
/** 받은 끝나는 시각(ISO) → epoch ms. 알아볼 수 없으면 null(남은 시간을 그리지 않음) */
const msOf = (iso: string | null | undefined): number | null => {
  const t = iso ? new Date(iso).getTime() : NaN;
  return Number.isFinite(t) ? t : null;
};
/**
 * AI 모드 켬/끔을 서버 기록에 남긴다(FUN-UFR-907002, 개발서버 aiModeApi.switched) — 기록일 뿐이라 실패해도 화면은 아무 일도 하지 않는다.
 * region = 기준지역의 가장 아래 단계 행정구역 코드(전국이면 빈 글자 → 서버가 「-」)
 */
export function logAimSwitch(on: boolean, region: string) {
  void api("/api/ai-mode/switch", { method: "POST", json: { on, region } }).catch(() => undefined);
}
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [account, setAccount] = useState<Account | null>(null);
  const [sessionExpired, setExpired] = useState(false);
  const [sessionTaken, setTaken] = useState(false);
  const [expiresAt, setExpiresAtS] = useState<number | null>(null);
  const [cond, setCondS] = useState<Cond>({ base: null, region: "national" });
  const [weather, setWeather] = useState<WeatherResponse | null>(null);
  const [convs, setConvs] = useState<Conversation[]>([]);
  const [convsFailed, setConvsFailed] = useState(false);
  const [convsLoading, setConvsLoading] = useState(true);
  const [checkInfo, setCheckInfo] = useState<Record<string, { by: string; at: string }>>({});
  const checks = useMemo(() => Object.fromEntries(Object.keys(checkInfo).map((k) => [k, true])), [checkInfo]);
  const [toastMsg, setToast] = useState<string | null>(null);
  const [toastAt, setToastAt] = useState<"header" | "bottom">("bottom");
  const [wxTick, setWxTick] = useState(0);
  const [aimOn, setAimOnS] = useState(false);
  const [wxRef, setWxRef] = useState<Advisory | null>(null);
  const [jobs, setJobs] = useState<Record<string, JobSummary>>({});
  const [jobOrder, setJobOrder] = useState<string[]>([]);
  const [medianMs, setMedian] = useState<number | null>(null);
  const [full, setFull] = useState<Record<string, JobFull>>({});
  const [t3qOk, setT3qOk] = useState<boolean | null>(null);
  const [live, setLive] = useState<Record<string, LiveAnswer>>({});
  const liveRef = useRef<Record<string, LiveAnswer>>({});
  const liveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 스트림으로 받기로 한 작업(접수 때 stream) · 지금 스트림을 읽고 있는 작업 — 줄에서 기다리다 차례가 오면 폴링마다 스트림을 다시 연다(FUN-UFR-301008) */
  const streamWanted = useRef(new Set<string>());
  const streaming = useRef(new Set<string>());
  /** [중단]을 보내는 중인 작업 */
  const cancelling = useRef(new Set<string>());
  /** 접수 응답을 기다리는 질문 수(보내는 중인 턴 — AI 모드 점검 접수는 세지 않음, R44) — 화면용 값과 바로 읽는 값 */
  const [sending, setSending] = useState(0);
  const sendingRef = useRef(0);
  const jobsRef = useRef(jobs);
  jobsRef.current = jobs;
  const asking = sending > 0 || Object.values(jobs).some(locksBase);
  const accountRef = useRef(account);
  accountRef.current = account;
  const aimOnRef = useRef(aimOn);
  aimOnRef.current = aimOn;
  /** 서버 기록(FUN-UFR-907002)에 마지막으로 알린 AI 모드 켬/끔과 그 지역 — 같은 상태를 다시 알리지 않는다(개발서버 useAiMode loggedOnRef · loggedRegionRef) */
  const aimLoggedRef = useRef(false);
  const aimLoggedRegionRef = useRef("");
  const condRef = useRef(cond);
  condRef.current = cond;

  const toast = useCallback((m: string, where?: "header") => {
    setToastAt(where ?? "bottom");
    setToast(m);
    window.setTimeout(() => setToast(null), 3000);
  }, []);

  /**
   * AI 모드 켜짐은 이 화면의 것 — 사람마다 따로 켠다(R47). 적어 두지 않아 새로 고치면 꺼진 채로 시작한다(개발서버 useAiMode, R52).
   * 점검은 서버(lib/server/aiMode)가 지역·사람 단위로 돌고, 화면은 켜 둔 동안 그 결과를 읽는다
   */
  const setAimOn = useCallback((v: boolean) => {
    aimOnRef.current = v;
    setAimOnS(v);
    // 켬/끔 기록(FUN-UFR-907002, 개발서버 useAiMode) — 같은 상태는 다시 알리지 않는다. 지역 = 점검하는 지역(켤 때 정한 것으로 끈다)
    if (aimLoggedRef.current !== v) {
      aimLoggedRef.current = v;
      const region = v ? aimRegionOf(condRef.current.base) : aimLoggedRegionRef.current;
      aimLoggedRegionRef.current = v ? region : "";
      logAimSwitch(v, region);
    }
    if (v) setWxRef(null);
  }, []);

  // 세션 확인 — 쿠키 세션(서버)이 정본
  useEffect(() => {
    api<{ account: Account; expiresAt?: string }>("/api/auth/me")
      .then((r) => {
        setAccount(r.account);
        setExpiresAtS(msOf(r.expiresAt));
        setCondS(condFor(r.account));
      })
      .catch(() => setAccount(null))
      .finally(() => setReady(true));
    // 끊긴 까닭을 서버에 한 번 묻는다 — 다른 곳의 로그인(101004)과 시간 만료를 가른다(개발서버 x-auth-error)
    const onExpired = () => {
      endReason().then((r) => (r === "taken" ? setTaken(true) : setExpired(true)));
    };
    window.addEventListener("sa:session-expired", onExpired);
    return () => window.removeEventListener("sa:session-expired", onExpired);
  }, []);

  const login = useCallback(async (id: string, password: string, force = false) => {
    const r = await api<{ account: Account; expiresAt?: string }>("/api/auth/login", { method: "POST", json: { id, password, force } });
    setAccount(r.account);
    setExpiresAtS(msOf(r.expiresAt));
    setExpired(false);
    setTaken(false);
    setCondS(condFor(r.account));
    setAimOnS(false);
    aimLoggedRef.current = false;
    aimLoggedRegionRef.current = "";
    return r.account;
  }, []);

  const logout = useCallback(async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    setAccount(null);
    setExpiresAtS(null);
    setAimOnS(false);
    // 로그아웃은 화면을 떠나는 것 — 개발서버처럼 「끔」으로 기록하지 않는다
    aimLoggedRef.current = false;
    aimLoggedRegionRef.current = "";
    setWeather(null);
    setWxRef(null);
    setJobs({});
    setJobOrder([]);
    setFull({});
  }, []);

  useHeartbeat(!!account && !sessionExpired && !sessionTaken, () => setTaken(true), () => setExpired(true), (iso) => setExpiresAtS(msOf(iso)));

  // [시간 연장](개발서버 renew → /auth/refresh?extend=true) — 이미 끝난 접속이면 만료로
  const renew = useCallback(async () => {
    try {
      const r = await api<{ expiresAt: string }>("/api/auth/extend", { method: "POST" });
      setExpiresAtS(msOf(r.expiresAt));
      return true;
    } catch {
      const why = await endReason();
      if (why === "taken") setTaken(true);
      else setExpired(true);
      return false;
    }
  }, []);

  /*
    남은 시간이 다하면 그 자리에서 서버에 묻는다 — 두드림(20초)을 기다리지 않는다. 끝내는 판정은 서버가 한다(개발서버 AuthProvider·JwtBearer OnTokenValidated):
    다른 창에서 [시간 연장]을 눌렀으면 살아 있다는 답과 새 시각이 오고, 아니면 만료로 로그인 화면(/login?expired=1)
  */
  useEffect(() => {
    if (!account || expiresAt === null || sessionExpired || sessionTaken) return;
    const t = window.setTimeout(() => {
      void ping().then((r) => {
        if (r.reason === "taken") setTaken(true);
        else if (r.reason === "expired") setExpired(true);
        else if (r.reason === "ok" && r.expiresAt) setExpiresAtS(msOf(r.expiresAt));
      });
    }, Math.max(0, expiresAt - Date.now()) + 1000);
    return () => window.clearTimeout(t);
  }, [account, expiresAt, sessionExpired, sessionTaken]);

  // 대화 이력 (서버 저장, 새 형식 v2 만)
  useEffect(() => {
    setConvsFailed(false);
    if (!account) {
      setConvsLoading(false);
      return setConvs([]);
    }
    setConvsLoading(true);
    api<Conversation[]>("/api/conversations")
      .then(setConvs)
      .catch(() => {
        setConvs([]);
        setConvsFailed(true);
      })
      .finally(() => setConvsLoading(false));
  }, [account]);

  // 기상특보 — 기상청 실시간(시연 시나리오를 켠 시연 계정은 시나리오 특보만 — 서버가 정함, R45), 60초마다. 2xx 가 아니면(세션 끊김 401 등) 오류 본문을 특보로 두지 않고 조회 실패로 — 401 은 세션 만료도 알린다(api() 와 같게).
  // 응답 계정이 이 화면 계정과 다르면(같은 브라우저 다른 창에서 다른 계정으로 로그인해 쿠키가 바뀜) 특보를 버리고 세션 만료로 — 시연 시나리오 특보(R43)가 다른 계정 화면에 보이지 않게
  useEffect(() => {
    if (!account) return;
    let alive = true;
    const failed = (): WeatherResponse => {
      const w: WeatherResponse = { mode: "live", status: { ok: false, fetchedAt: new Date().toISOString(), message: "기상특보 조회 실패" }, advisories: [], preliminary: [] };
      LOCAL_WX_FAIL.add(w);
      return w;
    };
    const load = () =>
      fetch("/api/weather")
        .then((r) => {
          if (r.status === 401) window.dispatchEvent(new Event("sa:session-expired"));
          return r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`));
        })
        .then((j: WeatherResponse) => {
          if (!alive) return;
          if (j.accountId && j.accountId !== account.id) {
            window.dispatchEvent(new Event("sa:session-expired"));
            return setWeather(failed());
          }
          setWeather(j);
        })
        .catch(() => alive && setWeather(failed()));
    load();
    const t = setInterval(load, 60_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [account, wxTick]);

  // [특보로 질문] 참조 특보가 특보 목록에서 사라지면(해제 · 시연 시나리오 끔·끝나는 시각 지남) 뗀다 — 「참조 중」 표지가 남지 않게.
  // 기상청 조회 실패로 목록이 비었을 때는 기상청 특보 참조를 그대로 둔다(보낼 때 다시 확인 — explore askText).
  // 시나리오 특보는 끊긴 응답(R45 — 늘 ok)에만 있으므로, 서버가 답한 조회 실패(끊지 않는 응답)면 시나리오가 꺼진 것이라 떼고, 화면 쪽 조회 실패(LOCAL_WX_FAIL)면 모르니 그대로 둔다
  useEffect(() => {
    if (!wxRef || !weather) return;
    if (!weather.status.ok && (!wxRef.scenario || LOCAL_WX_FAIL.has(weather))) return;
    if (weather.advisories.some((a) => a.id === wxRef.id && a.status !== "해제")) return;
    setWxRef(null);
    // 시나리오 특보는 해제가 아니라 끔·끝나는 시각 지남, 끊긴 계정(R45)의 기상청 특보 참조는 끊김으로 떨어진다
    toast(
      wxRef.scenario
        ? "시연 시나리오 특보가 끝나 특보 참조를 뗐습니다."
        : weather.realtimeCut
          ? "기상청 실시간 특보를 끊어 특보 참조를 뗐습니다."
          : "참조한 특보가 해제되어 특보 참조를 뗐습니다.",
    );
  }, [weather, wxRef, toast]);

  // T3Q 연결 상태 (30초)
  useEffect(() => {
    if (!account) return;
    // 연속 두 번 실패해야 끊김(T3Q 가 느려 점검이 가끔 늦는 동안 띠가 깜빡이지 않게 — 2026-11-02)
    let fails = 0;
    const set = (ok: boolean) => {
      fails = ok ? 0 : fails + 1;
      if (ok || fails >= 2) setT3qOk(ok);
    };
    const load = () => fetch("/api/t3q/health").then((r) => r.json()).then((j: { ok: boolean }) => set(j.ok)).catch(() => set(false));
    load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [account]);

  const setCond = useCallback((c: Partial<Omit<Cond, "base" | "region">>) => setCondS((p) => ({ ...p, ...c })), []);
  const setBase = useCallback((b: BaseRegion | null) => {
    // 답변 중에도 바꿀 수 있다(개발서버 352a97c FUN-UFR-101002 — R62, 전 R32·R44 잠금 없앰). 이미 보낸 질문은 보낼 때의 기준지역으로 그대로 처리된다
    setCondS((p) => ({ ...p, base: b, region: basePilot(b) }));
    setWxRef(null);
    // 기준지역을 바꿔도 AI 모드는 켜 둔 채 새 지역으로 바로 점검한다 — 전국만 끈다(개발서버 f8956b7 · 화면설계서 v1.6 SCR-UNE-202001 ①-⑦, FUN-UFR-201002).
    // 앞 지역 점검 결과는 화면(useAiMode)이 버린다. 서버 점검은 사람 화면과 무관하게 끝까지 돌고 기록만 남는다(R52)
    if (!b) {
      // 전국으로 바꿔 저절로 꺼지는 것도 「끔」 — 켤 때 알린 지역으로 기록(FUN-UFR-907002, 개발서버 useAiMode)
      if (aimLoggedRef.current) {
        aimLoggedRef.current = false;
        logAimSwitch(false, aimLoggedRegionRef.current);
        aimLoggedRegionRef.current = "";
      }
      if (aimOnRef.current) {
        aimOnRef.current = false;
        setAimOnS(false);
      }
    } else if (aimLoggedRef.current) {
      // 켠 채 점검 지역이 옮겨 갔으면 기록에도 「앞 지역 끔 · 새 지역 켬」(개발서버 useAiMode aiTarget 효과)
      const next = aimRegionOf(b);
      if (next !== aimLoggedRegionRef.current) {
        logAimSwitch(false, aimLoggedRegionRef.current);
        logAimSwitch(true, next);
        aimLoggedRegionRef.current = next;
      }
    }
    return true;
  }, []);

  const saveConv = useCallback(
    (c: Conversation) => {
      const v = { ...c, v: 2 as const };
      setConvs((prev) => [v, ...prev.filter((x) => x.id !== c.id)].slice(0, 60));
      if (account) api("/api/conversations", { method: "PUT", json: { convs: [v] } }).catch(() => toast("대화 이력을 서버에 저장하지 못했습니다."));
    },
    [account, toast],
  );
  const deleteConvs = useCallback(
    async (ids: string[]) => {
      const r = await api<{ deleted: number }>("/api/conversations", { method: "DELETE", json: { ids } });
      setConvs((prev) => prev.filter((x) => !ids.includes(x.id)));
      return r.deleted;
    },
    [],
  );

  // 체크 — 서버(기관 공용), 20초마다
  useEffect(() => {
    if (!account) return setCheckInfo({});
    const load = () => api<Record<string, { by: string; at: string }>>("/api/checks").then(setCheckInfo).catch(() => {});
    load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [account]);
  const toggleCheck = useCallback(
    (k: string) => {
      const done = !checkInfo[k];
      const before = checkInfo;
      setCheckInfo((p) => {
        const n = { ...p };
        if (done) n[k] = { by: account?.name ?? "", at: new Date().toISOString() };
        else delete n[k];
        return n;
      });
      api<Record<string, { by: string; at: string }>>("/api/checks", { method: "POST", json: { key: k, done } })
        .then(setCheckInfo)
        // 서버가 받지 않았으면 누른 것을 되돌린다(개발서버 useManual toggleCheck, R60)
        .catch(() => {
          setCheckInfo(before);
          toast("체크를 저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요.");
        });
    },
    [account, checkInfo, toast],
  );
  const resetChecks = useCallback(async (prefix?: string, meta?: CheckArchiveMeta) => {
    const r = await api<{ cleared: number }>("/api/checks", { method: "DELETE", json: { prefix, ...meta } });
    setCheckInfo(await api<Record<string, { by: string; at: string }>>("/api/checks"));
    return r.cleared;
  }, []);

  // ── 질문 큐 (R1·R2) ──
  const putJob = useCallback((j0: JobSummary) => {
    // [중단]을 보내는 사이에 온 폴링 응답이 화면의 중단 표시를 지우지 않게(취소 응답이 오면 그것을 따른다)
    const j = cancelling.current.has(j0.id) && isActive(j0.state) && !j0.cancel_requested_at ? { ...j0, cancel_requested_at: jobsRef.current[j0.id]?.cancel_requested_at ?? null } : j0;
    // 바로 읽는 값도 함께(화면을 다시 그리기 전에 기준지역 변경을 막을 수 있게 — setBase)
    jobsRef.current = { ...jobsRef.current, [j.id]: { ...jobsRef.current[j.id], ...j } };
    setJobs((p) => ({ ...p, [j.id]: { ...p[j.id], ...j } }));
    setJobOrder((o) => (o.includes(j.id) ? o : [j.id, ...o]));
  }, []);

  // 로그인 직후 — 최근 작업으로 큐 복원(새로고침·다른 기기)
  useEffect(() => {
    if (!account) return;
    api<{ jobs: JobSummary[]; medianMs: number | null }>("/api/agent/jobs?limit=40")
      .then((r) => {
        setJobs(Object.fromEntries(r.jobs.map((j) => [j.id, j])));
        setJobOrder(r.jobs.map((j) => j.id));
        setMedian(r.medianMs);
      })
      .catch(() => {});
  }, [account]);

  // 진행 중 작업 폴링 — 3초, 5분 지나면 6초 (R1). 앞선 조회가 아직 안 끝난 작업은 건너뛴다(조회가 쌓이지 않게)
  const inflight = useRef(new Set<string>());
  useEffect(() => {
    if (!account) return;
    let stop = false;
    const tick = async () => {
      // 줄에서 기다리던 스트림 작업 — 자리가 났는지 스트림을 다시 열어 본다(서버가 보낸 순서대로만 자리를 준다). 줄을 떠난 작업은 잊는다
      for (const id of [...streamWanted.current]) {
        const j = jobsRef.current[id];
        if (!j || j.state !== "QUEUED" || j.cancel_requested_at) streamWanted.current.delete(id);
        else if (!streaming.current.has(id)) void openStreamRef.current?.(id);
      }
      const act = Object.values(jobsRef.current).filter((j) => isActive(j.state) && !inflight.current.has(j.id));
      await Promise.all(
        act
          .filter((j) => Date.now() - new Date(j.created_at).getTime() < 5 * 60_000 || Math.floor(Date.now() / 3000) % 2 === 0)
          .map((j) => {
            inflight.current.add(j.id);
            return api<{ job: JobSummary }>(`/api/agent/jobs/${j.id}`)
              .then((r) => {
                if (!stop) putJob(r.job);
              })
              .catch((e) => {
                if (e instanceof ApiError && e.status === 404) setJobs((p) => ({ ...p, [j.id]: { ...p[j.id], state: "LOST" } }));
              })
              .finally(() => inflight.current.delete(j.id));
          }),
      );
    };
    const t = setInterval(tick, 3000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [account, putJob]);

  /** 스트림 받기 — 글 조각은 0.15초마다 모아 화면에 반영. 실패·끊김은 조용히 넘긴다(폴링이 같은 작업을 이어 받음) */
  const flushLive = useCallback(() => {
    if (liveTimer.current) return;
    liveTimer.current = setTimeout(() => {
      liveTimer.current = null;
      setLive({ ...liveRef.current });
    }, 150);
  }, []);
  const openStream = useCallback(
    async (jobId: string) => {
      if (streaming.current.has(jobId)) return;
      streaming.current.add(jobId);
      try {
        const r = await fetch(`/api/agent/jobs/${jobId}/stream`, { cache: "no-store" });
        if (r.status !== 200 || !r.body) return;
        streamWanted.current.delete(jobId);
        liveRef.current = { ...liveRef.current, [jobId]: { text: "", stage: null, refs: [] } };
        flushLive();
        const reader = r.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        let finalSeen = false;
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let cut: number;
          while ((cut = buf.indexOf("\n\n")) >= 0) {
            const block = buf.slice(0, cut);
            buf = buf.slice(cut + 2);
            let ev = "message";
            let data = "";
            for (const line of block.split("\n")) {
              if (line.startsWith("event:")) ev = line.slice(6).trim();
              else if (line.startsWith("data:")) data += (data ? "\n" : "") + line.slice(5).replace(/^ /, "");
            }
            const cur = liveRef.current[jobId] ?? { text: "", stage: null, refs: [] };
            let d: Record<string, unknown> = {};
            try {
              d = JSON.parse(data || "{}");
            } catch {
              /* 무시 */
            }
            if (ev === "token" && typeof d.delta === "string") liveRef.current[jobId] = { ...cur, text: cur.text + d.delta };
            else if (ev === "reset") liveRef.current[jobId] = { ...cur, text: "" };
            else if (ev === "progress" && typeof d.message === "string") liveRef.current[jobId] = { ...cur, stage: d.message };
            else if (ev === "meta") putJob({ ...jobsRef.current[jobId], state: "RUNNING" });
            else if (ev === "refs" && Array.isArray(d.refs)) {
              const have = new Set(cur.refs.map((x) => x.ref));
              liveRef.current[jobId] = { ...cur, refs: [...cur.refs, ...(d.refs as T3qRef[]).filter((x) => !have.has(x.ref))] };
            } else if (ev === "final") finalSeen = true;
            flushLive();
          }
        }
        if (finalSeen) {
          const j = await api<{ job: JobSummary }>(`/api/agent/jobs/${jobId}`);
          putJob(j.job);
        }
      } catch {
        /* 폴링이 이어 받는다 */
      } finally {
        streaming.current.delete(jobId);
      }
    },
    [flushLive, putJob],
  );
  const openStreamRef = useRef(openStream);
  openStreamRef.current = openStream;

  const submit = useCallback(
    async (a: SubmitArgs) => {
      const c = cond;
      // AI 모드 점검 접수는 보내는 중으로 세지 않는다 — 기준지역을 잠그지 않음(R44)
      const lock = sourceLocksBase(a.source);
      if (lock) {
        sendingRef.current += 1;
        setSending(sendingRef.current);
      }
      try {
        // AI 모드 점검·시연 고정 질문(pinId)은 스트리밍하지 않고 기존 ASYNC 그대로(개발서버 b818af0)
        const stream = a.source !== "AI_MODE" && !a.pinId;
        const r = await api<{ job: JobSummary }>("/api/agent/jobs", { method: "POST", json: { ...submitBody(c, a), stream } });
        if (a.revealMs && a.pinId && r.job.cached_from && r.job.state === "DONE") await new Promise((ok) => setTimeout(ok, a.revealMs));
        putJob(r.job);
        if (stream && r.job.state === "QUEUED") {
          streamWanted.current.add(r.job.id);
          void openStream(r.job.id);
        }
        return r.job;
      } finally {
        if (lock) {
          sendingRef.current -= 1;
          setSending(sendingRef.current);
        }
      }
    },
    [cond, putJob, openStream],
  );

  /**
   * [중단](FUN-UFR-301009) — 누르는 즉시 중단으로 보인다(개발서버 cancelTurn 처럼 화면이 먼저). 서버가 상류의 끝을 받아 닫는다.
   * 늦은 취소(이미 답을 만든 질의)면 서버가 표시를 지워 돌려주고 답이 그 자리에 선다. 보내지 못하면 표시를 되돌린다
   */
  const cancel = useCallback(
    async (jobId: string) => {
      const before = jobsRef.current[jobId];
      if (before && isActive(before.state)) putJob({ ...before, cancel_requested_at: before.cancel_requested_at ?? new Date().toISOString() });
      streamWanted.current.delete(jobId);
      cancelling.current.add(jobId);
      try {
        const r = await api<{ job: JobSummary }>(`/api/agent/jobs/${jobId}/cancel`, { method: "POST" });
        cancelling.current.delete(jobId);
        putJob(r.job);
      } catch (e) {
        cancelling.current.delete(jobId);
        const now = jobsRef.current[jobId];
        if (before && now && isActive(now.state)) putJob({ ...now, cancel_requested_at: before.cancel_requested_at ?? null });
        throw e;
      }
    },
    [putJob],
  );

  const fullRef = useRef(full);
  fullRef.current = full;
  // 답이 끝난 직후 서버가 지도 도형(EXT-01)을 받아 저장하기 전에 가져가면 geo 가 비어 지도가 「위치를 불러오지 못했습니다」로 굳는다(2026-11-19 운영) —
  // 도형을 받을 대상이 있는데 geo 가 없으면 기억하지 않고 잠시 뒤 다시 받는다(최대 6번)
  const geoTries = useRef<Record<string, number>>({});
  const geoPending = (j: JobFull) =>
    j.state === "DONE" && j.geo == null && ((j.raw?.result as { refs?: { map?: { value?: unknown } }[] } | undefined)?.refs ?? []).some((x) => x.map?.value);
  const loadFull = useCallback(async (jobId: string): Promise<JobFull | null> => {
    const have = fullRef.current[jobId];
    if (have && !isActive(have.state) && (have.raw || have.state !== "DONE") && !geoPending(have)) return have;
    try {
      const r = await api<{ job: JobFull }>(`/api/agent/jobs/${jobId}?full=1`);
      setFull((p) => ({ ...p, [jobId]: r.job }));
      putJob(r.job);
      if (geoPending(r.job)) {
        const n = (geoTries.current[jobId] ?? 0) + 1;
        geoTries.current[jobId] = n;
        if (n <= 6) setTimeout(() => void loadFull(jobId), n * 1500);
      }
      return r.job;
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [putJob]);

  /** 대화에 있는 작업을 큐에 올려 상태를 따라가게 함(이력에서 연 대화 등) */
  const watch = useCallback(
    (jobId: string) => {
      if (jobsRef.current[jobId]) return;
      api<{ job: JobSummary }>(`/api/agent/jobs/${jobId}`).then((r) => putJob(r.job)).catch(() => {});
    },
    [putJob],
  );

  const value = useMemo<SessionState>(
    () => ({
      ready, account, login, logout, sessionExpired, expiresAt, renew, sessionTaken, cond, setCond, setBase, asking, weather,
      reloadWeather: () => setWxTick((t) => t + 1),
      convs, convsFailed, convsLoading, saveConv, deleteConvs, checks, checkInfo, toggleCheck, resetChecks, toast, toastMsg, toastAt, aimOn, setAimOn, wxRef, setWxRef,
      jobs, jobOrder, medianMs, submit, cancel, full, loadFull, watch, t3qOk, live,
    }),
    [ready, account, login, logout, sessionExpired, expiresAt, renew, sessionTaken, cond, setCond, setBase, asking, weather, convs, convsFailed, convsLoading, saveConv, deleteConvs, checks, checkInfo, toggleCheck, resetChecks, toast, toastMsg, toastAt, aimOn, setAimOn, wxRef, setWxRef, jobs, jobOrder, medianMs, submit, cancel, full, loadFull, watch, t3qOk, live],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error("SessionProvider 누락");
  return v;
}

export const uid = (p = "") => p + Math.random().toString(36).slice(2, 10);

/** 연계 추적로그 — 운영관리 */
export interface TraceRow { at: string; account: string; api: string; intent: string; status: string; ms: number; q: string; requestId: string; datasets: string[] }
export async function readTrace(): Promise<TraceRow[]> {
  try {
    return await api<TraceRow[]>("/api/trace");
  } catch {
    return [];
  }
}
