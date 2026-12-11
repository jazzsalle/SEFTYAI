"use client";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { addPending, arrowDirection, detectArrivals, dropSeen, keepPending, positionOf, type ArrivalTurn, type ViewPosition } from "@/lib/newAnswers";

/**
 * 대화창의 「새 답변 알림」 — 개발서버 hooks/useNewAnswers(871ea5e) 이식(FUN-UFR-303007 · 화면설계서 SCR-UNE-203001 「새 답변 알림」).
 * 사용자가 위로 올려 읽는 동안 아래쪽 질문의 답이 끝나면, 그 답을 「새 답변 n개」 버튼으로 알린다.
 * 버튼을 누르면 <b>먼저 끝난 답부터</b> 하나씩 그 질문 위치로 이동한다. 사용자가 직접 스크롤해 화면에 들어온 답은 본 것으로 치고 알림에서 뺀다.
 * 이미 화면에 보이는 자리에서 끝난 답은 알리지 않는다. 알리는 것은 <b>답 글이 있는</b> 답뿐이다 — 실패·중단은 답이 아니며 그 자리에 알럿이 이미 서 있다.
 * 우리 턴은 data-turn-id 로 가리킨다(개발서버 data-turn-no). listRef = 턴 목록(.thread-turns — 이 목록이 구른다)
 */
export function useNewAnswers(turns: readonly ArrivalTurn<string>[], listRef: RefObject<HTMLElement | null>) {
  const [pending, setPending] = useState<string[]>([]);
  const [direction, setDirection] = useState<"up" | "down">("down");
  const pendingRef = useRef<string[]>([]);
  /** 지난번에 기다리던 중이던 턴들 — 이번에 끝났는지 가리는 기준 */
  const prevRunning = useRef(new Set<string>());

  /** 그 턴의 답이 보이는 영역의 위·안·아래 어디에 있는지. 재지 못하면 null */
  const measure = useCallback(
    (id: string): ViewPosition | null => {
      const list = listRef.current;
      const li = list?.querySelector<HTMLElement>(`[data-turn-id="${id}"]`);
      if (!list || !li) return null;
      const target = li.querySelector<HTMLElement>(".acard.ans") ?? li;
      const box = target.getBoundingClientRect();
      const view = list.getBoundingClientRect();
      // 목록이 스스로 구르면 목록 칸이, 창이 구르는 좁은 화면에서는 창에 걸린 부분이 보이는 영역이다
      return positionOf({ top: box.top, bottom: box.bottom }, { top: Math.max(view.top, 0), bottom: Math.min(view.bottom, window.innerHeight) });
    },
    [listRef],
  );

  const apply = useCallback(
    (next: string[]) => {
      const same = next.length === pendingRef.current.length && next.every((no, i) => no === pendingRef.current[i]);
      pendingRef.current = next;
      if (!same) setPending(next);
      setDirection(arrowDirection(next.length > 0 ? measure(next[0]) : null));
    },
    [measure],
  );

  // 턴이 바뀔 때마다 — 방금 끝난 답을 올리고, 이미 보이게 된 것은 뺀다. 답 카드가 그려진 뒤에 재도록 한 프레임 미룬다
  useEffect(() => {
    const arrivals = detectArrivals(prevRunning.current, turns);
    prevRunning.current = new Set(turns.filter((t) => t.running).map((t) => t.no));
    const frame = requestAnimationFrame(() => {
      const seen = (id: string): ViewPosition => measure(id) ?? "visible";
      apply(dropSeen(addPending(keepPending(pendingRef.current, turns), arrivals, seen), seen));
    });
    return () => cancelAnimationFrame(frame);
  }, [turns, measure, apply]);

  // 스크롤·창 크기 변화 — 직접 굴려서 화면에 들어온 답은 본 것으로 친다
  useEffect(() => {
    const list = listRef.current;
    let frame = 0;
    const refresh = () => {
      if (frame !== 0) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (pendingRef.current.length === 0) return;
        apply(dropSeen(pendingRef.current, (id) => measure(id) ?? "visible"));
      });
    };
    list?.addEventListener("scroll", refresh, { passive: true });
    window.addEventListener("scroll", refresh, { passive: true });
    window.addEventListener("resize", refresh);
    return () => {
      list?.removeEventListener("scroll", refresh);
      window.removeEventListener("scroll", refresh);
      window.removeEventListener("resize", refresh);
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, [listRef, measure, apply]);

  /** 먼저 끝난 답 하나로 이동한다. 이동한 답은 알림에서 빠진다 */
  const goNext = useCallback(() => {
    const [id, ...rest] = pendingRef.current;
    if (id === undefined) return;
    listRef.current?.querySelector<HTMLElement>(`[data-turn-id="${id}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    apply(rest);
  }, [listRef, apply]);

  return { count: pending.length, direction, goNext };
}
