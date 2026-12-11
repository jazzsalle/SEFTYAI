/**
 * 대응절차 수정본 서버 저장 — 같은 기관 담당자와 공유(FUN-UFR-605008 · 정의서 UFR-006-001-12).
 * 개발서버 features/manual/lib/editsSync.ts(c0a56c1) 이식.
 * 두 담당자가 같은 때 고쳐도 앞 사람의 수정을 덮어쓰지 않는다 — 서버 판이 다르면(409) 서버 것을 받아
 * 내 수정을 그 위에 다시 적용해 저장한다.
 */

/** 서버가 들고 있는 수정본 한 벌 */
export interface ServerEdits<T> {
  revision: number;
  body: T;
}

/** 저장 결과 — 겹쳤으면 conflict 와 지금 서버에 있는 것 */
export interface SaveOutcome<T> {
  conflict: boolean;
  current: ServerEdits<T> | null;
}

export interface EditsApi<T> {
  save: (baseRevision: number, edits: T) => Promise<SaveOutcome<T>>;
  reset: () => Promise<void>;
}

export interface EditsState<T> {
  /** 내가 마지막으로 본 서버 판. 서버에 없다고 봤으면 0 */
  revision: number;
  edits: T | null;
}

/** 겹침을 이만큼 다시 시도해도 안 되면 포기한다 */
export const MAX_COMMIT_TRIES = 4;

/** 다른 담당자가 저장한 것을 받아 오는 주기(개발서버 EditsRefreshMs) */
export const EDITS_REFRESH_MS = 10_000;

/**
 * 수정을 서버에 저장한다.
 * compute 는 「지금 서버에 있는 수정본」을 받아 저장할 새 수정본을 돌려준다. 겹치면 서버 것을 받아 다시 부르므로 부작용이 없어야 한다.
 * null 을 돌려주면 수정본을 지운다(원문으로 되돌리기)
 */
export async function commitEdits<T>(api: EditsApi<T>, start: EditsState<T>, compute: (current: T | null) => T | null): Promise<EditsState<T>> {
  let state = start;
  for (let i = 0; i < MAX_COMMIT_TRIES; i += 1) {
    const next = compute(state.edits);
    if (next === null) {
      await api.reset();
      return { revision: 0, edits: null };
    }
    const out = await api.save(state.revision, next);
    if (!out.conflict) return out.current ? { revision: out.current.revision, edits: out.current.body } : { revision: state.revision + 1, edits: next };
    state = out.current ? { revision: out.current.revision, edits: out.current.body } : { revision: 0, edits: null };
  }
  throw new Error("수정본이 계속 겹쳐 저장하지 못했습니다.");
}
