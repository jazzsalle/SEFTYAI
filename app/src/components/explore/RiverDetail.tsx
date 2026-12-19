"use client";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import { useT3qData, type T3qEnvelope } from "@/lib/t3qData";
import { detailLoadOf, relationsBody, text, type KgResult } from "@/lib/plan";
import {
  facilities, hasPlan, mitigation, planSource, rainfallTable, riskSections, RIVER_MSG, RIVER_PAGE, riverBasicRows, riverCodeOf, riverPlan,
  riverRelated, riverSub, riverSummaryCells, stationTable, type RiskSection, type RiverKnowledge, type RiverRelated, type Row,
} from "@/lib/river";
import { Accordion, Cells } from "./PlanDetail";
import { useExplore } from "./ExploreCtx";
import { MapIcon } from "./EntityDetail";
import "./detailPanel.css";

/**
 * 하천 상세 패널 (SCR-UNE-206004 · Figma 「[확정] 206000」 · 정의서 UFR-003-001-10 · 기능분해도 FUN-UFR-606001~606008)
 * — 개발서버 features/panel/components/RiverTab.tsx(13d10a0 · e5374b9 · 6959901) 그대로, KRDS 부품은 우리 CSS(detailPanel.css)로.
 * 머리(하천명 · 「하천 구분 · 수계 · 대표 행정구역 외 N곳」 · [지도에서 보기]) · 핵심 요약 3칸 · 아코디언 여덟
 * (기본정보 · 하천기본계획 · 확률강우량 · 치수 대책 · 위험구간 · 측점별 제원 · 하천시설 · 관련 객체).
 * 값은 T3Q-16 · 18 · EXT-01 이 준 것뿐이다. 계획에서 오는 구역은 계획이 없으면 안내 한 줄을 적고, 비어 온 값은 「—」로 적는다.
 * 하천을 찾지 못하면(봉투 NO_RESULT 등) 「하천 정보를 찾을 수 없습니다.」, 받지 못하면 「불러오지 못했습니다」 — 머리 없이 빈 상태 하나만.
 * [지도에서 보기]는 EXT-01 이 이 하천의 도형(river_code)을 줄 때만 선다. 답에 없는 하천이면 지도에 얹어 짚는다(page.tsx showRiverOnMap).
 */
export default function RiverDetail({ id, label }: { id: string; label: string }) {
  const x = useExplore();
  const river = detailLoadOf<RiverKnowledge>(useT3qData<T3qEnvelope<RiverKnowledge>>({ api: "T3Q-16", id, query: { station_limit: "500" } }));
  const relations = detailLoadOf<KgResult>(useT3qData<T3qEnvelope<KgResult>>({ api: "T3Q-18", body: relationsBody(id) }));
  // [지도에서 보기] 판단과 지도에 얹는 열쇠(river_code)가 같도록 T3Q-16 값을 넘긴다 — 받기 전에는 묻지 않는다
  const loaded = river.kind === "ok" ? river.value : null;
  const shape = useRiverShape(id, loaded ? (loaded.river_code ?? null) : undefined);

  // 데이터없음 · 실패 — 머리 없이 빈 상태 하나(Figma 4218:47367)
  if (river.kind === "none" || river.kind === "failed") {
    return (
      <div className="dp-pane dp-empty">
        <p>{river.kind === "none" ? RIVER_MSG.notFound : RIVER_MSG.failed}</p>
      </div>
    );
  }

  const title = text(loaded?.river_name) ?? label;
  const related = relations.kind === "ok" ? riverRelated(relations.value, id) : [];
  const open: Open = {
    onPlan: (p) => x.openDetail("T3Q-17", p.id, p.name),
    onRiver: (r) => x.openDetail("T3Q-16", r.id, r.name),
    onObject: (s) => x.openDetail("T3Q-15", s.id, s.name),
  };
  const items = loaded ? sections(loaded, related, open) : [];
  const onShowMap =
    shape && x.showRiverOnMap
      ? () => x.showRiverOnMap?.({ id, name: title, code: riverCodeOf(id, loaded?.river_code), geometry: shape.geometry, precision: shape.precision })
      : undefined;

  return (
    <div className="dp-pane fadein">
      <header className="dp-head">
        <div className="dp-head-t">
          <h2 className="dp-title">{title}</h2>
          {loaded && riverSub(loaded) && <p className="dp-sub">{riverSub(loaded)}</p>}
        </div>
        {onShowMap && (
          <div className="dp-head-actions">
            <button type="button" className="dp-btn" onClick={onShowMap}>
              <MapIcon />
              지도에서 보기
            </button>
          </div>
        )}
      </header>

      <div className="dp-body">
        {river.kind === "loading" && <p className="plp-note">{RIVER_MSG.loading}</p>}
        {loaded && <Cells cells={riverSummaryCells(loaded)} />}
        {items.length > 0 && <Accordion items={items} />}
      </div>
    </div>
  );
}

