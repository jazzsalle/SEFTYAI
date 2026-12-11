"use client";
/**
 * 머리줄 「시연 모드」 단추 — 개발서버 DemoModeButton 그대로(2026-11-19 「개발서버와 동일하게」 · 6d3c72d 대상 계정·브리핑 예열).
 * 켜 둔 동안만 받아 둔 답·조회 응답을 쓴다(한눈 요약 질의·브리핑 등). 평소에는 늘 새로 받는다.
 * 로그인한 누구나 켜고 끈다. 켠 뒤 48시간이 지나면 서버가 저절로 끈다. 끌 때는 확인을 묻는다.
 * 1분마다 다시 읽어, 내가 끄지 않았는데 꺼졌으면 알린다.
 * 대상 계정(R52-1 · 개발서버 6d3c72d): 켜져 있어도 받아 둔 응답·답은 대상(기본 busan2 + 켠 사람)만 쓴다 — 대상이 아니면 「시연 모드(대상 아님)」.
 * 대상이면 옆에 「브리핑 예열」 — 지금 기준지역의 브리핑 받아 둘 자리(BF-…, lib/storedPin) 4건을 한 건씩 차례로 새로 받아 둔다(개발서버 SearchPage warmBriefing).
 * 운영관리 「브리핑 예열」 탭(/api/admin/warm — 답 재사용 열쇠로 데우기)은 따로 그대로 있다.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { baseKey } from "@/lib/baseRegion";
import { demoAsk, type DemoItem } from "@/lib/library";
import { useSession } from "@/lib/session";
import { BRIEFING_PIN_POOL, briefingWarmTargets } from "@/lib/storedPin";
import { Dialog } from "./account/Dialog";

interface View {
  on: boolean;
  remainingSeconds: number;
  /** 내가 대상 계정인가. 서버가 주지 않으면(옛 서버) 대상이 아닌 것으로 본다 */
  mine?: boolean;
}
type Pin = { at: string | null; jobId: string | null; pending: { id: string; state: string } | null };
interface WarmResult {
  done: number;
  failed: number;
  total: number;
}

const left = (sec: number) => `${Math.floor(sec / 3600)}:${String(Math.floor((sec % 3600) / 60)).padStart(2, "0")} 남음`;
const RUNNING = ["QUEUED", "SUBMITTED", "RUNNING"];
/** 받아 둔 답 목록을 다시 읽는 간격 · 한 건을 기다리는 한도(질문 모음 받아 두기와 같음) — 한 건이 40초~2분 */
const PIN_POLL_MS = 5000;
const PIN_WAIT_MS = 5 * 60_000;

/** 브리핑 예열 결과 문구 — 개발서버 DemoModeButton runWarm 그대로 */
export function warmNote(r: WarmResult): string {
  if (r.total === 0) return "이 기준지역에는 받아 둘 브리핑이 없습니다(부산·영천·인제만).";
  if (r.failed > 0) return `브리핑 ${r.total}건 가운데 ${r.done}건을 받아 두었습니다(${r.failed}건 실패).`;
  return `브리핑 ${r.total}건을 받아 두었습니다.`;
}

