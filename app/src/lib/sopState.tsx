"use client";
/**
 * 대응절차 화면 상태 — 단계 바(AppShell)와 우측 「대응절차」 탭(탐색 화면)이 함께 쓴다.
 *  · 계정의 관할 지역 매뉴얼만 (개발서버 useManual — 관할 지역이 없는 전국 계정은 NO_REGION)
 *  · 불러오기 실패 문구 세 갈래(개발서버 sopState failMsg): NO_REGION 「관할 지역이 없는 계정이라 대응절차가 없습니다.」,
 *    NOT_BUILT 「{지역}의 행동매뉴얼은 아직 준비되지 않았습니다.」, 그 밖은 서버 문구(없으면 「대응절차를 불러오지 못했습니다.」)
 *    특보 줄 [대응절차]로 패널을 열면 매뉴얼이 없는 계정에도 이 문구가 보인다
 *  · 단계 = 사용자가 고른 단계, 없으면 1단계 (특보 연동 추천은 2026-11-03 사용자 지시로 뺌)
 *  · 체크 = 세션 checks (기관 공용 서버 저장, D39)
 *  · 수정본 = 담당자가 매뉴얼 개정을 반영해 고친 내용 (기관·매뉴얼별 서버 저장 D39 — scope org:지역, key sopEdits:매뉴얼ID, 판 rev 로 충돌 확인. 원문 추출본은 그대로).
 *    판이 겹치면 서버 것 위에 내 수정을 다시 얹어 저절로 저장하고, 10초마다·탭이 다시 보일 때 다시 받는다(개발서버 c0a56c1)
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "./session";
import { REGIONS } from "./config";
import { api, ApiError } from "./api";
import { applyEdits, emptyEdits, type SopEdits, type SopManual, type SopStep } from "./sop";
import { commitEdits, EDITS_REFRESH_MS, type EditsApi, type EditsState } from "./editsSync";

export type SopScope = "mine" | "all";

interface SopState {
  enabled: boolean;
  /** 수정본을 적용한 매뉴얼 (화면 기준) */
  manual: SopManual | null;
  /** 원문 추출본 (매뉴얼 PDF에서 뽑은 그대로) */
  base: SopManual | null;
  /** 편집 화면용 — 지운 조치·임무도 표시 */
  editView: SopManual | null;
  edits: SopEdits | null;
  /** 담당자 수정 — 자기 지역 지자체 계정 */
  canEdit: boolean;
  editing: boolean;
  setEditing: (v: boolean) => void;
  /** 수정 반영 + 이력 남김 (what = 이력에 남길 한 줄) */
  saveEdits: (fn: (e: SopEdits) => SopEdits | void, what: string) => void;
  /** 가져온 수정본으로 바꿈 (다른 PC·담당자에게서 받은 파일) */
  replaceEdits: (e: SopEdits | null, what: string) => void;
  /** 매뉴얼을 보일 수 없음(관할 지역 없음·미구축·불러오기 실패) — 문구는 failMsg */
  failed: boolean;
  failMsg: string;
  step: SopStep;
  /** 사용자가 추천과 다른 단계를 직접 골랐는지 */
  picked: boolean;
  setStep: (s: SopStep | null) => void;
  scope: SopScope;
  setScope: (s: SopScope) => void;
  /** 단계 바 → 우측 탭 열기 요청 (focus = 펼쳐 보일 조치 id) */
  openReq: { n: number; focus?: string } | null;
  requestOpen: (focus?: string) => void;
  clearOpen: () => void;
}

const Ctx = createContext<SopState | null>(null);
const cache = new Map<string, SopManual>();
const LS = {
  get<T>(k: string, d: T): T {
    try {
      const v = localStorage.getItem(k);
      return v ? (JSON.parse(v) as T) : d;
    } catch {
      return d;
    }
  },
  set(k: string, v: unknown) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {}
  },
};

