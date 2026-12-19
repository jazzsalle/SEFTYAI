"use client";
/**
 * 미지원 실행환경 안내(FUN-UFR-908007 · SCR-UNE-102003 · 101001) — 개발서버 core/env/UnsupportedEnv 를 옮김.
 * 다른 점: 우리는 서버에서 먼저 그리므로(브라우저를 모름) 화면이 붙은 뒤에 판정한다. 스크립트가 돌지 않는 IE 는 IeBlock 의 CSS 가 막는다.
 */
import "./unsupportedEnv.css";
import { useEffect, useState } from "react";
import { BlockedMessage, bandMessage, currentEnv, type EnvCheck } from "@/lib/runtimeEnv";

function useEnv(): EnvCheck | null {
  const [env, setEnv] = useState<EnvCheck | null>(null);
  useEffect(() => setEnv(currentEnv()), []);
  return env;
}

/** 서비스가 동작하지 않는 브라우저면 안내만 보이고 아래 화면은 그리지 않는다. 앱 맨 바깥에 둔다 */
export function EnvGate({ children }: { children: React.ReactNode }) {
  if (useEnv()?.blocked) {
    return (
      <main className="env-blocked" role="alert">
        <h1>이용할 수 없는 환경입니다</h1>
        <p>{BlockedMessage}</p>
      </main>
    );
  }
  return <>{children}</>;
}

/** 해상도가 모자라거나 시험하지 않은 브라우저 — 막지 않고 로그인 본문 맨 위에 띠로 알린다(닫기 없음) */
export function UnsupportedEnvBand() {
  const env = useEnv();
  if (!env?.warn) return null;
  return (
    <section className="env-band" aria-label="실행환경 안내">
      <span className="env-band-badge">안내</span>
      <p>{bandMessage(env)}</p>
    </section>
  );
}

/** IE 10·11 만 만족하는 미디어 쿼리 — 스크립트 없이 안내만 남기고 나머지를 감춘다. 빌드 도구가 옛 문법을 지우지 않게 그대로 박는다 */
const IE_CSS =
  ".ie-block{display:none}@media all and (-ms-high-contrast:none),(-ms-high-contrast:active){body>*{display:none}body>.ie-block{display:block}}";

export function IeBlock() {
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: IE_CSS }} />
      <div className="ie-block env-blocked" role="alert">
        <h1>이용할 수 없는 환경입니다</h1>
        <p>{BlockedMessage}</p>
      </div>
    </>
  );
}
