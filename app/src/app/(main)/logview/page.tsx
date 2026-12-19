"use client";
/**
 * 추적로그 조회 /logview (FUN-UFR-907003) — 개발서버 TraceLogPage. 메뉴에 두지 않고 주소로만 연다. 읽기 전용.
 * 다른 점: 개발서버는 서버 디스크의 날짜별 파일, 우리는 DB 에 쌓인 기록을 날짜별로 묶은 것이다(lib/server/traceLog) — 크기 대신 건수를 적는다.
 */
import "./logview.css";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { usePageTitle } from "@/lib/pageTitle";
import { useSession } from "@/lib/session";
import { countLabel, dateLabel, type TraceLogContent, type TraceLogDay } from "@/lib/traceLog";

export default function LogViewPage() {
  usePageTitle("추적로그");
  const { account } = useSession();
  // 실제 권한 검사는 서버가 한다(requireOperator)
  const allowed = account?.role === "운영자";
  const [files, setFiles] = useState<TraceLogDay[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [opened, setOpened] = useState<TraceLogContent | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    setError(null);
    try {
      setFiles(await api<TraceLogDay[]>("/api/trace-logs"));
    } catch {
      setError("로그 파일 목록을 불러오지 못했습니다.");
    }
  }, []);
  const open = useCallback(async (date: string) => {
    setError(null);
    setPicked(date);
    setOpened(null);
    try {
      setOpened(await api<TraceLogContent>(`/api/trace-logs/${date}`));
    } catch {
      setError("로그 파일을 불러오지 못했습니다.");
    }
  }, []);
  useEffect(() => {
    if (allowed) void loadList();
  }, [allowed, loadList]);

  // 늦게 온 다른 날짜의 내용은 보이지 않는다
  const shown = opened && opened.date === picked ? opened : null;
  return (
    <main id="main-content" tabIndex={-1} className="trace-body">
      <h1 className="trace-title">추적로그</h1>
      {!allowed ? (
        <p role="alert">접근 권한이 없습니다. 시스템 운영자 계정만 추적로그를 볼 수 있습니다.</p>
      ) : (
        <>
          {error && <p role="alert">{error}</p>}
          <div className="trace-columns">
            <section className="trace-files" aria-labelledby="trace-files-title">
              <div className="trace-head">
                <h2 id="trace-files-title">로그 파일</h2>
                <button type="button" onClick={() => { void loadList(); if (picked) void open(picked); }}>새로고침</button>
              </div>
              {files?.length === 0 && <p>로그 파일이 없습니다.</p>}
              <ul>
                {files?.map((f) => (
                  <li key={f.date}>
                    <button type="button" className="trace-file" aria-current={f.date === picked} onClick={() => void open(f.date)}>
                      <span>{dateLabel(f.date)}</span>
                      <span>{countLabel(f.count)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
            <section className="trace-view" aria-labelledby="trace-view-title">
              <div className="trace-head">
                <h2 id="trace-view-title">{picked ? `${dateLabel(picked)} 내용` : "내용"}</h2>
              </div>
              {!picked && <p>파일을 선택하면 내용이 나타납니다.</p>}
              {shown?.truncated && <p>파일이 커서 뒷부분만 표시합니다.</p>}
              {shown && shown.content === "" && <p>기록된 내용이 없습니다.</p>}
              {/* 키보드로 스크롤할 수 있어야 한다(KWCAG 2.2 6.1.1) */}
              {shown && shown.content !== "" && <pre tabIndex={0} aria-labelledby="trace-view-title">{shown.content}</pre>}
            </section>
          </div>
        </>
      )}
    </main>
  );
}
