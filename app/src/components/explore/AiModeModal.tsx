"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useSession } from "@/lib/session";
import { useBriefingSet } from "@/lib/briefing";
import { BRIEFING_RULES } from "@/lib/briefingSet";
import { useAutoDemoBus } from "@/lib/autoDemoBus";
import { AIM_SLIDE_MS, aimChangeBadge, aimCheckLine, aimTiles, sortAimWarnings, type AimView, type AimWarning } from "@/lib/aiMode";
import { warningsLabel } from "@/lib/aiModeChanges";
import { aimViewBus } from "@/lib/aimViewBus";
import { useAiMode, type AimChanges } from "./useAiMode";
import ExploreModal from "./ExploreModal";
import CompactSummary from "../summary/CompactSummary";
import { basisTime } from "@/lib/summary";
import "./AiModeModal.css";

const hm = (v: string | null) => {
  if (!v) return "알 수 없음";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? "알 수 없음" : `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

type Tone = "danger" | "caution" | "none" | "muted";
/** 경보 = danger, 주의보·예비특보 = caution, 특보 없음 = none, 특보 조회 실패 = muted(회색) */
const toneOf = (level: string): Tone => (level === "경보" ? "danger" : "caution");
/** 신호등 안 표시 — 주의보만 「!」(같은 노랑인 예비특보와 가르게) */
const markOf = (level: string) => (level === "주의보" ? "!" : null);

/**
 * AI 모드 — 켜 둔 동안 점검을 돌고(useAiMode — 창을 닫아도), 창은 머리줄 단추로 열거나 특보가 바뀌면 저절로 뜬다(개발서버 SearchPage alertSeq — f8956b7).
 * 저절로 뜨는 것은 새 특보·특보 변경·모두 해제일 때만이고, 바뀐 특보 중 첫 카드부터 보인다. 창이 이미 열려 있으면 보던 카드를 그대로 둔다.
 * 자동 시연(가상 특보)이 돌거나 통합 탐색 밖이면 띄우지 않는다(개발서버도 SearchPage 밖·시연 중에는 띄우지 않음)
 */
export default function AiModeModal({ open, onClose, onAutoOpen, demo = null }: { open: boolean; onClose: () => void; onAutoOpen?: () => void; demo?: AimView | null }) {
  const s = useSession();
  const path = usePathname();
  const bus = useAutoDemoBus();
  const aim = useAiMode(s.aimOn);
  /** 처음 보일 카드 — 저절로 뜨면 바뀐 특보 중 첫 카드, 머리줄로 열면 첫 카드(null) */
  const [startKey, setStartKey] = useState<string | null>(null);

  // 통합 탐색이 AI 모드 실행(참조 특보·정보 기준시각)과 「기상특보 적용중」 태그 숨김에 쓴다(개발서버 demoAiMode ?? aiMode.status — lib/aimViewBus)
  const shownView = demo ?? aim.status;
  useEffect(() => aimViewBus.set(shownView), [shownView]);

  const seenAlert = useRef(aim.alertSeq);
  useEffect(() => {
    if (aim.alertSeq === seenAlert.current) return;
    seenAlert.current = aim.alertSeq;
    if (demo || bus.running || !path?.startsWith("/explore")) return;
    if (!open) setStartKey(sortAimWarnings(aim.status?.warnings ?? []).find((w) => aim.changes.badges.has(w.warningKey))?.warningKey ?? null);
    onAutoOpen?.();
    // alertSeq 가 늘 때만 돈다 — 나머지는 그때의 값을 읽을 뿐이다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aim.alertSeq]);

  if (!open) return null;
  /** 창을 닫는다 — 이번 점검의 사유 배지도 거둔다(다시 열면 보이지 않는다 · SCR-UNE-202001 ④-④) */
  const close = () => {
    aim.clearBadges();
    setStartKey(null);
    onClose();
  };
  return (
    <AiModeWindow
      // 자동 시연 — 가상 특보로 받아 둔 점검이 있으면 서버 점검 대신 그것을 그린다(개발서버 status={demoAiMode ?? aiMode.status}), 배지는 특보의 change_type 으로
      view={demo ?? aim.status}
      checking={demo ? false : aim.checking}
      failed={demo ? false : aim.failed}
      changes={demo ? null : aim.changes}
      startKey={demo ? null : startKey}
      onClose={close}
    />
  );
}

/**
 * AI 모드 · 상황 감지 (SCR-UNE-202001) — 개발서버 AiModeModal 복제(R52 · f8956b7). 창은 스스로 점검하지 않고 받아 둔 점검을 보인다.
 * 발효 특보마다 카드 한 장(경보 먼저, 최근 발효 순), 여럿이면 3초마다 저절로 넘김(정지·이전·다음). 보고 있는 카드는 특보 키로 기억한다 —
 * 창이 열린 채 차례가 바뀌어도 보던 특보를 그대로 보이고, 그 특보가 해제되면 첫 카드로 돌아간다(SCR-UNE-202001 ④ 예외).
 * 카드의 「AI 안내」 = 그 특보만 실어 물은 답 글 그대로 — 줄이 있고 글이 비면 「이 특보에 대한 AI 안내가 없습니다.」, 줄이 없으면(그 특보 질의 실패) 「AI 안내를 아직 받지 못했습니다.」.
 * [확인]·✕·Esc 는 창만 닫고 AI 모드는 켜 둔다(머리줄 「AI 모드 실행 중」을 누르면 다시 연다). [AI 모드 종료]는 끈다. 덮개를 눌러도 닫히지 않는다(개발서버 Modal).
 * 브리핑 타일은 체크한 항목 상위 4건(aimTiles), 글은 항목 질의문 그대로({지역} 바꾸지 않음 — 개발서버 aim-tile-sub). 「시연 시나리오」 표지는 두지 않는다
 */
function AiModeWindow({ view, checking, failed, changes, startKey, onClose }: {
  view: AimView | null;
  checking: boolean;
  failed: boolean;
  /** 이번 점검에서 바뀐 특보 — 없으면(시연) 특보의 change_type 으로 배지를 단다 */
  changes: AimChanges | null;
  startKey: string | null;
  onClose: () => void;
}) {
  const s = useSession();
  const router = useRouter();
  const path = usePathname();
  const set = useBriefingSet();
  const items = set.checked;

  const warnings = useMemo(() => sortAimWarnings(view?.warnings ?? []), [view]);
  const guides = useMemo(() => new Map((view?.guides ?? []).map((g) => [g.warningKey, g.message])), [view]);
  /** 특보별 곁들임 값 — 정보 부족 · 근거 · 한눈 요약(받은 것만) */
  const extras = useMemo(() => new Map((view?.guides ?? []).map((g) => [g.warningKey, g])), [view]);
  const [atKey, setAtKey] = useState<string | null>(startKey);
  const index = Math.max(0, warnings.findIndex((w) => w.warningKey === atKey));
  const current = warnings[index] as AimWarning | undefined;
  const setAt = (next: number | ((n: number) => number)) =>
    setAtKey((key) => {
      const now = Math.max(0, warnings.findIndex((w) => w.warningKey === key));
      const n = typeof next === "function" ? next(now) : next;
      return warnings[n]?.warningKey ?? null;
    });
  const [playing, setPlaying] = useState(true);
  const many = warnings.length > 1;
  useEffect(() => {
    if (!playing || !many) return;
    const id = window.setTimeout(() => setAt((a) => (a + 1) % warnings.length), AIM_SLIDE_MS);
    return () => window.clearTimeout(id);
    // setAt 은 렌더마다 새로 만들지만 하는 일은 같다 — 보던 카드(atKey)가 바뀔 때만 타이머를 새로 잡는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, many, atKey, warnings.length]);

  const state: "loading" | "ready" | "failed" | "empty" = view !== null ? "ready" : checking ? "loading" : failed ? "failed" : "empty";
  /** 특보 조회에 실패한 점검 — 특보 카드 대신 회색 카드, 브리핑은 특보 없이(SCR-UNE-202001 「특보 조회 실패」) */
  const collectFailed = view?.collectStatus === "FAILED";
  /** 지금 카드의 AI 안내 — 줄이 없으면 받지 못한 것, 줄이 있고 글이 비면 안내가 없는 것 */
  const currentGuide = current === undefined ? undefined : guides.get(current.warningKey);
  const lifted = changes?.lifted ?? null;

  const brief = () => {
    onClose();
    if (path?.startsWith("/explore")) window.dispatchEvent(new CustomEvent("sa:briefing"));
    else router.push("/explore?brief=1");
  };
  const askItem = (q: string) => {
    onClose();
    // aim — AI 모드 창에서 보낸 질문이라 발효 중인 특보를 함께 싣는다(개발서버 askItem(item, aiModeWarnings()) · 810fe49). sa:briefing·?brief=1·?bq= 도 이 창에서만 온다
    if (path?.startsWith("/explore")) window.dispatchEvent(new CustomEvent("sa:ask-brief", { detail: { q, aim: true } }));
    else router.push(`/explore?bq=${encodeURIComponent(q)}`);
  };

  return (
    <ExploreModal
      title="AI 모드 · 상황 감지"
      className="aim aimx"
      layerClass="aimx-layer"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn secondary" onClick={() => { onClose(); s.setAimOn(false); }}>AI 모드 종료</button>
          <button type="button" className="btn primary" onClick={onClose}>확인</button>
        </>
      }
    >
      {/* 점검하는 동안은 스피너와 「점검하고 있습니다」, 끝나면 마지막·다음 점검 시각(SCR-UNE-202001 ③ · 「로딩」) */}
      {checking ? (
        <p className="aimx-when is-checking" role="status">
          <span className="answer-spinner" aria-hidden="true" />
          점검하고 있습니다
        </p>
      ) : (
        <p className="aimx-when">{aimCheckLine(view, hm)}</p>
      )}

      {/* 여기서부터만 흐른다 — 제목과 점검 줄은 아래로 내려가도 보여야 한다 */}
      <div className="aimx-scroll">
        {state === "failed" ? (
          <Card tone="none" title="점검 결과를 불러오지 못했습니다" sub="잠시 뒤 다시 열어 보세요.">
            <GuideMissing />
          </Card>
        ) : state === "loading" ? (
          <Card tone="none" title="상황을 확인하는 중" sub="서버가 마지막으로 남긴 점검을 읽고 있습니다." />
        ) : state === "empty" || view === null ? (
          <Card tone="none" title="아직 점검 기록이 없습니다" sub="다음 점검이 끝나면 여기에 상황이 나옵니다." />
        ) : collectFailed ? (
          // 특보 조회 실패 — 회색 신호등 카드. AI 안내·특보 넘겨 보기는 보이지 않는다(SCR-UNE-202001 「특보 조회 실패」)
          <Card tone="muted" title="기상특보를 불러오지 못했습니다" sub={`${view.regionName} · ${hm(view.checkedDe)} 최종 갱신`}>
            <p className="aimx-guide">자동으로 다시 확인합니다.</p>
          </Card>
        ) : current === undefined ? (
          // 발효 중인 특보 없음(SCR-UNE-202001 「데이터없음」) — 모두 해제됐으면 「특보 해제」 배지와 해제된 특보를 보조 줄에(창을 닫을 때까지)
          <Card
            tone="none"
            title="발효 중인 특보 없음"
            badge={lifted !== null && lifted.length > 0 ? "특보 해제" : null}
            sub={
              lifted !== null && lifted.length > 0
                ? `${warningsLabel(lifted)} 해제 · ${view.regionName} · ${hm(view.checkedDe)} 점검`
                : `${view.regionName} · ${hm(view.checkedDe)} 점검`
            }
          >
            {/* 특보는 1분마다 다시 읽는다(useAiMode · SCR-UNE-202001 「데이터없음」 ③ · FUN-UFR-203001) */}
            <p className="aimx-guide">{view.regionName}에 발효 중인 기상특보가 없습니다. 1분마다 다시 확인합니다.</p>
          </Card>
        ) : (
          <div className="aimx-slider">
            <div className="aimx-track" style={{ transform: `translateX(-${index * 100}%)` }}>
              {warnings.map((w, i) => (
                <div key={w.warningKey} className="aimx-slide" aria-hidden={i !== index} inert={i !== index ? true : undefined}>
                  <Card
                    tone={toneOf(w.level)}
                    title={<WarningTitle w={w} />}
                    // 「[호우주의보 → 호우경보 ·] 구역 · HH:MM 발효」(개발서버 f8956b7)
                    sub={[changes?.stages.get(w.warningKey), w.areaName, `${hm(w.effectiveDe)} ${w.level.startsWith("예비") ? "발표" : "발효"}`].filter(Boolean).join(" · ")}
                    badge={changes ? (changes.badges.get(w.warningKey) ?? null) : aimChangeBadge(w.changeType)}
                    mark={markOf(w.level)}
                    pager={
                      many ? (
                        <div className="aimx-pager">
                          <button type="button" className="aimx-pg" aria-label={playing ? "자동 넘김 정지" : "자동 넘김 재생"} aria-pressed={!playing} onClick={() => setPlaying((p) => !p)}>
                            {playing ? <PauseIcon /> : <PlayIcon />}
                          </button>
                          <button type="button" className="aimx-pg" aria-label="이전 특보" onClick={() => setAt((i - 1 + warnings.length) % warnings.length)}>
                            <Chevron dir="left" />
                          </button>
                          <span className="aimx-pg-at" aria-live="polite"><span className="sr-only">특보 </span>{i + 1} / {warnings.length}</span>
                          <button type="button" className="aimx-pg" aria-label="다음 특보" onClick={() => setAt((i + 1) % warnings.length)}>
                            <Chevron />
                          </button>
                        </div>
                      ) : null
                    }
                  >
                    {/* 특보마다 따로 물은 답 그대로(R0). 줄이 있고 글이 비면 「안내가 없습니다」, 줄이 없으면 「아직 받지 못했습니다」 — 그때는 이름표·고지 줄을 보이지 않는다(SCR-UNE-202001 ⑥ 예외 · 「에러」) */}
                    {guides.has(w.warningKey) ? (
                      <>
                        <p className={`aimx-label t-${toneOf(w.level)}`}>AI 안내<GuideWhy evidence={extras.get(w.warningKey)?.evidence} /></p>
                        <p className="aimx-guide">{guides.get(w.warningKey) || "이 특보에 대한 AI 안내가 없습니다."}</p>
                        <InfoGaps items={extras.get(w.warningKey)?.infoGaps} />
                        {extras.get(w.warningKey)?.summary && (
                          <CompactSummary
                            refs={undefined}
                            summary={extras.get(w.warningKey)!.summary}
                            regionName={view.regionName}
                            basisAt={view.checkedDe ? basisTime(view.checkedDe) : ""}
                            // 점검 답의 refs 는 싣지 않아 이름은 글자로만 선다(개발서버도 refs 없이 그린다)
                            onEntity={() => {}}
                          />
                        )}
                      </>
                    ) : (
                      <GuideMissing />
                    )}
                  </Card>
                </div>
              ))}
            </div>
          </div>
        )}

        {currentGuide && <p className="aimx-note">AI 안내는 과거 사례를 근거로 한 참고 정보이며, 최종 판단은 담당자가 합니다.</p>}

        <div className="aimx-brief">
          <div className="aimx-brief-text">
            <strong>{BRIEFING_RULES.title}</strong>
            <p>{BRIEFING_RULES.title} {items.length}개 항목을 지금 조건으로 한 번에 정리합니다.</p>
          </div>
          <button type="button" className="btn aimx-brief-go" onClick={brief} disabled={items.length === 0}>
            브리핑 시작 <Chevron />
          </button>
        </div>
        <ul className="aimx-tiles">
          {aimTiles(items).map((it) => (
            <li key={it.id}>
              <button type="button" className="aimx-tile" onClick={() => askItem(it.question)}>
                <span className="aimx-tile-h">{it.label} <Chevron /></span>
                <span className="aimx-tile-q">{it.question}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="aimx-foot">{warnings.length > 0 && !collectFailed ? "발효 중인 특보 기준으로 답합니다." : "지금 재난상황 조건으로 답합니다."}</p>
      </div>
    </ExploreModal>
  );
}

/** 근거 말풍선(시안 202000 「AI 안내 ?」) — 근거를 받았을 때만 */
function GuideWhy({ evidence }: { evidence?: string[] }) {
  if (!evidence?.length) return null;
  const tip = `근거 · ${evidence.join(", ")}`;
  return <button type="button" className="aimx-why" title={tip} aria-label={tip}>?</button>;
}

/** 정보 부족 줄(시안 202000) — T3Q 가 준 글 그대로 */
function InfoGaps({ items }: { items?: string[] }) {
  if (!items?.length) return null;
  return (
    <div className="aimx-gaps">
      <strong>정보 부족</strong>
      <ul>{items.map((t) => <li key={t}>{t}</li>)}</ul>
    </div>
  );
}

/** AI 안내를 받지 못했을 때 그 자리에 한 줄(SCR-UNE-202001 「에러」 ① — 개발서버 GuideMissing). 안내 칸을 비워 보낸 것은 여기에 해당하지 않는다 */
function GuideMissing() {
  return <p className="aimx-guide is-pending">AI 안내를 아직 받지 못했습니다. 10분마다 다시 확인합니다.</p>;
}

function WarningTitle({ w }: { w: AimWarning }) {
  return (
    <>
      {w.kind}
      <em className="aimx-level">{w.level}</em>
    </>
  );
}

function Card({ tone, title, sub, badge, mark, pager, children }: {
  tone: Tone; title: React.ReactNode; sub: string; badge?: string | null; mark?: string | null; pager?: React.ReactNode; children?: React.ReactNode;
}) {
  return (
    <div className={`aimx-card t-${tone}`}>
      <div className="aimx-card-h">
        {/* 신호등 — 둥근 사각 안에 빛나는 렌즈(색은 카드 단계) */}
        <span className={`aimx-lamp t-${tone}`} aria-hidden="true">
          <span className="aimx-lamp-dot">{mark && <span className="aimx-lamp-mark">{mark}</span>}</span>
        </span>
        <div className="aimx-card-n">
          <p className="aimx-card-t">
            {title}
            {badge && <span className="aimx-badge">{badge}</span>}
          </p>
          <p className="aimx-card-s">{sub}</p>
        </div>
        {pager}
      </div>
      {children && <div className="aimx-card-b">{children}</div>}
    </div>
  );
}

function PauseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M8 5v14M16 5v14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M8 5l11 7-11 7z" fill="currentColor" />
    </svg>
  );
}

function Chevron({ dir = "right" }: { dir?: "left" | "right" }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="aimx-chev">
      <path d={dir === "left" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
