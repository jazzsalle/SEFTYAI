"use client";
import { Fragment, useState } from "react";
import { ACTION_PAGE_SIZE, actionMeta, actionRows, currentStageLine, remaining, stageHeading, type ActionData, type ActionRow } from "@/lib/actionItems";

/**
 * 답 아래 「대응절차 N건」 — 행동매뉴얼 대응절차를 「실행 순서 · 절차 이름 · 담당 부서 · 대응 단계 · 근거 쪽」으로(개발서버 ActionItems 이식, 시안 1211).
 * 처음 5건, 「N건 더보기」로 5건씩. 매뉴얼이 없는 지역(목록이 비어 옴)은 아무것도 그리지 않는다.
 */
export default function ActionItems({ data, onOpenPage, canOpen }: {
  data: ActionData | null | undefined;
  /** 쪽 단추를 눌렀을 때 — 「근거 문서」 탭을 그 쪽으로 */
  onOpenPage: (row: ActionRow) => void;
  /** 이 줄의 쪽을 패널로 열 수 있나(없으면 글자만) */
  canOpen: (row: ActionRow) => boolean;
}) {
  const rows = actionRows(data);
  const [shown, setShown] = useState(ACTION_PAGE_SIZE);
  if (rows.length === 0) return null;
  const stageLine = currentStageLine(data?.manual);
  const left = remaining(rows.length, shown);
  return (
    <section className="act" aria-label="대응절차">
      <h4 className="act-h">대응절차 {rows.length}건</h4>
      {stageLine && <p className="act-now">{stageLine}</p>}
      <ol className="act-list">
        {rows.slice(0, shown).map((r, i) => {
          const heading = stageHeading(rows, i, stageLine !== null);
          const meta = actionMeta(r);
          return (
            <Fragment key={r.key}>
              {heading && <li className="act-stage" role="presentation">{heading}</li>}
              <li className="act-row">
                <div className="act-main">
                  <b className="act-name">{r.order}. {r.name}</b>
                  {meta && <span className="act-meta">{meta}</span>}
                </div>
                {r.page !== null &&
                  (canOpen(r) ? (
                    <button type="button" className="act-page" title="매뉴얼 원본 이 쪽 보기" onClick={() => onOpenPage(r)}>p.{r.page}</button>
                  ) : (
                    <span className="act-page act-page--off">p.{r.page}</span>
                  ))}
              </li>
            </Fragment>
          );
        })}
      </ol>
      {left > 0 && <button type="button" className="act-more" onClick={() => setShown((n) => n + ACTION_PAGE_SIZE)}>{left}건 더보기 ▾</button>}
    </section>
  );
}
