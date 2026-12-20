"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type OlMap from "ol/Map";
import { useSession } from "@/lib/session";
import { baseKey } from "@/lib/baseRegion";
import { api } from "@/lib/api";
import { detailIdOf, hasDetail, sameObject, type RefLike } from "@/lib/mapRef";
import { fetchT3qData } from "@/lib/t3qData";
import { floodTraceBody, floodTraceId, floodTraceItem, isFloodTrace } from "@/lib/floodTrace";
import { isRiverRef, riverIdOf } from "@/lib/river";
import { eventIdOf } from "@/lib/eventRef";
import { detailAvailable } from "@/lib/detailAvailable";
import { shouldRescueFocus } from "@/lib/focusReturn";
import { isClosable, tabTitles } from "@/lib/panelTabs";
import type { PanelTab } from "./ExploreCtx";
import { useExplore } from "./ExploreCtx";
import { DEFAULT_LAYERS, type Basemap, type MapFeature, type MissingItem } from "../map/MapView";
import { keepBasemap, keptBasemap } from "@/lib/mapMemory";
import MapLegendPanel from "../map/MapLegendPanel";
import { useAdminNames } from "../map/useAdminNames";
import { useFloodMapFacts, useMapDecor } from "../map/useMapDecor";
import SopPane from "../sop/SopPane";
import { DocPane } from "../sop/DocPane";
import DetailPane from "./DetailPane";
import EvidencePane from "./EvidencePane";
import PosterSummary, { type SummarySource } from "../summary/PosterSummary";
import MapSummary from "../summary/MapSummary";
import RainSlider from "../map/RainSlider";
import EventLayer from "../map/EventLayer";
import SatelliteLayer from "../map/SatelliteLayer";
import { useEventPins } from "../map/useEventPins";

const MapView = dynamic(() => import("../map/MapView"), { ssr: false, loading: () => <div className="olmap" /> });

/** 우측 패널 (Figma 201005·207001) — 지도 · 한눈 요약(개발 서버 시안 2) · 대응절차(지자체 고정) · 상세 · 매뉴얼 원문 */
interface Props {
  tabs: PanelTab[];
  active: string;
  setActive: (k: string) => void;
  close: (k: string) => void;
  closeAll: () => void;
  /** [모두 닫기] — 상세 탭을 한 번에 닫는다. 붙박이 탭은 남는다(개발서버 SidePanel onCloseAll) */
  closeTabs?: () => void;
  features: MapFeature[];
  activeJobId: string | null;
  focusToken: number;
  areaToken?: number;
  sopFocus?: { id: string; n: number };
  /** 지금 지도가 그리는 답(턴·브리핑)의 열쇠 — 바뀌면 거르기·구 거르기를 푼다 */
  mapScope?: string;
  /** 도형을 못 받은 대상 수 */
  missing?: number;
  /** 도형을 못 받은 대상(지도 대체정보 「· 공간정보 없음」 줄) */
  missingItems?: MissingItem[];
  /** 조회결과 위치 상태 */
  resultStatus?: "loading" | "failed" | null;
  /** 「한눈 요약」이 그릴 답 */
  summary?: SummarySource | null;
  /** 「객체 참조」 — 켜면 지도 누르기가 집기 */
  picking?: boolean;
  onPicking?: (on: boolean) => void;
  pickedIds?: ReadonlySet<string>;
  onTogglePick?: (f: MapFeature) => void;
  /** 지도가 보여 주는 답의 열쇠(lib/mapAnswerKey) — 강우막대가 열린 채 새 답이 오거나 다른 답을 고르면 막대를 닫는다 */
  answerKey?: string;
  /** 바뀌면 지도에서 잰 거리·면적·반경을 모두 지운다(lib/measure measureResetKey — 새 대화·기준지역·고른 답) */
  measureKey?: string;
}