/** EXT-01 이 준 하천 도형 — 지도에 얹을 때 그대로 쓴다 */
export interface RiverShape {
  geometry: { type: string; coordinates: unknown };
  precision: string | null;
}

/** 같은 하천 코드는 한 번만 묻는다. 실패는 담지 않는다(다음에 다시) */
const shapeSeen = new Map<string, Promise<RiverShape | null>>();
function fetchRiverShape(id: string, value: string): Promise<RiverShape | null> {
  const hit = shapeSeen.get(value);
  if (hit) return hit;
  type Geo = { envelope?: { result?: { features?: { geometry?: RiverShape["geometry"] | null; properties?: { precision?: string | null } }[] } | null } };
  const pending = api<Geo>("/api/t3q/geometry", { method: "POST", json: { items: [{ ref: `river:${id}`, key: "river_code", value }] } })
    .then((r) => {
      const f = (r?.envelope?.result?.features ?? []).find((ft) => ft?.geometry);
      return f?.geometry ? { geometry: f.geometry, precision: f.properties?.precision ?? null } : null;
    })
    .catch(() => {
      shapeSeen.delete(value);
      return null;
    });
  shapeSeen.set(value, pending);
  return pending;
}

/**
 * 하천 도형이 있는가(EXT-01, 개발서버 usePlan.useRiverShape) — [지도에서 보기]는 도형을 받을 때만 단다.
 * 받는 중·못 받음은 「없음」과 같게 다룬다(단추를 달지 않는다). code 가 undefined 면(T3Q-16 을 받기 전) 묻지 않는다.
 */
function useRiverShape(id: string, code: string | null | undefined): RiverShape | null {
  const value = code === undefined ? null : riverCodeOf(id, code);
  const [got, setGot] = useState<{ value: string; shape: RiverShape | null } | null>(null);
  useEffect(() => {
    if (!value) return;
    let alive = true;
    void fetchRiverShape(id, value).then((shape) => {
      if (alive) setGot({ value, shape });
    });
    return () => {
      alive = false;
    };
  }, [id, value]);
  return got && got.value === value ? got.shape : null;
}

type Item = { id: string; title: string; content: ReactNode };
type Open = {
  onPlan: (plan: { id: string; name: string }) => void;
  onRiver: (river: { id: string; name: string }) => void;
  onObject: (risk: { id: string; name: string }) => void;
};

