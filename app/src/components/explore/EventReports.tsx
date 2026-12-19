"use client";
import { useState } from "react";
import { MaskedText } from "../answer/PiiMask";
import { useT3qData, type T3qDataState, type T3qEnvelope } from "@/lib/t3qData";
import {
  EMPTY_REPORT_TEXT, evidenceDocs, missingReports, NO_REPORT_TEXT, PREVIOUS_STEP, REPORT_NOTICE, REPORT_PAGE_SIZE, reportViews,
  type ReportsResult, type ReportView,
} from "@/lib/eventReport";

/**
 * 사건 상세의 「보고서·근거」(Figma SCR-UNE-204002 아코디언 펼침, FUN-UFR-503001) — 개발서버 EventReports(66e0349).
 * 중대본 보고서 요약(가장 최근 1건 + 「이전 보고서」 목록) + 사건의 근거 문서. 판정은 lib/eventReport. 보고서가 없는 사건은 「보고서 없음」.
 * [근거 원문 보기]는 T3Q-19 가 원문 경로를 주지 않아 달지 않는다(lib/evidenceSource — 계획 상세와 같은 규칙).
 * available 은 T3Q-10 available_sections.report — 없다고 한 사건은 묻지 않는다. evidence 는 근거가 없다고 한 사건이면 null.
 */
type EvidenceResult = { items?: { title?: string | null; page?: string | number | null }[] | null };

export default function EventReports({ id, available, evidence }: { id: string; available: boolean; evidence: T3qDataState<T3qEnvelope<EvidenceResult>> | null }) {
  const q = useT3qData<T3qEnvelope<ReportsResult>>(available ? { api: "T3Q-13-reports", id, query: { size: String(REPORT_PAGE_SIZE) } } : null);
  const views = available && q.state === "ok" ? reportViews(q.data.result) : [];
  const partial = available && q.state === "ok" ? missingReports(q.data.result) : null;
  const docs = evidence?.state === "ok" ? evidenceDocs(evidence.data.result?.items ?? []) : [];

  return (
    <div className="rpt">
      <h4 className="rpt-h">중대본 보고서 요약</h4>
      {available && q.state === "loading" ? (
        <p className="evp-note">불러오는 중…</p>
      ) : available && q.state === "error" ? (
        <p>{NO_REPORT_TEXT}</p>
      ) : views.length === 0 ? (
        <p>{EMPTY_REPORT_TEXT}</p>
      ) : (
        <Reports views={views} />
      )}
      {partial && <p className="evp-note">{partial}</p>}

      {evidence?.state === "loading" && <p className="evp-note">불러오는 중…</p>}
      {evidence?.state === "error" && <p className="evp-note">근거를 불러오지 못했습니다.</p>}
      {docs.map((d) => (
        <dl key={d.title}>
          <div className="rpt-doc">
            <dt>근거 문서</dt>
            <dd>{d.title}</dd>
          </div>
          {d.pages && (
            <div className="rpt-doc">
              <dt>페이지</dt>
              <dd>{d.pages}</dd>
            </div>
          )}
        </dl>
      ))}
    </div>
  );
}

/** 가장 최근 1건을 보이고, 나머지는 「이전 보고서」 목록 — 제목을 누르면 그 자리에서 내용을 펼친다 */
function Reports({ views }: { views: ReportView[] }) {
  const [latest, ...previous] = views;
  const [count, setCount] = useState(PREVIOUS_STEP);
  const [opened, setOpened] = useState<string | null>(null);
  const rest = previous.length - count;

  return (
    <>
      <div className="rpt-head">
        <p className="rpt-title">
          <strong>{latest.title}</strong>
          {latest.disclosure && <span className={`dp-badge${latest.nonPublic ? " dp-badge--warn" : ""}`}>{latest.disclosure}</span>}
        </p>
        <p className="rpt-meta">
          {latest.asOf && <span>기준 시각 {latest.asOf}</span>}
          {latest.no && <span>보고 차수 {latest.no}</span>}
        </p>
      </div>
      <p className="rpt-info">
        <InfoIcon />
        {REPORT_NOTICE}
      </p>
      <Body v={latest} />
      {previous.length > 0 && (
        <div className="rpt-prev">
          <p className="rpt-h">이전 보고서 {previous.length}건</p>
          <ul>
            {previous.slice(0, count).map((v) => (
              <li key={v.key}>
                <p className="rpt-row">
                  <button type="button" className="rpt-link" aria-expanded={opened === v.key} onClick={() => setOpened(opened === v.key ? null : v.key)}>
                    {v.title}
                  </button>
                  <span>{[v.asOf && `기준 시각 ${v.asOf}`, v.no].filter(Boolean).join(" · ")}</span>
                </p>
                {opened === v.key && (
                  <div className="rpt-open">
                    <Body v={v} />
                  </div>
                )}
              </li>
            ))}
          </ul>
          {rest > 0 && (
            <button type="button" className="dp-tbtn rpt-btn" onClick={() => setCount(count + PREVIOUS_STEP)}>
              {`${rest}건 더보기`} <span aria-hidden="true">▾</span>
            </button>
          )}
        </div>
      )}
    </>
  );
}

function Body({ v }: { v: ReportView }) {
  return (
    <div>
      {v.headlines.length > 0 && (
        <div className="rpt-block">
          {v.headlines.map((h, i) => (
            <p key={i}>
              <MaskedText text={h} />
            </p>
          ))}
        </div>
      )}
      {v.sections.map((s, i) => (
        <div key={i} className="rpt-block">
          {s.heading && <p className="rpt-sub">{s.heading}</p>}
          {s.lines.map((l, j) => (
            <p key={j}>
              <MaskedText text={l} />
            </p>
          ))}
        </div>
      ))}
    </div>
  );
}

function InfoIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <circle cx="8" cy="8" r="7" fill="currentColor" />
      <path d="M8 7.2v4M8 4.6v.2" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
