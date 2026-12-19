"use client";
import { Fragment, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MaskedText } from "../answer/PiiMask";
import { useT3qData, type T3qEnvelope } from "@/lib/t3qData";
import {
  detailLoadOf, isPlanRef, LINKED_RISK_AREA_LABEL, NO_PLAN_DETAIL, objectEvidenceBody, otherVersions, pageOf, PLAN_PAGE, planBasicRows, planDetailContent,
  planEvidenceRows, planPassage, planRelated, planSourceCaption, planSummary, planSummaryCells, proseList, relationsBody, text,
  type KgResult, type PlanDetail as PlanDetailValue, type PlanEvidenceItem, type PlanRelated, type PlanRow,
} from "@/lib/plan";
import { isRiverRef } from "@/lib/river";
import { isFloodTraceId } from "@/lib/floodTrace";
import type { MapFeature } from "../map/MapView";
import { useExplore } from "./ExploreCtx";
import "./detailPanel.css";

/**
 * 계획지식 상세 패널 (SCR-UNE-206002 · Figma 「[확정] 206000」 · 개발반영요청 11-25 6번 · FUN-UFR-604002~604006)
 * — 개발서버 features/panel/components/PlanTab.tsx(05e69d7 · be5a3f2 · 01e6422 · 283eafc · 2fb3a64) 그대로, KRDS 부품은 우리 CSS(detailPanel.css)로.
 * 위에서 아래로 머리(계획명 · 「계획유형 · 대상지역」) · 계획요약 상자 · 핵심 요약 칸 · 아코디언 넷(기본정보 · 상세내용 · 관련 객체 · 근거).
 * 아코디언은 모두 접힌 채로 선다(ECA 행 317). 값은 T3Q-17 · 18 · 19 가 준 것뿐이다 — 안 준 칸·줄·구역은 숨긴다(lib/plan).
 * features = 지금 지도에 실린 대상 — 관련 객체의 [지도에서 보기]는 지도에 실린 것과 T3Q-18 이 도형 열쇠를 준 것에 단다(ECA 행 322 · T3Q v1.1).
 */
