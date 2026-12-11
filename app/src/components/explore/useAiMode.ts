"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api";
import { isLocalWxFail, useSession } from "@/lib/session";
import { baseKey } from "@/lib/baseRegion";
import { aimAdvisoriesFor, aimNextDelayMs, aimTargetOf, aimWarningOf, code10, type AimResponse, type AimView, type AimWarning } from "@/lib/aiMode";
import {
  badgesOf, isAllLifted, judgeCheck, judgeLive, stagesOf, withLive,
  type ChangeBadge, type LiveWarnings, type SeenWarnings, type WarningDiff,
} from "@/lib/aiModeChanges";

/** 서버 점검이 도는 동안 결과를 다시 읽는 간격 — 우리는 질의 작업을 읽힐 때 진행시키므로(R1) 개발서버의 「끝날 때까지 기다림」 대신 짧게 읽는다 */
export const AIM_RUNNING_POLL_MS = 5000;

/**
 * 이번 점검에서 바뀐 특보(화면설계서 v1.6 SCR-UNE-202001 ④, FUN-UFR-202002 · 203001 — 개발서버 AiModeChanges).
 * 사유 배지(badges)와 모두 해제(lifted)는 창을 닫을 때까지만 보인다(clearBadges). 단계가 바뀐 특보의 보조 줄(stages)은 다음 변경이 올 때까지 남는다
 */
export interface AimChanges {
  badges: Map<string, ChangeBadge>;
  stages: Map<string, string>;
  /** 모두 해제됐으면 해제된 특보들, 아니면 null */
  lifted: AimWarning[] | null;
}
const NO_CHANGES: AimChanges = { badges: new Map(), stages: new Map(), lifted: null };

/**
 * AI 모드 — 사람마다 따로 켜고, 켠 동안 점검 결과를 읽는다(개발서버 useAiMode 복제 — R52 · f8956b7 · ca38eb2 · 7f64a48).
 *  · 점검 지역 = 기준지역, 점검 대상이 아니면 그 시·도(lib/aiMode aimTargetOf). 기준지역을 바꾸면 앞 지역 결과를 버리고 새 지역으로 바로 점검한다(전국이면 세션이 끈다)
 *  · 배경 점검 지역(lib/aiMode AIM_GROUPS)은 서버가 지역 공용으로 10분마다 돌고 화면은 읽기만, 그 밖의 지역은 켤 때 한 번·그 뒤 10분마다 점검을 건다
 *  · 다음 요청 = 받은 점검의 다음 점검 시각 + 3초(같은 점검이 돌아오면 15초마다 최대 3분 — aimNextDelayMs). 서버 점검이 도는 동안은 5초마다 읽는다
 *  · 켜 둔 동안 기상특보를 1분마다 확인한다 — 새 창구 없이 세션이 60초마다 받는 특보(/api/weather)로(FUN-UFR-201001 · SCR-UNE-202001 ①-⑨).
 *    새 특보·특보 변경·모두 해제면 alertSeq 를 올려 창이 저절로 뜨게 한다. 1분 확인이 알린 변경은 다음 점검에서 다시 알리지 않는다(lib/aiModeChanges)
 */
