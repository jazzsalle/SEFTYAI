"use client";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import type { RefLike } from "@/lib/mapRef";
import { BLOCK_COLUMNS, fillDetails, floodTraces, keyRefs, loadSummary, sigunguOf, type AnswerSummary } from "@/lib/summary";
import { withBars, type BarLoaders } from "@/lib/summaryBars";
import { fromT3qSummary, type T3qSummary } from "@/lib/t3qSummary";

export type SummaryState = { kind: "none" } | { kind: "loading" } | { kind: "ok"; summary: AnswerSummary };

const BAR_LOADERS: BarLoaders = { detail: fillDetails, traces: floodTraces, columns: BLOCK_COLUMNS };

/*
 * summary 에 없는 막대·점검표 값 채우기는 답(summary 객체)마다 한 번 — 대화창 카드 · 답변 대상 · 패널 탭 · 지도 탭이
 * 같은 답을 함께 그려도 T3Q-15 · T3Q-30 을 한 번만 묻는다
 */
let barsCache = new WeakMap<object, Map<string, Promise<AnswerSummary>>>();
function barsOf(t3q: T3qSummary, refsKey: string, given: AnswerSummary): Promise<AnswerSummary> {
  const byRefs = barsCache.get(t3q) ?? new Map<string, Promise<AnswerSummary>>();
  barsCache.set(t3q, byRefs);
  const hit = byRefs.get(refsKey);
  if (hit) return hit;
  const pending = withBars(given, BAR_LOADERS);
  pending.catch(() => byRefs.delete(refsKey));
  byRefs.set(refsKey, pending);
  return pending;
}
/** 시험용 — 받아 둔 막대 값 비우기 */
export function clearBarsCache() {
  barsCache = new WeakMap();
}

/**
 * 답 하나의 한눈 요약(개발 서버 useSummary) — 같은 refs 면 받아 둔 것을 쓴다.
 *
 * T3Q 가 summary 를 준 답은 개수·목록을 그것으로 바로 그리고, summary 에 없는 막대·점검표 값만 뒤이어 받아 채운다
 * (FUN-UFR-303010 · lib/summaryBars). summary 가 없는 옛 답만 refs 로 조회해 만든다
 */
export function useSummary(refs: RefLike[] | undefined | null, t3q?: T3qSummary | null): SummaryState {
  const fetched = useFetchedSummary(t3q ? null : refs);
  // refs 배열은 그릴 때마다 새로 올 수 있다 — 대상 열쇠가 같으면 같은 답이다
  const refsKey = (refs ?? []).map((r) => r.entity_id ?? r.ref).join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const given = useMemo(() => (t3q ? fromT3qSummary(t3q, refs) : null), [t3q, refsKey]);
  const [filled, setFilled] = useState<{ from: AnswerSummary; summary: AnswerSummary } | null>(null);

  useEffect(() => {
    if (!t3q || !given) return;
    let alive = true;
    barsOf(t3q, refsKey, given)
      .then((summary) => alive && setFilled({ from: given, summary }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [given]);

  if (!t3q) return fetched;
  if (!given) return { kind: "none" };
  return { kind: "ok", summary: filled?.from === given ? filled.summary : given };
}

/** summary 가 없는 옛 답 — refs 의 객체 ID 로 다시 조회해 만든다(lib/summary loadSummary) */
function useFetchedSummary(refs: RefLike[] | undefined | null): SummaryState {
  // 묶을 객체 ID 가 없으면 「만드는 중」을 잠깐도 띄우지 않는다
  const key = useMemo(() => keyRefs(refs ?? []).map((k) => k.id).join(","), [refs]);
  const [state, setState] = useState<SummaryState>(key ? { kind: "loading" } : { kind: "none" });
  useEffect(() => {
    if (!refs?.length || !key) {
      setState({ kind: "none" });
      return;
    }
    let alive = true;
    setState({ kind: "loading" });
    loadSummary(refs)
      .then((summary) => alive && setState(summary ? { kind: "ok", summary } : { kind: "none" }))
      .catch(() => alive && setState({ kind: "none" }));
    return () => {
      alive = false;
    };
    // refs 배열은 그릴 때마다 새로 올 수 있다 — 대상 묶음이 같으면 같은 답이다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state;
}

const names = new Map<string, string>();
const asked = new Set<string>();

/** 시군구 코드(5자리) → 이름. 「연제구 2 · 동래구 1」 처럼 적을 때. 시·도마다 한 단계 아래 목록을 한 번 받아 둔다 */
export function useDistrictNames(summary: AnswerSummary | null): ReadonlyMap<string, string> {
  const [n, bump] = useState(0);
  const sidos = useMemo(() => {
    const set = new Set<string>();
    for (const g of summary?.groups ?? []) for (const r of g.rows) {
      const sig = sigunguOf(r.adminCode);
      if (sig && !names.has(sig)) set.add(sig.slice(0, 2));
    }
    return [...set].sort().join(",");
  }, [summary]);
  useEffect(() => {
    const todo = sidos ? sidos.split(",").filter((s) => !asked.has(s)) : [];
    let alive = true;
    for (const sido of todo) {
      asked.add(sido);
      api<{ items: { code: string; name: string }[] }>(`/api/regions?level=sigungu&parent=${sido}`)
        .then((r) => {
          for (const it of r.items) names.set(it.code, it.name);
          if (alive) bump((x) => x + 1);
        })
        .catch(() => asked.delete(sido));
    }
    return () => {
      alive = false;
    };
  }, [sidos]);
  return useMemo(() => new Map(names), [n]);
}
