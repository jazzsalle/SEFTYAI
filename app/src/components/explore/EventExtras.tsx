"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { MaskedText } from "../answer/PiiMask";
import { fetchT3qData, useT3qData, type T3qEnvelope } from "@/lib/t3qData";
import { envelopeFailure } from "@/lib/timelinePaging";
import type { FloodTraceDetail } from "@/lib/floodTrace";
import type { RefLike } from "@/lib/mapRef";
import {
  expresswayText, minuteText, RELATED_TYPES, relatedHasMore, relatedMeta, relatedRows, TRACE_FIRST, traceLeft, traceNextPage, traceSubLine,
  type EventResponse, type KgEventResult, type RelatedRow,
} from "@/lib/eventSections";

/**
 * 사건 상세의 대응·침수흔적·연관 객체 영역(FUN-UFR-502002 · 502004 · 403002 · 504001 · 504002)
 * — 개발서버 features/panel/components/EventExtras.tsx(d67245b · 01e6422 · 619e765 · c829145). 펼친 뒤에야 조회한다.
 */
const STEP = 10;
const num = (v: number | null | undefined, unit: string) => (typeof v === "number" ? `${v.toLocaleString("ko-KR")}${unit}` : "—");
const Note = ({ children }: { children: ReactNode }) => <p className="evp-note">{children}</p>;
const stateText = (s: "loading" | "error") => (s === "loading" ? "불러오는 중…" : "불러오지 못했습니다.");

/** 접힌 영역 — 처음 펼칠 때 안을 그린다(그때 조회가 시작된다). name 은 자동 시연 대본이 짚는 갈래(evp-fold--{name}) */
export function Fold({ name, title, children }: { name: string; title: string; children: () => ReactNode }) {
  const [opened, setOpened] = useState(false);
  return (
    <details className={`evp-sec evp-fold evp-fold--${name}`} onToggle={(e) => e.currentTarget.open && setOpened(true)}>
      <summary>
        <h3 className="evp-h">{title}</h3>
      </summary>
      {opened && children()}
    </details>
  );
}

function More({ left, onClick }: { left: number; onClick: () => void }) {
  if (left <= 0) return null;
  return (
    <button type="button" className="sim-more" onClick={onClick}>
      {Math.min(left, STEP)}건 더보기 · 남은 {left.toLocaleString("ko-KR")}건
    </button>
  );
}