export default function RightPanel(p: Props) {
  const x = useExplore();
  const tab = p.tabs.find((t) => t.key === p.active) ?? p.tabs[0];
  // 요약 이름을 누르면 지도에서 그 자리로, 위치가 없으면 상세 탭(개발 서버 openEntity)
  const onEntity = (r: RefLike) => p.summary && x.openEntity(p.summary.jobId, r);
  // 고른 탭이 탭 목록 밖으로 밀려 있으면 보이게 민다 — 상세 탭이 많아진 뒤 [지도]·[한눈 요약]으로 돌아와도 그 탭이 보이게
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const l = list.current;
    const on = l?.querySelector<HTMLElement>(".rtab.on");
    if (!l || !on) return;
    const a = on.getBoundingClientRect().left - l.getBoundingClientRect().left + l.scrollLeft;
    if (a < l.scrollLeft) l.scrollLeft = a;
    else if (a + on.offsetWidth > l.scrollLeft + l.clientWidth) l.scrollLeft = a + on.offsetWidth - l.clientWidth;
  }, [tab?.key, p.tabs.length]);
  // 탭을 닫거나 바꿔 초점을 쥐던 요소가 없어지면 지금 탭 단추로 옮긴다 — 문서 처음으로 돌아가지 않게(KWCAG 2.2 6.1.2)
  const lastFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (shouldRescueFocus(lastFocus.current, document.activeElement, document.body)) list.current?.querySelector<HTMLElement>(".rtab.on .rtab-b")?.focus();
  }, [tab?.key, p.tabs.length]);
  // 이름이 같은 탭은 갈래(없으면 객체 ID)를 붙여 가른다(개발서버 panelTabs.tabTitles)
  const titles = tabTitles(p.tabs);
  const closable = p.tabs.filter(isClosable);
  return (
    <aside className="rpanel" aria-label="우측 패널" onFocus={(e) => { lastFocus.current = e.target; }}>
      {/* 개발서버 SidePanel panel-head — 탭이 넘치면 좌우로 밀어서 본다 · [모두 닫기]·[패널 접기]는 밖에 고정 */}
      <div className="rtabs">
        <div className="rtabs-list" role="group" aria-label="열린 탭" ref={list}>
          {p.tabs.map((t) => {
            const name = titles.get(t.key) ?? t.title;
            return (
              <div key={t.key} className={`rtab${t.key === tab?.key ? " on" : ""}`}>
                <button type="button" aria-current={t.key === tab?.key} className="rtab-b" title={name} onClick={() => p.setActive(t.key)}>
                  {name}
                </button>
                {/* 붙박이 탭(지도·한눈 요약·대응절차)은 닫지 않는다 */}
                {isClosable(t) && (
                  <button type="button" className="x" aria-label={`${name} 탭 닫기`} onClick={() => p.close(t.key)}>
                    <CloseIcon />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {/* 닫을 수 있는 탭이 둘 이상일 때만 — 하나면 그 탭의 × 와 같다 */}
        {p.closeTabs && closable.length > 1 && (
          <button type="button" className="panel-collapse panel-close-all" onClick={p.closeTabs} title="상세 탭 모두 닫기(지도·한눈 요약은 남습니다)">
            모두 닫기
          </button>
        )}
        <button type="button" className="panel-collapse" onClick={p.closeAll} title="패널 접기">
          패널 접기
          <ChevronIcon dir="right" />
        </button>
      </div>
      {/* 지도는 탭을 바꿔도 상태 유지 */}
      <div className={`rbody map ${tab?.kind === "map" ? "" : "hide"}`}>
        <MapPanel {...p} />
      </div>
      {tab && tab.kind !== "map" && (
        <div className={`rbody ${tab.kind === "summary" ? "summary" : ""}`} key={tab.key}>
          {/* 한눈 요약의 재난 사건을 누르면 위치가 있으면 지도, 없으면 사건 상세 탭(개발서버 SidePanel onEvent) */}
          {tab.kind === "summary" && <PosterSummary source={p.summary ?? null} onEntity={onEntity} onEvent={(ev) => p.summary && x.openEvent(p.summary.jobId, { ...ev, ctx: p.summary.eventCtx ?? null })} />}
          {tab.kind === "sop" && <SopPane focus={p.sopFocus} />}
          {tab.kind === "doc" && tab.citation && <DocPane c={tab.citation} />}
          {tab.kind === "evidence" && tab.evidence && (
            <EvidencePane jobId={tab.evidence.jobId} row={tab.evidence.row} rows={tab.evidence.rows} view={tab.evidence.view} onPick={(r) => x.openEvidence(tab.evidence!.jobId, r, tab.evidence!.rows)} />
          )}
          {tab.kind === "detail" && tab.detail && <DetailPane apiId={tab.detail.api} id={tab.detail.id} label={tab.detail.label} ctx={tab.detail.ctx} hasGeometry={geometryKnown(p, tab.detail.ctx)} features={p.features} />}
        </div>
      )}
    </aside>
  );
}

/** 개발서버 SidePanel ChevronIcon — 16px 꺾쇠 */
export function ChevronIcon({ dir }: { dir: "left" | "right" }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d={dir === "right" ? "m6 3.5 5 4.5-5 4.5" : "m10 3.5-5 4.5 5 4.5"} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** 개발서버 SidePanel CloseIcon — 12px × */
function CloseIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

/**
 * 상세 탭의 대상이 지도에 찍히는지 — 개발서버 SidePanel geometryKnown: 위치를 받는 중·실패면 모름(null),
 * 지도가 그리는 그 답의 대상 가운데 있으면 true, 그 답의 대상은 그렸는데 이것만 없으면(도형 없음) false, 그 답을 안 그리면 모름
 */
export function geometryKnown(p: Pick<Props, "features" | "resultStatus">, ctx: Record<string, unknown> | null | undefined): boolean | null {
  const job = ctx?.mapJob;
  const ref = ctx?.mapRef;
  if (typeof job !== "string" || typeof ref !== "string" || p.resultStatus) return null;
  if (p.features.some((f) => f.jobId === job && f.ref === ref)) return true;
  return p.features.some((f) => f.jobId === job) ? false : null;
}

/** 상세(T3Q-15 · 침수흔적은 T3Q-30) 유무 — 객체 ID 마다 한 번 묻는다. 못 물으면(통신 실패) 다음에 다시 */
const detailSeen = new Map<string, Promise<boolean>>();
function refHasDetail(r: RefLike | undefined): Promise<boolean> {
  if (!r) return Promise.resolve(false);
  // 갈래마다 묻는 조회가 다르다(개발서버 detailAvailable) — 재난 사건은 사건 상세(T3Q-10), 하천은 하천 상세(T3Q-16)로 늘 열고
  // (없으면 탭이 없다고 적는다 · FUN-UFR-606001), 침수흔적은 T3Q-30, 그 밖은 T3Q-15
  return detailAvailable(r, { isEvent: (e) => eventIdOf(e) !== null, isRiver: isRiverRef, isFloodTrace, floodTrace: traceHasDetail, riskObject: riskHasDetail });
}
/** 침수흔적 — 상세 탭과 같은 조회라 받은 것을 탭이 다시 쓴다(개발서버 a4cb228) */
function traceHasDetail(r: RefLike): Promise<boolean> {
  const ft = floodTraceId(r);
  if (!ft) return Promise.resolve(false);
  return fetchT3qData<{ result?: unknown }>({ api: "T3Q-30", body: floodTraceBody(ft) })
    .then((e) => !!floodTraceItem(e?.result, ft))
    .catch(() => false);
}
function riskHasDetail(r: RefLike): Promise<boolean> {
  const id = detailIdOf(r);
  if (!id) return Promise.resolve(false);
  const hit = detailSeen.get(id);
  if (hit) return hit;
  const pending = api<{ envelope: { status?: string; result?: Record<string, unknown> | null } }>("/api/t3q/data", { method: "POST", json: { api: "T3Q-15", id } })
    .then(({ envelope: e }) => {
      const o = e?.result;
      if (!o || e.status !== "SUCCESS") return false;
      const risk = (o as { risk?: { name?: unknown } }).risk;
      return sameObject(r.display_name, (o as { name?: unknown }).name ?? risk?.name) && hasDetail(o);
    })
    .catch(() => {
      detailSeen.delete(id);
      return false;
    });
  detailSeen.set(id, pending);
  return pending;
}

function MapPanel(p: Props) {
  const { cond } = useSession();
  const x = useExplore();
  // 위성·일반 — 패널을 접었다 펴도 그대로(lib/mapMemory, 2026-11-25)
  const [basemap, setBasemapState] = useState<Basemap>(keptBasemap);
  const setBasemap = (b: Basemap) => {
    keepBasemap(b);
    setBasemapState(b);
  };
  const scope = p.mapScope ?? p.activeJobId ?? "";
  // 범례 거르기·구 거르기 — 지도가 그리는 답이 바뀌면 풀린다(개발 서버)
  const [filt, setFilt] = useState<{ scope: string; key: string | null }>({ scope: "", key: null });
  const filter = filt.scope === scope ? filt.key : null;
  const setFilter = (key: string | null) => setFilt({ scope, key });
  const [areaPick, setAreaPick] = useState<{ scope: string; label: string; ids: ReadonlySet<string> } | null>(null);
  const area = areaPick?.scope === scope ? areaPick : null;
  // 「지도 표시」(SCR-UNE-207002) 갈래 켜고 끄기는 뺐다(개발서버 e9f6fd2 — 범례 거르기와 겹치고 옛 분류라 범례와 이름이 달랐다)
  const [olMap, setOlMap] = useState<OlMap | null>(null);
  const [summaryOn, setSummaryOn] = useState(false);
  /**
   * 답변 대상을 덮는 보기 — 「비가 이만큼 오면」(rain)과 위성영상(sat = 사건 대상 열쇠). 둘은 함께 서지 않는다.
   * 열린 동안 답변 표식·범례 띠·구 거르기 칩을 숨기고, 닫히면 되돌린다(개발서버 MapPane overlayOn)
   */
  const [cover, setCover] = useState<{ rain: boolean; sat: string | null; byUser: boolean }>({ rain: false, sat: null, byUser: false });
  const onRain = useCallback((on: boolean, byUser: boolean) => {
    setCover((c) => (on || c.rain ? { rain: on, sat: null, byUser } : c));
    if (on) setOpened(null);
  }, []);
  /** 펼친 재난사건(정의서 UFR-004-002-01) — 새 답·다른 답이면 접힌다(scope·answerKey 가 달라지면 무효) */
  const [opened, setOpened] = useState<{ at: string; key: string } | null>(null);
  const openAt = `${scope}|${p.answerKey ?? ""}`;
  const adminNames = useAdminNames(p.features);
  // 분류(세부 종류·표식)와 침수심 색 — 답의 한눈 요약 값이 먼저, 없는 분류만 T3Q-05 로(개발서버 useMapCategories · depths)
  const decor = useMapDecor(p.features, p.summary?.t3q);
  const mapFeatures = useEventPins(decor.features);
  const openEv = (opened?.at === openAt && mapFeatures.find((f) => f.key === opened.key && f.event)) || null;
  const satOn = !!openEv && cover.sat === openEv.key;
  const rainOn = cover.rain;
  // 사건 펼치기 — 위성영상·요약 보기를 끄고 그 사건으로(범위는 EventLayer 가 맞춘다)
  const openEvent = (f: MapFeature) => {
    setCover((c) => (c.sat ? { ...c, sat: null, byUser: false } : c));
    setSummaryOn(false);
    setOpened({ at: openAt, key: f.key });
  };
  // 위성영상을 켠 채 대상을 짚으면 위성영상을 닫고 그 대상을 보인다(개발서버 closeSat replace) — 숨긴 표식으로 옮겨 가지 않게
  useEffect(() => {
    setCover((c) => (c.sat ? { ...c, sat: null, byUser: false } : c));
  }, [p.focusToken]);
  const selected = useMemo(() => decor.features.find((f) => f.key === x.selectedKey), [decor.features, x.selectedKey]);
  const facts = useFloodMapFacts(selected, p.summary?.t3q);
  // 지도 위 가로 범례가 읽는 것 — 도형이 있는 대상(개발서버 legendFeatures)
  const legendFeatures = useMemo(() => decor.features.filter((f) => f.geometry), [decor.features]);
  const detailOf = useCallback((f: MapFeature) => refHasDetail(f.t3qRef), []);
  const onDetail = useCallback((f: MapFeature) => {
    // 하천 — 하천 상세 탭(T3Q-16). 지도에서 연 하천이라 지도 대상(mapJob·mapRef)을 함께 둔다
    const river = f.t3qRef ? riverIdOf(f.t3qRef) : null;
    if (river) return x.openDetail("T3Q-16", river, f.displayName ?? river, { mapJob: f.jobId, mapRef: f.ref, entityType: f.entityType ?? "RIVER" });
    // 재난 사건 — 사건 상세 탭(T3Q-10). 비교 조건은 이름을 눌렀을 때의 것을 잇는다
    const event = f.t3qRef ? eventIdOf(f.t3qRef) : null;
    if (event) return x.openDetail("T3Q-10", event, f.displayName ?? event);
    const trace = f.t3qRef && isFloodTrace(f.t3qRef);
    const id = f.t3qRef ? (trace ? floodTraceId(f.t3qRef) : detailIdOf(f.t3qRef)) : null;
    // 지도에서 연 대상 — 상세 머리 [지도에서 보기]가 이 점으로 돌아온다(개발서버 EntityTab onShowMap). 침수흔적은 T3Q-30(개발서버 a4cb228)
    const apiId = trace ? "T3Q-30" : "T3Q-15";
    if (id) x.openDetail(apiId, id, f.displayName ?? id, { mapJob: f.jobId, mapRef: f.ref, entityType: f.entityType ?? null });
  }, [x]);
  // 말풍선 「답변에서 보기」 — 그 답변의 대상 목록(없으면 답변 머리)으로
  const locate = (f: MapFeature) => {
    const el = document.getElementById(`refs-${f.jobId}`) ?? document.getElementById(`job-${f.jobId}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    el?.focus({ preventScroll: true });
  };
  const nPicked = p.pickedIds?.size ?? 0;
  // 위성영상 처음 보는 곳 — 기준지역이 속한 시·도. 전국이면 null
  const startSido = cond.base ? { code: cond.base.sido.code.slice(0, 2), name: cond.base.sido.name } : null;
  return (
    // 개발서버 MapPane .map-pane — 알림 → 범례 띠 → 지도 칸 → 지도 대체정보를 세로로 쌓는다(MapView 가 그린다)
    <div className="map-pane">
      <MapView
        region={cond.region}
        baseCode={baseKey(cond.base)}
        areaToken={p.areaToken}
        features={mapFeatures}
        activeJobId={p.activeJobId}
        selectedKey={x.selectedKey}
        focusToken={p.focusToken}
        basemap={basemap}
        layers={DEFAULT_LAYERS}
        onSelect={(k) => {
          const ev = mapFeatures.find((f) => f.key === k && f.event);
          if (ev) openEvent(ev);
          else x.selectOnMap(k);
        }}
        openEvent={openEv?.key ?? null}
        onOpenEvent={openEvent}
        filter={filter}
        onLocate={locate}
        onBasemap={setBasemap}
        picking={p.picking}
        pickedIds={p.pickedIds}
        onTogglePick={p.onTogglePick}
        areaIds={area?.ids ?? null}
        summaryOn={summaryOn}
        scope={scope}
        adminNames={adminNames}
        detailOf={detailOf}
        onDetail={onDetail}
        facts={facts}
        missing={p.missing}
        missingItems={p.missingItems}
        resultStatus={p.resultStatus}
        onMap={setOlMap}
        cover={{ on: rainOn || satOn, byUser: cover.byUser }}
        measureKey={p.measureKey}
        onPicking={p.onPicking}
        top={
          // 지도 범례 — 지도 위 가로 띠(개발서버 POC MapLegendPanel). 요약 보기·강우막대·위성영상 중에는 숨김
          !summaryOn && !rainOn && !satOn && legendFeatures.length > 0 && (
            <MapLegendPanel features={legendFeatures} filter={filter} onFilter={setFilter} boundary={DEFAULT_LAYERS.boundary} dimOthers={false} depths={decor.depths} />
          )
        }
      >
        {/* 사건을 펼친 동안은 사건 띠의 [요약 보기]가 대신한다(같은 자리 왼쪽 위) */}
        {!openEv && (
          <MapSummary
            map={olMap}
            source={p.summary ?? null}
            onActive={setSummaryOn}
            onRegion={(r) => setAreaPick({ scope, label: r.label, ids: new Set(r.ids) })}
          />
        )}
        {openEv?.event && olMap && !summaryOn && (
          <EventLayer
            key={openEv.key}
            map={olMap}
            eventId={openEv.event.id}
            event={openEv}
            satOn={satOn}
            onSat={(on) => setCover({ rain: false, sat: on ? openEv.key : null, byUser: !on })}
            onAll={() => {
              setCover((c) => ({ ...c, sat: null, byUser: false }));
              setOpened(null);
            }}
            onDetail={() => onDetail(openEv)}
            onTrace={(t) => x.openDetail("T3Q-30", t.flood_trace_id, t.district_name ?? t.flood_trace_id)}
          />
        )}
        {satOn && openEv?.event && olMap && (
          <SatelliteLayer
            key={openEv.event.id}
            map={olMap}
            eventId={openEv.event.id}
            eventName={openEv.displayName ?? openEv.event.id}
            startSido={startSido}
          />
        )}
        {/* 「비가 이만큼 오면」 — 지도 오른쪽 위 단추는 늘 있고, 누르면 기준지역으로 요청한다(정의서 UFR-004-002-03). 요약 보기 중에는 막는다 */}
        <RainSlider
          map={olMap}
          base={cond.base ?? null}
          disabled={summaryOn}
          answerKey={p.answerKey}
          focusAt={p.focusToken}
          onShownChange={onRain}
        />
        {area && !summaryOn && !rainOn && !openEv && (
          <p className="map-area-chip" role="status">
            {area.label}
            <button type="button" onClick={() => setAreaPick(null)} aria-label="구 거르기 풀기">×</button>
          </p>
        )}
        {/* 「객체 참조」 — 켜면 지도에서 누른 대상을 다음 질문의 참조로 집는다(개발 서버 map-pickmode) */}
        {p.onPicking && (
          <label className={`map-pickmode${p.picking ? " is-on" : ""}`}>
            <input type="checkbox" checked={!!p.picking} onChange={(e) => p.onPicking?.(e.target.checked)} />
            객체 참조
            {nPicked > 0 && <span className="map-pickmode-count">{nPicked}</span>}
          </label>
        )}
      </MapView>
    </div>
  );
}