export function SopProvider({ children }: { children: React.ReactNode }) {
  const { account, toast } = useSession();
  // 관할 지역 — 전국 계정(중앙정부·운영자)은 없다(개발서버 NO_REGION)
  const region = account && account.region !== "national" ? account.region : null;
  const [base, setBase] = useState<SopManual | null>(null);
  const [edits, setEditsS] = useState<SopEdits | null>(null);
  const [editing, setEditing] = useState(false);
  /** 매뉴얼을 못 보이는 까닭 — null 이면 불러오는 중이거나 불러옴 */
  const [fail, setFail] = useState<{ kind: "NOT_BUILT" | "FAILED"; msg?: string } | null>(null);
  const [pick, setPick] = useState<{ step: SopStep; rec: string } | null>(null);
  const [scope, setScopeS] = useState<SopScope>("mine");
  const [openReq, setOpenReq] = useState<{ n: number; focus?: string } | null>(null);

  useEffect(() => {
    setBase(null);
    setFail(null);
    setEditing(false);
    if (!region) return;
    const hit = cache.get(region);
    if (hit) return setBase(hit);
    let alive = true;
    fetch(`/api/sop?region=${region}`)
      .then(async (r) => {
        if (r.ok) return (await r.json()) as SopManual;
        // 404 = 이 지역 매뉴얼을 아직 뽑지 않음(NOT_BUILT), 그 밖은 서버 문구 그대로
        const msg = ((await r.json().catch(() => null)) as { error?: string } | null)?.error;
        throw { kind: r.status === 404 ? "NOT_BUILT" : "FAILED", msg };
      })
      .then((m: SopManual) => {
        cache.set(region, m);
        if (alive) setBase(m);
      })
      .catch((e: { kind?: "NOT_BUILT" | "FAILED"; msg?: string }) => alive && setFail({ kind: e?.kind ?? "FAILED", msg: e?.msg }));
    return () => {
      alive = false;
    };
  }, [region]);

  // 담당자 수정본 (기관·매뉴얼별, 서버) — 같은 기관 담당자와 공유. 개발서버 sopState 저장 흐름(c0a56c1 — FUN-UFR-605008):
  //  · 고친 것은 서버를 기다리지 않고 화면에 먼저 보이고, 저장은 차례대로 한 줄로 보낸다
  //  · 판이 겹치면(409) 서버 것 위에 내 수정을 다시 얹어 저절로 다시 저장한다(최대 4번 — lib/editsSync commitEdits)
  //  · 10초마다·탭이 다시 보일 때 서버 것을 다시 받아 다른 담당자의 수정을 맞춘다(저장 중이면 건너뜀)
  //  · 이 브라우저에 예전 수정본이 있고 서버에 없으면 처음 한 번 서버로 옮긴다
  const editKey = base ? `sa.sopEdits.${base.id}` : null;
  const kvScope = base ? `org:${base.region}` : null;
  const kvKey = base ? `sopEdits:${base.id}` : null;
  /** 서버가 알고 있는 수정본과 그 판 */
  const serverRef = useRef<EditsState<SopEdits>>({ revision: 0, edits: null });
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  const pendingRef = useRef(0);
  const editsRef = useRef<SopEdits | null>(null);
  editsRef.current = edits;

  const adopt = useCallback((st: EditsState<SopEdits>) => {
    serverRef.current = st;
    editsRef.current = st.edits;
    setEditsS(st.edits);
  }, []);

  const editsApi = useMemo<EditsApi<SopEdits> | null>(() => {
    if (!kvScope || !kvKey) return null;
    return {
      async save(baseRevision, value) {
        try {
          const r = await api<{ item: { rev: number } | null }>("/api/kv", { method: "PUT", json: { scope: kvScope, key: kvKey, value, rev: baseRevision } });
          return { conflict: false, current: r.item ? { revision: r.item.rev, body: value } : null };
        } catch (e) {
          if (e instanceof ApiError && e.status === 409) {
            const latest = (e.body as { latest?: { value: SopEdits; rev: number } | null } | null)?.latest ?? null;
            return { conflict: true, current: latest ? { revision: latest.rev, body: latest.value } : null };
          }
          throw e;
        }
      },
      async reset() {
        await api("/api/kv", { method: "PUT", json: { scope: kvScope, key: kvKey, value: null } });
      },
    };
  }, [kvScope, kvKey]);

  /** 서버에 지금 있는 수정본 — 없으면 null, 받지 못하면 undefined */
  const fetchEdits = useCallback(async (): Promise<{ value: SopEdits; rev: number } | null | undefined> => {
    if (!kvScope || !kvKey) return undefined;
    try {
      const kv = await api<Record<string, { value: SopEdits; rev: number }>>(`/api/kv?scope=${kvScope}`);
      return kv[kvKey] ?? null;
    } catch {
      return undefined;
    }
  }, [kvScope, kvKey]);

  /**
   * 수정을 화면에 먼저 보이고 서버에 저장한다(개발서버 enqueue). compute 는 「지금 서버에 있는 수정본」을 받아 저장할 것을 돌려준다
   * (겹치면 서버 것 위에 다시 적용한다). null 이면 수정본을 지운다
   */
  const enqueue = useCallback(
    (compute: (current: SopEdits | null) => SopEdits | null, fromLocal?: string) => {
      if (!editsApi) return;
      const shown = compute(editsRef.current);
      editsRef.current = shown;
      setEditsS(shown);
      pendingRef.current += 1;
      queueRef.current = queueRef.current
        .then(() => commitEdits(editsApi, serverRef.current, compute))
        .then((st) => {
          serverRef.current = st;
          if (fromLocal) try { localStorage.removeItem(fromLocal); } catch {}
        })
        .catch(async () => {
          toast("수정 내용을 저장하지 못했습니다. 잠시 후 다시 시도하세요.");
          // 서버에 있는 것으로 화면을 되돌린다
          const row = await fetchEdits();
          if (row !== undefined) serverRef.current = { revision: row?.rev ?? 0, edits: row?.value ?? null };
        })
        .finally(() => {
          pendingRef.current -= 1;
          if (pendingRef.current === 0) adopt(serverRef.current);
        });
    },
    [editsApi, fetchEdits, toast, adopt],
  );

  useEffect(() => {
    adopt({ revision: 0, edits: null });
    if (!kvScope || !kvKey || !editKey) return;
    let alive = true;
    const pull = (first: boolean) => {
      // 저장 중이면 건너뛴다 — 그때 받은 것에는 방금 고친 것이 아직 없다
      if (pendingRef.current > 0) return;
      void fetchEdits().then((row) => {
        // 한 회차를 놓쳐도 그만이다 — 다음 회차에 맞춰진다
        if (!alive || pendingRef.current > 0 || row === undefined) return;
        const revision = row?.rev ?? 0;
        if (revision !== serverRef.current.revision || first) adopt({ revision, edits: row?.value ?? null });
        if (!first) return;
        const old = LS.get<SopEdits | null>(editKey, null);
        if (!old) return;
        if (!row && account?.role === "지자체") enqueue(() => old, editKey);
        else try { localStorage.removeItem(editKey); } catch {}
      });
    };
    pull(true);
    const timer = window.setInterval(() => pull(false), EDITS_REFRESH_MS);
    const onShow = () => {
      if (document.visibilityState === "visible") pull(false);
    };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
    // 매뉴얼(범위·키)이 바뀔 때만 새로 받는다 — enqueue·account 는 그때의 값을 읽을 뿐이다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kvScope, kvKey, editKey, fetchEdits, adopt]);

  const manual = useMemo(() => (base ? applyEdits(base, edits) : null), [base, edits]);
  const editView = useMemo(() => (base && editing ? applyEdits(base, edits, true) : null), [base, edits, editing]);
  const canEdit = !!region && !!base && account?.role === "지자체" && account.region === base.region;

  const saveEdits = useCallback(
    (fn: (e: SopEdits) => SopEdits | void, what: string) => {
      if (!base) return;
      enqueue((current) => {
        const draft: SopEdits = structuredClone(current ?? emptyEdits(base));
        const next = fn(draft) ?? draft;
        next.log = [{ at: new Date().toISOString(), by: account?.name ?? "", what }, ...(next.log ?? [])].slice(0, 300);
        return next;
      });
    },
    [base, account, enqueue],
  );
  const replaceEdits = useCallback(
    (e: SopEdits | null, what: string) => {
      if (!base) return;
      enqueue(() => (e ? { ...e, log: [{ at: new Date().toISOString(), by: account?.name ?? "", what }, ...(e.log ?? [])].slice(0, 300) } : null));
    },
    [base, account, enqueue],
  );

  useEffect(() => {
    if (!account) return;
    setPick(LS.get(`sa.sopStep.${account.id}`, null));
    setScopeS(LS.get<SopScope>("sa.sopScope", "mine"));
  }, [account]);

  // 특보 연동 단계 추천은 뺐다(2026-11-03 사용자 지시) — 직접 고른 단계, 없으면 첫 단계
  const picked = !!pick && pick.step !== "SIGN_DETECTION";
  const step: SopStep = picked ? pick!.step : "SIGN_DETECTION";

  const setStep = useCallback(
    (s: SopStep | null) => {
      const v = s ? { step: s, rec: "none" } : null;
      setPick(v);
      if (account) LS.set(`sa.sopStep.${account.id}`, v);
    },
    [account],
  );
  const setScope = useCallback((s: SopScope) => {
    setScopeS(s);
    LS.set("sa.sopScope", s);
  }, []);
  const requestOpen = useCallback((focus?: string) => setOpenReq((p) => ({ n: (p?.n ?? 0) + 1, focus })), []);
  const clearOpen = useCallback(() => setOpenReq(null), []);

  const failed = !!account && (!region || !!fail);
  const failMsg = !region
    ? "관할 지역이 없는 계정이라 대응절차가 없습니다."
    : fail?.kind === "NOT_BUILT"
      ? `${REGIONS[region]?.name || "이 지역"}의 행동매뉴얼은 아직 준비되지 않았습니다.`
      : (fail?.msg ?? "대응절차를 불러오지 못했습니다.");

  const value = useMemo<SopState>(
    () => ({
      enabled: !!region && !!manual, manual, base, editView, edits, canEdit, editing, setEditing, saveEdits, replaceEdits,
      failed, failMsg, step, picked, setStep, scope, setScope, openReq, requestOpen, clearOpen,
    }),
    [region, manual, base, editView, edits, canEdit, editing, saveEdits, replaceEdits, failed, failMsg, step, picked, setStep, scope, setScope, openReq, requestOpen, clearOpen],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSop() {
  const v = useContext(Ctx);
  if (!v) throw new Error("SopProvider 누락");
  return v;
}

/** SopProvider 밖에서도 부를 수 있는 판 — 없으면 null(특보 줄 [대응절차] 단추 — 시험 화면 등) */
export function useSopOptional() {
  return useContext(Ctx);
}