/** 대응정보(T3Q-13 response) — 통제 · 대피 · 대응조치 */
export function ResponseView({ r, startedAt }: { r: EventResponse | null | undefined; startedAt: string | null | undefined }) {
  const [actionN, setActionN] = useState(STEP);
  const [roadN, setRoadN] = useState(STEP);
  if (!r) return <Note>해당 정보가 제공되지 않습니다.</Note>;
  const actions = r.actions ?? [];
  const roads = r.road_incidents?.items ?? [];
  const sources = r.road_control_breakdown?.by_source ?? [];
  return (
    <>
      <h4 className="evp-sub-h">통제</h4>
      <Note>
        통제 {num(r.road_control_count, "건")}
        {/* 출처 이름이 없으면 「—」 — 원천 코드(source)는 내부 값이라 적지 않는다 */}
        {sources.length > 0 && ` (${sources.map((s) => `${s.label ?? "—"} ${num(s.count, "건")}`).join(" · ")})`}
        {" · "}고속도로 기상 특별상황 {expresswayText(startedAt, r.expressway_weather_incidents)}
      </Note>
      {roads.length > 0 && (
        <table className="evp-table">
          <caption className="sr-only">도로 통제 현황</caption>
          <thead>
            <tr>
              <th scope="col">도로</th>
              <th scope="col">통제</th>
              <th scope="col">시작</th>
              <th scope="col">해제</th>
            </tr>
          </thead>
          <tbody>
            {roads.slice(0, roadN).map((x, i) => (
              <tr key={x.incident_id ?? i} title={x.title ?? undefined}>
                <td className="evp-val">{x.road_name ?? "—"}</td>
                <td>{x.control_kind ?? "—"}</td>
                <td>{minuteText(x.started_at)}</td>
                <td>{minuteText(x.ended_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <More left={roads.length - roadN} onClick={() => setRoadN(roadN + STEP)} />

      <h4 className="evp-sub-h">대피</h4>
      <Note>
        대피 인원 {num(r.evacuation?.persons, "명")} · 재해구호 보고 {num(r.evacuation?.relief_report_count, "건")}
      </Note>
      {r.evacuation?.text && (
        <p className="evp-desc">
          <MaskedText text={r.evacuation.text} />
        </p>
      )}

      <h4 className="evp-sub-h">대응조치</h4>
      {actions.length === 0 ? (
        <Note>—</Note>
      ) : (
        <ol className="evp-tl">
          {actions.slice(0, actionN).map((a, i) => (
            <li key={i}>
              <span className="evp-tl-at">{minuteText(a.when)}</span>
              <p className="evp-tl-desc">
                <MaskedText text={a.action ?? "—"} />
              </p>
              {a.detail && (
                <span className="evp-tl-agency">
                  <MaskedText text={a.detail} />
                </span>
              )}
            </li>
          ))}
        </ol>
      )}
      <More left={actions.length - actionN} onClick={() => setActionN(actionN + STEP)} />
    </>
  );
}

type TraceResult = { total_count?: number | null; items?: FloodTraceDetail[] | null };
const traceReq = (id: string, page: number) => ({ api: "T3Q-30", body: { event_master_id: id, page: { page, size: STEP } } });

/**
 * 사건에 이어진 침수흔적(T3Q-30, event_master_id) — 목록(지구명 / 면적 · 원인 · 기간 두 줄), 처음 5건 + 「{남은 수}건 더보기」로 5건씩.
 * 10건씩 받아 두고 보이는 수가 받은 수를 넘으면 다음 쪽을 받는다. 받다 실패하면 [다시 불러오기]가 같은 쪽을 다시 받는다(쪽을 건너뛰지 않는다).
 */
export function TraceView({ id }: { id: string }) {
  const [shown, setShown] = useState(TRACE_FIRST);
  const [items, setItems] = useState<FloodTraceDetail[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  // 화면이 사라진 뒤(또는 다른 사건)에 온 답은 버린다
  const ticket = useRef(0);

  const load = (page: number) => {
    const mine = ++ticket.current;
    setState("loading");
    fetchT3qData<T3qEnvelope<TraceResult>>(traceReq(id, page)).then(
      (env) => {
        if (mine !== ticket.current) return;
        if (envelopeFailure(env) && env.status !== "NO_RESULT") return setState("error");
        const got = env.result?.items ?? [];
        setItems((old) => [...old.filter((o) => !got.some((n) => n.flood_trace_id === o.flood_trace_id)), ...got]);
        setTotal(env.result?.total_count ?? null);
        setState("ok");
      },
      () => {
        if (mine === ticket.current) setState("error");
      },
    );
  };
  useEffect(() => {
    load(1);
    return () => {
      ticket.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const failed = state === "error";
  if (items.length === 0) {
    return (
      <>
        <Note>{state === "ok" ? "이 사건에 이어진 침수흔적이 없습니다." : stateText(state)}</Note>
        {failed && (
          <button type="button" className="sim-more" onClick={() => load(1)}>
            다시 불러오기
          </button>
        )}
      </>
    );
  }
  const left = traceLeft(total, items.length, shown);
  const more = () => {
    const next = failed ? shown : shown + TRACE_FIRST;
    setShown(next);
    const want = traceNextPage(next, items.length, total, STEP);
    if (want !== null) load(want);
  };
  return (
    <>
      <ul className="evp-cards">
        {items.slice(0, shown).map((t) => (
          <li key={t.flood_trace_id}>
            <b>{t.district_name?.trim() || "—"}</b>
            <span>{traceSubLine(t)}</span>
          </li>
        ))}
      </ul>
      {state === "loading" && <Note>불러오는 중…</Note>}
      {failed && <Note>더 불러오지 못했습니다.</Note>}
      {left > 0 && state !== "loading" && (
        <button type="button" className="sim-more" onClick={more}>
          {failed ? "다시 불러오기" : `${left.toLocaleString("ko-KR")}건 더보기`}
        </button>
      )}
    </>
  );
}

/** 사건의 연관 객체(T3Q-18) 요청 — 관계 종류로 거르면 다음 쪽 여부가 늘 false 라 객체 종류로 거른다(개발서버 similarApi.eventRelations) */
const relatedBody = (id: string, page: number) => ({ source_ids: [id], entity_types: RELATED_TYPES, page, size: 20 });

/** 연관 객체(T3Q-18) — 관계가 명시된 위험지구·시설만. 이름은 그 객체 상세로, [지도에서 보기]는 T3Q 가 도형이 있다고 밝힌 것만 */
export function RelatedView({ id, onObject, onMap }: { id: string; onObject?: (r: RelatedRow) => void; onMap?: (r: RefLike) => void }) {
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<RelatedRow[]>([]);
  const q = useT3qData<T3qEnvelope<KgEventResult>>({ api: "T3Q-18", body: relatedBody(id, page) });
  const hasMore = q.state === "ok" && relatedHasMore(q.data.result);
  useEffect(() => {
    if (q.state !== "ok") return;
    const got = relatedRows(id, q.data.result);
    setRows((old) => [...old, ...got.filter((n) => !old.some((o) => o.id === n.id))]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  return (
    <>
      {rows.length === 0 && <Note>{q.state === "ok" ? "관계 정보가 제공된 객체가 없습니다." : stateText(q.state)}</Note>}
      {rows.length > 0 && (
        <ul className="evp-related">
          {rows.map((r) => (
            <li key={r.id}>
              <span className="evp-chip">{r.type}</span>
              <button type="button" className="lnk" onClick={() => onObject?.(r)} disabled={!onObject}>
                {r.name}
              </button>
              <span className="evp-related-meta">{relatedMeta(r)}</span>
              {r.onMap && onMap && (
                <button type="button" className="lnk evp-related-map" onClick={() => onMap(r.ref)}>
                  지도에서 보기
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {rows.length > 0 && q.state === "loading" && <Note>불러오는 중…</Note>}
      {rows.length > 0 && q.state === "error" && <Note>더 불러오지 못했습니다.</Note>}
      {hasMore && (
        <button type="button" className="sim-more" onClick={() => setPage(page + 1)}>
          연관 객체 더보기
        </button>
      )}
    </>
  );
}