export default function PlanDetail({ id, label, features = [] }: { id: string; label: string; features?: MapFeature[] }) {
  const x = useExplore();
  const plan = detailLoadOf<PlanDetailValue>(useT3qData<T3qEnvelope<PlanDetailValue>>({ api: "T3Q-17", id }));
  const relations = detailLoadOf<KgResult>(useT3qData<T3qEnvelope<KgResult>>({ api: "T3Q-18", body: relationsBody(id) }));
  const evidence = detailLoadOf<{ items?: PlanEvidenceItem[] }>(useT3qData<T3qEnvelope<{ items?: PlanEvidenceItem[] }>>({ api: "T3Q-19", body: objectEvidenceBody(id) }));

  const loaded = plan.kind === "ok" ? plan.value : null;
  const title = text(loaded?.name) ?? label;
  const sub = loaded ? [text(loaded.plan_type), text(loaded.target_area)].filter(Boolean).join(" · ") : "";
  const related = relations.kind === "ok" ? planRelated(relations.value, id) : [];
  const evidenceItems = evidence.kind === "ok" ? (evidence.value.items ?? []) : [];

  const items: { id: string; title: string; content: ReactNode }[] = [];
  if (loaded) {
    const versions = otherVersions(loaded);
    // 「다른 판」은 「판」 바로 뒤, 「연결 위험지구 수」 앞이다(전달 문서 6번 · ECA 행 317).
    const basic = planBasicRows(loaded);
    const tail = basic.filter((r) => r.label === LINKED_RISK_AREA_LABEL);
    items.push({
      id: "basic",
      title: "기본정보",
      content: (
        <Rows rows={basic.filter((r) => r.label !== LINKED_RISK_AREA_LABEL)}>
          {versions.length > 0 && (
            <>
              <dt>다른 판</dt>
              <dd className="plp-versions">
                {versions.map((v) => (
                  <button key={v.id} type="button" className="dp-link" onClick={() => x.openDetail("T3Q-17", v.id, v.label)}>
                    {v.label}
                  </button>
                ))}
              </dd>
            </>
          )}
          {tail.map((r) => (
            <Fragment key={r.label}>
              <dt>{r.label}</dt>
              <dd>
                <MaskedText text={r.value} />
              </dd>
            </Fragment>
          ))}
        </Rows>
      ),
    });
    items.push({ id: "detail", title: "상세내용", content: <DetailSection content={planDetailContent(loaded)} passage={planPassage(loaded)} caption={(l) => planSourceCaption(loaded, l)} /> });
    // 명시된 관계가 있을 때만 영역을 세운다(ECA 행 321).
    if (related.length > 0) items.push({ id: "related", title: "관련 객체", content: <RelatedSection items={related} features={features} /> });
    if (evidenceItems.length > 0) items.push({ id: "evidence", title: "근거", content: <EvidenceSection items={evidenceItems} /> });
  }

  const summary = loaded ? planSummary(loaded) : null;
  const cells = loaded ? planSummaryCells(loaded) : [];

  return (
    <div className="dp-pane fadein">
      <header className="dp-head">
        <div className="dp-head-t">
          <h2 className="dp-title">{title}</h2>
          {sub && <p className="dp-sub">{sub}</p>}
        </div>
      </header>

      <div className="dp-body">
        {plan.kind === "loading" && <p className="plp-note">상세 정보를 불러오는 중입니다…</p>}
        {plan.kind === "none" && <p className="plp-note">계획 상세 정보를 찾을 수 없습니다.</p>}
        {plan.kind === "failed" && <p className="plp-note">계획 상세 정보를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.</p>}

        {/* 계획요약 — content.plan_summary 가 있을 때만(목록 summary 로 대신하지 않는다). */}
        {summary && (
          <div className="dp-summary">
            <b>계획요약</b>
            <LongText text={summary} />
            <SourceCaption text={loaded ? planSourceCaption(loaded, "계획요약") : null} />
          </div>
        )}

        {/* 핵심 요약 — 값 없는 칸은 뺀다(ECA 행 312 ④). */}
        <Cells cells={cells} />

        {items.length > 0 && <Accordion items={items} />}
      </div>
    </div>
  );
}

/** 아코디언 — 제목을 누르면 펼침·접힘, 여러 개를 함께 펼 수 있고 처음에는 모두 접힘(KRDS Accordion allowMultiple 자리) */
export function Accordion({ items }: { items: { id: string; title: string; content: ReactNode }[] }) {
  return (
    <div className="dp-acc">
      {items.map((it) => (
        <details key={it.id} className={`dp-acc-item dp-acc-item--${it.id}`}>
          <summary>{it.title}</summary>
          <div className="dp-acc-body">{it.content}</div>
        </details>
      ))}
    </div>
  );
}

