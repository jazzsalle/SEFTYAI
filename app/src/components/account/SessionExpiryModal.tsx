"use client";
/**
 * 세션 만료 안내 창(SCR-UNE-101005 · FUN-UFR-902004) — 개발서버 SessionExpiryModal 그대로.
 * 만료 1분 전에 쓰던 화면 위에 뜬다. 끝내는 판정은 서버가 한다(lib/session — 시각이 다하면 서버에 묻는다).
 */
import "./session.css";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/lib/session";
import { expiryWarningLeft, formatMmSs } from "@/lib/sessionExpiry";
import { Dialog } from "./Dialog";

export function SessionExpiryModal() {
  const { account, expiresAt, renew, logout, sessionExpired, sessionTaken } = useSession();
  const router = useRouter();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  // 이미 끝난 접속은 SessionExpiredModal 이 맡는다
  const left = account && !sessionExpired && !sessionTaken ? expiryWarningLeft(expiresAt, now) : null;
  if (left === null) return null;
  return <ExpiryDialog left={left} onExtend={renew} onLogout={async () => { await logout(); router.replace("/login"); }} />;
}

function ExpiryDialog({ left, onExtend, onLogout }: { left: number; onExtend: () => Promise<boolean>; onLogout: () => void }) {
  const [extending, setExtending] = useState(false);
  // Enter 한 번에 나가 버리지 않게 첫 초점은 [시간 연장]
  const extendRef = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      title="활동이 없어 곧 로그아웃됩니다."
      desc="계속 이용하려면 시간 연장을 누르세요."
      initialFocus={extendRef}
      footer={
        <>
          <button type="button" className="acm-btn" onClick={onLogout}>로그아웃</button>
          <button
            type="button"
            className="acm-btn pri"
            ref={extendRef}
            // disabled 를 쓰면 초점이 창 밖으로 빠진다
            aria-disabled={extending}
            onClick={async () => {
              if (extending) return;
              setExtending(true);
              await onExtend();
              setExtending(false);
            }}
          >
            시간 연장
          </button>
        </>
      }
    >
      {/* 1초마다 바뀌므로 aria-live 를 두지 않는다 */}
      <p className="expiry-left"><span>남은 시간</span><strong>{formatMmSs(left)}</strong></p>
    </Dialog>
  );
}