export function useAiMode(enabled: boolean) {
  const s = useSession();
  const base = s.cond.base;
  const bk = baseKey(base);
  /** 실제로 점검하는 지역 — 기준지역(같은 지역이면 같은 값을 쓴다) */
  const target = useMemo(() => aimTargetOf(base), [bk]); // eslint-disable-line react-hooks/exhaustive-deps
  const code = target ? code10(target.code) : undefined;

  /** 가장 최근 점검 */
  const [status, setStatus] = useState<AimView | null>(null);
  const [busy, setBusy] = useState(false);
  /** 서버 점검이 도는 중 */
  const [running, setRunning] = useState(false);
  /** 마지막 회차를 받아 오지 못했는가 — 「점검 기록 없음」과 구별 */
  const [failed, setFailed] = useState(false);
  const [changes, setChanges] = useState<AimChanges>(NO_CHANGES);
  /** 경보 창을 저절로 띄울 일이 생길 때마다 하나씩 는다(새 특보·특보 변경·모두 해제) */
  const [alertSeq, setAlertSeq] = useState(0);
  /** 직전 점검(같은 지역)과 그때 창에 보이던 특보 — 켠 뒤 첫 점검·기준지역을 바꾼 뒤 첫 점검 전에는 null */
  const prevRef = useRef<SeenWarnings | null>(null);
  /** 1분 확인으로 읽은 특보 — 점검(10분)보다 새것이라 있으면 창의 특보 목록은 이것(withLive) */
  const [live, setLive] = useState<LiveWarnings | null>(null);
  const liveRef = useRef<LiveWarnings | null>(null);
  liveRef.current = live;

  /** 바뀐 특보를 창에 알린다 — 사유 배지·보조 줄·모두 해제, 그리고 경보 창 자동 표출 */
  const announce = useCallback((diff: WarningDiff, nextCount: number) => {
    setChanges({ badges: badgesOf(diff), stages: stagesOf(diff), lifted: isAllLifted(diff, nextCount) ? diff.lifted : null });
    setAlertSeq((n) => n + 1);
  }, []);

  const clear = useCallback(() => {
    setStatus(null);
    setFailed(false);
    setRunning(false);
    prevRef.current = null;
    setLive(null);
    setChanges(NO_CHANGES);
  }, []);

  // 기준지역이 바뀌었다 — 앞 지역의 결과는 버린다(어느 지역 것인지 헷갈리지 않게). 그 뒤 첫 점검은 견주지 않는다(경보 창도 띄우지 않는다). 끄면 모두 버린다
  const lastBk = useRef(bk);
  useEffect(() => {
    if (lastBk.current === bk) return;
    lastBk.current = bk;
    clear();
  }, [bk, clear]);
  useEffect(() => {
    if (!enabled) clear();
  }, [enabled, clear]);

  // ── 켜 둔 동안 기상특보를 1분마다 확인한다(세션 특보 60초 재조회) ──
  useEffect(() => {
    if (!enabled || !target || !code || !s.weather) return;
    // 서버에 닿지 못했다 — 들고 있던 1분 확인은 버린다(남겨 두면 묵은 특보가 점검의 새 특보를 가린다)
    if (isLocalWxFail(s.weather)) return setLive(null);
    const ok = s.weather.status.ok;
    const next: LiveWarnings = { code, ok, warnings: ok ? aimAdvisoriesFor(s.weather, target).map(aimWarningOf) : [] };
    // 아직 점검이 없으면 견줄 것이 없다 — 첫 점검이 기준을 잡는다
    const judged = judgeLive(prevRef.current, next);
    prevRef.current = judged.seen;
    if (judged.alert !== null) announce(judged.alert, next.warnings.length);
    setLive(next);
  }, [enabled, target, code, s.weather, announce]);

  // ── 켜 둔 동안 점검을 돈다 — 켤 때·기준지역을 바꿀 때 바로 한 번, 그 뒤 다음 점검 시각 + 3초 ──
  useEffect(() => {
    if (!enabled || !target || !code) return;
    const wire = target;
    let alive = true;
    let timer: number | undefined;
    let lastId: string | null = null;
    let retries = 0;
    let kind: "check" | "read" = "check";
    const loop = async () => {
      setBusy(true);
      let r: AimResponse | null = null;
      try {
        r =
          kind === "check"
            ? await api<AimResponse>("/api/ai-mode/check", { method: "POST", json: { base: wire } })
            : await api<AimResponse>(`/api/ai-mode?${new URLSearchParams({ code: wire.code, name: wire.name, level: wire.level })}`);
        if (!alive) return;
        setFailed(false);
        setStatus(r.view);
        // 특보 조회에 실패한 점검은 견주지 않는다 · 1분 확인이 있으면 변경은 그쪽이 이미 알렸다(judgeCheck)
        if (r.view) {
          const judged = judgeCheck(prevRef.current, liveRef.current, code, r.view);
          prevRef.current = judged.seen;
          if (judged.alert !== null) announce(judged.alert, r.view.warnings.length);
        }
      } catch {
        // 한 회차를 놓쳐도 다음 회차에 다시 묻는다. 「점검 기록 없음」과 「받아 오지 못함」은 따로 적는다
        if (!alive) return;
        setFailed(true);
      } finally {
        if (alive) setBusy(false);
      }
      if (!alive) return;
      setRunning(!!r?.running);
      const view = r?.view ?? null;
      let delay: number;
      if (r?.running) {
        delay = AIM_RUNNING_POLL_MS;
        kind = "read";
      } else {
        const same = view !== null && view.checkId === lastId;
        retries = same ? retries + 1 : 0;
        delay = aimNextDelayMs({ managed: !!r?.managed, nextCheckDe: view?.nextCheckDe, same, retries, now: Date.now() });
        // 배경 지역은 읽기만(서버가 회차를 세운다), 그 밖은 점검
        kind = r?.managed ? "read" : "check";
      }
      if (view) lastId = view.checkId;
      timer = window.setTimeout(() => void loop(), delay);
    };
    void loop();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [enabled, target, code, announce]);

  /** 경보 창을 닫았다 — 사유 배지와 모두 해제 표시는 거둔다(다시 열면 보이지 않는다 · SCR-UNE-202001 ④-④) */
  const clearBadges = useCallback(() => {
    setChanges((c) => (c.badges.size === 0 && c.lifted === null ? c : { ...c, badges: new Map(), lifted: null }));
  }, []);

  /** 창이 보는 점검 — 특보 목록은 1분 확인으로 읽은 것이 있으면 그것(withLive) */
  const shown = useMemo(() => withLive(status, live, code), [status, live, code]);

  return { target, status: shown, checking: busy || running, failed, changes, alertSeq, clearBadges };
}