/** 핵심 요약 칸 — 값 없는 칸은 부르는 쪽이 뺀다. 칸이 없으면 상자째 숨긴다(개발서버 DetailCells) */
export function Cells({ cells }: { cells: { label: string; value: string }[] }) {
  if (cells.length === 0) return null;
  return (
    <dl className="dp-cells">
      {cells.map((c) => (
        <div key={c.label} className="dp-cell">
          <dt>{c.label}</dt>
          <dd>{c.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 항목·값 줄. 값 없는 줄은 lib 이 이미 뺐다. */
function Rows({ rows, children }: { rows: PlanRow[]; children?: ReactNode }) {
  return (
    <dl className="dp-kv">
      {rows.map((r) => (
        <Fragment key={r.label}>
          <dt>{r.label}</dt>
          <dd>
            <MaskedText text={r.value} />
          </dd>
        </Fragment>
      ))}
      {children}
    </dl>
  );
}

/** 상세내용 — 위험원인 · 저감대책(칸마다 바로 아래 출처 캡션) + 고유 항목 구역(소제목 아래 줄) + 관련 구절. 통째로 없으면 안내 한 줄(ECA 행 312). */
function DetailSection({ content, passage, caption }: { content: ReturnType<typeof planDetailContent>; passage: ReturnType<typeof planPassage>; caption: (label: string) => string | null }) {
  if (!content && !passage) return <p className="plp-note">{NO_PLAN_DETAIL}</p>;
  return (
    <>
      {content?.rows.map((r) => (
        <section key={r.label} className="plp-group">
          <h4 className="plp-group-h">{r.label}</h4>
          <LongText text={r.value} />
          <SourceCaption text={caption(r.label)} />
        </section>
      ))}
      {content?.sections.map((s) => (
        <section key={s.title} className="plp-group">
          <h4 className="plp-group-h">{s.title}</h4>
          <Rows rows={s.rows} />
        </section>
      ))}
      {passage && (
        <section className="plp-group">
          <h4 className="plp-group-h">관련 구절{passage.heading ? ` · ${passage.heading}` : ""}</h4>
          <p className="plp-note plp-passage">
            <MaskedText text={passage.text} />
          </p>
        </section>
      )}
    </>
  );
}

/** 긴 글 접기 — 문단은 5줄에서 접고 [더보기], 기호 목록은 3줄 + [N건 더보기](개발서버 01e6422) */
const LIST_FIRST = 3;
function LongText({ text: value }: { text: string }) {
  const items = useMemo(() => proseList(value), [value]);
  const [open, setOpen] = useState(false);
  const [over, setOver] = useState(false);
  const ref = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || open) return;
    const measure = () => setOver(el.scrollHeight > el.clientHeight + 1);
    measure();
    // 접힌 아코디언 안에서는 크기가 0 이다 — 펼쳐지거나 패널 폭이 바뀌면 다시 잰다
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [value, open]);

  if (items) {
    const rest = items.length - LIST_FIRST;
    return (
      <>
        <ul className="plp-prose-list">
          {(open ? items : items.slice(0, LIST_FIRST)).map((line, i) => (
            <li key={i}>
              <MaskedText text={line} />
            </li>
          ))}
        </ul>
        {rest > 0 && !open && <MoreButton label={`${rest}건 더보기`} onClick={() => setOpen(true)} />}
      </>
    );
  }
  return (
    <>
      <p ref={ref} className={`plp-prose${open ? "" : " is-clamped"}`}>
        <MaskedText text={value} />
      </p>
      {(over || open) && <MoreButton label={open ? "접기" : "더보기"} up={open} onClick={() => setOpen(!open)} />}
    </>
  );
}

function MoreButton({ label, up = false, onClick }: { label: string; up?: boolean; onClick: () => void }) {
  return (
    <div className="dp-after">
      <button type="button" className="dp-tbtn" onClick={onClick}>
        {label} <span aria-hidden="true">{up ? "▴" : "▾"}</span>
      </button>
    </div>
  );
}

/** 칸 바로 아래 출처 캡션 — 「출처 · {문서명} · p.{쪽}」 */
function SourceCaption({ text: value }: { text: string | null }) {
  return value ? <p className="plp-source">{value}</p> : null;
}

/**
 * 관련 객체 — 처음 5곳, [{N}건 더보기]로 5곳씩(ECA 행 323).
 * 한 줄 = 객체 유형 배지 · 객체명 링크(상세) · 시군구·관계 이름 · [지도에서 보기]. 지도 단추는 T3Q 가 도형이 있다고 밝혔고 지금 지도에
 * 실렸거나 T3Q-18 이 도형 열쇠를 준 객체일 때만 단다(답에 없던 객체는 지도에 얹는다 · 개발서버 283eafc) — 눌렀는데 빈 지도가 뜨면 담당자가 제 조작을 의심한다(ECA 행 322).
 */
function RelatedSection({ items, features }: { items: PlanRelated[]; features: MapFeature[] }) {
  const x = useExplore();
  const [shown, setShown] = useState(PLAN_PAGE);
  const { visible, rest } = pageOf(items, shown);

  return (
    <>
      <ul className="dp-list">
        {visible.map((item) => {
          const onMap = features.find((f) => f.geometry && f.t3qRef?.entity_id === item.id);
          const place = x.showRefOnMap;
          const asRef = item.map ? { ref: `kg:${item.id}`, entity_type: item.entityType, entity_id: item.id, display_name: item.name, map: item.map } : null;
          const showOnMap = onMap ? () => x.showOnMap(onMap.jobId, onMap.ref) : asRef && place ? () => place(asRef) : null;
          return (
            <li key={item.id} className="dp-related">
              {item.typeLabel && <span className="dp-badge dp-badge--sec">{item.typeLabel}</span>}
              <span className="dp-related-name">
                <button type="button" className="dp-link" onClick={() => openObject(x, item, onMap)}>
                  {item.name}
                </button>
                {item.detail && <small className="dp-related-detail">{item.detail}</small>}
              </span>
              {item.hasGeometry && showOnMap && (
                <button type="button" className="dp-tbtn dp-related-map" onClick={showOnMap}>
                  지도에서 보기
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {rest > 0 && (
        <div className="dp-after">
          <button type="button" className="dp-tbtn" onClick={() => setShown((n) => n + PLAN_PAGE)}>
            {`${rest}건 더보기`} <span aria-hidden="true">▾</span>
          </button>
        </div>
      )}
    </>
  );
}

/**
 * 관련 객체 이름을 누름 — 그 객체의 상세 탭(개발서버 PlanTab onObject → SidePanel onPin: 지도 말풍선 [상세 보기]와 같은 길).
 * 계획은 계획지식 상세(T3Q-17) · 하천은 하천 상세(T3Q-16) · 사건은 사건 상세(T3Q-10) · 침수흔적은 T3Q-30 · 그 밖은 위험·취약 대상 상세(T3Q-15).
 * 지금 지도에 실린 객체면 상세 머리 [지도에서 보기]가 그 점으로 돌아오게 지도 대상(mapJob·mapRef)을 함께 넘긴다.
 */
function openObject(x: ReturnType<typeof useExplore>, item: PlanRelated, onMap: MapFeature | undefined) {
  const ref = { entity_type: item.entityType, entity_id: item.id };
  const ctx = onMap ? { mapJob: onMap.jobId, mapRef: onMap.ref, entityType: item.entityType } : null;
  if (isPlanRef(ref)) return x.openDetail("T3Q-17", item.id, item.name);
  if (isRiverRef(ref)) return x.openDetail("T3Q-16", item.id, item.name, ctx);
  if (item.entityType === "EVENT") return x.openDetail("T3Q-10", item.id, item.name);
  if (isFloodTraceId(item.id)) return x.openDetail("T3Q-30", item.id, item.name, ctx);
  return x.openDetail("T3Q-15", item.id, item.name, ctx);
}

/**
 * 근거 — 문서명 · 페이지 · 절·항목 · 관련 인용(없는 줄 숨김). [근거 원문 보기]는 원문 접근정보가 있을 때만(ECA 행 324, lib/evidenceSource).
 * 지금 계획 근거는 모두 TITLE_ONLY 라 문서명만 서고 단추는 없다(개발서버도 늘 숨는다). 우리 「근거 문서」 탭은 답(jobId) 기준이라
 * 객체 근거를 열 길이 없어 원문 경로가 와도 단추를 달지 않는다 — 판정(canOpenSource)은 lib/evidenceSource 에 옮겨 두었다.
 */
function EvidenceSection({ items }: { items: PlanEvidenceItem[] }) {
  return (
    <ul className="plp-evidence">
      {items.map((item, i) => {
        const rows = planEvidenceRows(item);
        if (rows.length === 0) return null;
        const doc = text(item.evidence_ref) ?? text(item.document_id) ?? `e${i + 1}`;
        return (
          <li key={`${doc}-${i}`} className="plp-evidence-row">
            <Rows rows={rows} />
          </li>
        );
      })}
    </ul>
  );
}