export default function DemoModePill() {
  const s = useSession();
  const sRef = useRef(s);
  sRef.current = s;
  const [view, setView] = useState<View | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const [lost, setLost] = useState(false);
  /** 예열 진행 — null 이면 쉬는 중 */
  const [warm, setWarm] = useState<{ done: number; total: number } | null>(null);
  const [warmMsg, setWarmMsg] = useState<string | null>(null);
  const wasOn = useRef<boolean | null>(null);
  const selfOff = useRef(false);

  const apply = useCallback((next: View) => {
    if (wasOn.current === true && !next.on && !selfOff.current) setLost(true);
    selfOff.current = false;
    wasOn.current = next.on;
    setView(next);
  }, []);
  const load = useCallback(() => {
    api<View>("/api/demo-mode").then(apply, () => undefined);
  }, [apply]);
  useEffect(() => {
    load();
    const t = window.setInterval(load, 60_000);
    return () => window.clearInterval(t);
  }, [load]);

  const turnOn = async () => {
    setBusy(true);
    try {
      apply(await api<View>("/api/demo-mode?op=on", { method: "POST" }));
      setLost(false);
    } catch {
      /* 다음 회차에 다시 읽는다 */
    } finally {
      setBusy(false);
    }
  };
  const turnOff = async () => {
    setConfirmOff(false);
    setBusy(true);
    selfOff.current = true;
    try {
      apply(await api<View>("/api/demo-mode?op=off", { method: "POST" }));
    } catch {
      selfOff.current = false;
    } finally {
      setBusy(false);
    }
  };

  /** 받아 둘 자리 하나를 새로 받는다(질문 글만 · 기준지역만 — 질문 모음 「받아 두기」와 같은 길). 받은 답이 그 자리에 고정되면 성공 */
  const warmOne = async (d: DemoItem): Promise<boolean> => {
    const job = await sRef.current.submit({ ...demoAsk(d), pinId: d.id, pinFresh: true }).catch(() => null);
    if (!job) return false;
    const until = Date.now() + PIN_WAIT_MS;
    for (;;) {
      const pins = await api<{ pins: Record<string, Pin> }>("/api/demo-pins").then((r) => r.pins, () => null);
      const p = pins?.[d.id];
      if (p?.jobId === job.id) return true;
      // 받는 중이 아니면(실패·지움·다른 받기가 덮음) 실패, 한도를 넘겨도 실패 — 목록을 못 읽었으면 한도까지 다시 읽는다
      if (Date.now() > until) return false;
      if (pins && (!p?.pending || p.pending.id !== job.id || !RUNNING.includes(p.pending.state))) return false;
      await new Promise((ok) => setTimeout(ok, PIN_POLL_MS));
    }
  };

  /** 브리핑 예열 — 지금 기준지역의 브리핑 받아 둘 자리를 한 건씩 차례로. 상류가 Agent 라 한꺼번에 던지지 않는다 */
  const runWarm = async () => {
    if (warm !== null) return;
    setWarmMsg(null);
    setWarm({ done: 0, total: 0 });
    try {
      const pins = briefingWarmTargets(BRIEFING_PIN_POOL, baseKey(sRef.current.cond.base));
      const r: WarmResult = { done: 0, failed: 0, total: pins.length };
      setWarm({ done: 0, total: r.total });
      for (const p of pins) {
        if (await warmOne(p.item)) r.done++;
        else r.failed++;
        setWarm({ done: r.done + r.failed, total: r.total });
      }
      setWarmMsg(warmNote(r));
    } catch {
      setWarmMsg("브리핑을 받아 두지 못했습니다.");
    } finally {
      setWarm(null);
    }
  };

  if (!view) return null;
  const mine = view.on && view.mine === true;
  return (
    <>
      <button
        type="button"
        className={view.on ? "demo-mode-btn is-on" : "demo-mode-btn"}
        aria-pressed={view.on}
        disabled={busy}
        title={
          view.on && !mine
            ? "시연 모드 — 다른 계정이 켰습니다. 이 계정은 대상이 아니어서 늘 새로 받습니다. 누르면 끕니다."
            : view.on
              ? "시연 모드 — 조회 응답을 저장해 두고 바로 보여 줍니다. 누르면 끕니다."
              : "시연 모드 꺼짐 — 조회 응답을 늘 새로 받습니다. 누르면 켭니다(2일 뒤 저절로 꺼짐)."
        }
        onClick={() => (view.on ? setConfirmOff(true) : void turnOn())}
      >
        {view.on ? `시연 모드${mine ? "" : "(대상 아님)"} · ${left(view.remainingSeconds)}` : "시연 모드 꺼짐"}
      </button>
      {mine && (
        <button
          type="button"
          className="demo-mode-btn"
          disabled={warm !== null}
          title="지금 기준지역의 브리핑 기본 세트를 미리 받아 둡니다. 한 건에 40초~2분 걸립니다."
          onClick={() => void runWarm()}
        >
          {warm === null ? "브리핑 예열" : `브리핑 예열 중 ${warm.done}/${warm.total}`}
        </button>
      )}
      {warmMsg !== null && (
        <Dialog
          title="브리핑 예열"
          desc={warmMsg}
          size="sm"
          onClose={() => setWarmMsg(null)}
          footer={<button type="button" className="acm-btn pri" onClick={() => setWarmMsg(null)}>닫기</button>}
        >
          <p className="demo-mode-note">시연 모드가 켜져 있는 동안 브리핑이 받아 둔 답을 바로 보여 줍니다.</p>
        </Dialog>
      )}
      {confirmOff && (
        <Dialog
          title="시연 모드를 끄시겠습니까?"
          desc="시연 담당자에게 확인하고 끄세요."
          size="sm"
          onClose={() => setConfirmOff(false)}
          footer={<>
            <button type="button" className="acm-btn" onClick={() => setConfirmOff(false)}>취소</button>
            <button type="button" className="acm-btn pri" onClick={() => void turnOff()}>끄기</button>
          </>}
        >
          <p className="demo-mode-note">끄면 저장해 둔 조회 응답을 모두 비우고, 모든 사용자에게 꺼집니다.</p>
        </Dialog>
      )}
      {lost && (
        <Dialog
          title="시연 모드가 꺼졌습니다"
          desc="켠 지 2일이 지났거나, 다른 사용자가 껐거나, 서버를 다시 켰습니다."
          size="sm"
          onClose={() => setLost(false)}
          footer={<>
            <button type="button" className="acm-btn" onClick={() => setLost(false)}>닫기</button>
            <button type="button" className="acm-btn pri" disabled={busy} onClick={() => void turnOn()}>다시 켜기</button>
          </>}
        />
      )}
    </>
  );
}