function sections(r: RiverKnowledge, related: RiverRelated[], open: Open): Item[] {
  const planned = hasPlan(r);
  const noPlan = <p className="plp-note">{RIVER_MSG.noPlan}</p>;
  const plan = riverPlan(r);
  const rain = rainfallTable(r);
  const mit = mitigation(r);
  const risks = riskSections(r);
  const st = stationTable(r);
  const fac = facilities(r);
  const fromPlan = planSource(r);

  const out: Item[] = [
    { id: "basic", title: "기본정보", content: <Rows rows={riverBasicRows(r)} onRiver={open.onRiver} /> },
    {
      id: "plan",
      title: "하천기본계획",
      content: plan ? (
        <dl className="dp-kv">
          <dt>계획명</dt>
          <dd>
            {plan.id ? (
              <button type="button" className="dp-link" onClick={() => open.onPlan({ id: plan.id ?? "", name: plan.name })}>
                {plan.name}
              </button>
            ) : (
              plan.name
            )}
          </dd>
          <RowItems rows={plan.rows} />
        </dl>
      ) : (
        noPlan
      ),
    },
    {
      id: "rainfall",
      title: "확률강우량",
      content: !planned ? noPlan : rain ? <Rainfall table={rain} /> : <p className="plp-note">—</p>,
    },
    {
      id: "mitigation",
      title: "치수 대책",
      content: !planned ? (
        noPlan
      ) : mit.lines.length > 0 ? (
        <>
          {mit.reportScope && <p className="dp-info">{RIVER_MSG.reportScope}</p>}
          <More items={mit.lines} first={RIVER_PAGE.lines} label={(n) => `${n}건 더보기`}>
            {(shown) => (
              <div className="rvp-lines">
                {shown.map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>
            )}
          </More>
          {mit.source && <Source text={mit.source} />}
        </>
      ) : (
        <p className="plp-note">—</p>
      ),
    },
    {
      id: "risk",
      title: "위험구간",
      content:
        risks.length > 0 ? (
          <More items={risks} first={RIVER_PAGE.items} step={RIVER_PAGE.items} label={(n) => `${n}건 더보기`}>
            {(shown) => (
              <div>
                {shown.map((s, i) => (
                  <Risk key={s.id ?? i} section={s} onObject={open.onObject} />
                ))}
              </div>
            )}
          </More>
        ) : (
          <p className="plp-note">—</p>
        ),
    },
    {
      id: "stations",
      title: "측점별 제원",
      content: !planned ? (
        noPlan
      ) : st ? (
        <>
          <div className="rvp-table-wrap rvp-tall">
            <table className="rvp-table">
              <caption className="sr-only">측점별 제원</caption>
              <thead>
                <tr>
                  {st.cols.map((c) => (
                    <th key={c} scope="col">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {st.rows.map((row, i) => (
                  <tr key={i}>
                    {row.map((v, j) => (
                      <td key={st.cols[j]}>{v}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Source
            text={[
              st.total > st.rows.length
                ? `${st.total.toLocaleString("ko-KR")}곳 중 ${st.rows.length.toLocaleString("ko-KR")}곳`
                : `${st.rows.length.toLocaleString("ko-KR")}곳`,
              fromPlan,
            ]
              .filter(Boolean)
              .join(" · 출처 · ")}
            bare
          />
        </>
      ) : (
        <p className="plp-note">{RIVER_MSG.noStations}</p>
      ),
    },
    {
      id: "facilities",
      title: "하천시설",
      content:
        fac.rows.length > 0 ? (
          <>
            {fac.projectScope && <p className="dp-info">{RIVER_MSG.projectScope}</p>}
            <Rows rows={fac.rows} />
          </>
        ) : (
          <p className="plp-note">—</p>
        ),
    },
  ];

  // 이어진 계획·지류가 있을 때만 세운다(606008)
  if (related.length > 0) {
    out.push({
      id: "related",
      title: "관련 객체",
      content: (
        <More items={related} first={RIVER_PAGE.items} step={RIVER_PAGE.items} label={(n) => `${n}건 더보기`}>
          {(shown) => (
            <ul className="dp-list">
              {shown.map((item) => (
                <li key={item.id} className="dp-related">
                  <span className="dp-badge dp-badge--sec">{item.kind === "plan" ? "계획" : "하천"}</span>
                  <span className="dp-related-name">
                    <button type="button" className="dp-link" onClick={() => (item.kind === "plan" ? open.onPlan(item) : open.onRiver(item))}>
                      {item.name}
                    </button>
                  </span>
                  <span className="rvp-rel">{item.relation}</span>
                </li>
              ))}
            </ul>
          )}
        </More>
      ),
    });
  }
  return out;
}

/** 확률강우량 — 관측지점마다 이름 + 표(지속시간 (mm) × 빈도). 처음 두 곳, 나머지는 [관측지점 N곳 더보기]. */
function Rainfall({ table }: { table: NonNullable<ReturnType<typeof rainfallTable>> }) {
  return (
    <>
      <More items={table.sites} first={RIVER_PAGE.sites} label={(n) => `관측지점 ${n}곳 더보기`}>
        {(shown) => (
          <>
            {shown.map((site) => (
              <section key={site.site} className="rvp-site">
                <h4 className="plp-group-h">{site.site}</h4>
                <div className="rvp-table-wrap">
                  <table className="rvp-table">
                    <caption className="sr-only">{`${site.site} 확률강우량`}</caption>
                    <thead>
                      <tr>
                        <th scope="col">지속시간 (mm)</th>
                        {table.periods.map((p) => (
                          <th key={p} scope="col">{`${p}년`}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {site.rows.map((row) => (
                        <tr key={row.duration}>
                          <td>{row.duration}</td>
                          {row.values.map((v, i) => (
                            <td key={table.periods[i]}>{v === null ? "—" : v.toLocaleString("ko-KR")}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
          </>
        )}
      </More>
      {table.sources.length > 0 && <Source text={table.sources.join(", ")} />}
    </>
  );
}

/** 위험구간 한 건 — 위험구간 배지 · 이름(객체 상세 링크) · 「구분 · 길이」, 그 아래 줄들 · 출처. */
function Risk({ section: s, onObject }: { section: RiskSection; onObject: Open["onObject"] }) {
  return (
    <div className="rvp-risk">
      <div className="dp-related">
        <span className="dp-badge dp-badge--sec">위험구간</span>
        <span className="dp-related-name">
          {s.id ? (
            <button type="button" className="dp-link" onClick={() => s.id && onObject({ id: s.id, name: s.name })}>
              {s.name}
            </button>
          ) : (
            s.name
          )}
        </span>
        {s.sub && <span className="rvp-rel">{s.sub}</span>}
      </div>
      <Rows rows={s.rows} />
      {s.source && <Source text={s.source} />}
    </div>
  );
}

/** 처음 first 개, 나머지는 [더보기] — 누르면 step 개씩(없으면 모두) 더 보인다. */
function More<T>({ items, first, step, label, children }: { items: T[]; first: number; step?: number; label: (rest: number) => string; children: (shown: T[]) => ReactNode }) {
  const [shown, setShown] = useState(first);
  const rest = Math.max(items.length - shown, 0);
  return (
    <>
      {children(items.slice(0, shown))}
      {rest > 0 && (
        <div className="dp-after">
          <button type="button" className="dp-tbtn" onClick={() => setShown((n) => (step ? n + step : items.length))}>
            {label(rest)} <span aria-hidden="true">▾</span>
          </button>
        </div>
      )}
    </>
  );
}

/** 출처 캡션 — 「출처 · …」. bare 면 앞말을 붙이지 않는다(글이 이미 갖췄을 때). */
function Source({ text: t, bare = false }: { text: string; bare?: boolean }) {
  return <p className="rvp-src">{bare ? t : `출처 · ${t}`}</p>;
}

/** 항목·값 줄. 상위 하천처럼 하천을 가리키는 줄은 링크다. */
function Rows({ rows, onRiver }: { rows: Row[]; onRiver?: Open["onRiver"] }) {
  return (
    <dl className="dp-kv rvp-kv">
      <RowItems rows={rows} onRiver={onRiver} />
    </dl>
  );
}

function RowItems({ rows, onRiver }: { rows: Row[]; onRiver?: Open["onRiver"] }) {
  return (
    <>
      {rows.map((r) => (
        <Fragment key={r.label}>
          <dt>{r.label}</dt>
          <dd>
            {r.river && onRiver ? (
              <button type="button" className="dp-link" onClick={() => r.river && onRiver(r.river)}>
                {r.value}
              </button>
            ) : (
              r.value
            )}
          </dd>
        </Fragment>
      ))}
    </>
  );
}
