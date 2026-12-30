import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { OpenQuestion } from "@t3tools/contracts/openQuestion";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  NO_OPEN_QUESTION_DRAFTS,
  type OpenQuestionDraft,
  type OpenQuestionDrafts,
  type ThreadOpenQuestionDrafts,
  withOpenQuestionDraft,
  withoutOpenQuestionDrafts,
} from "@t3tools/client-runtime/state/open-questions";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import { createTabMergedStorage } from "./lib/storage";

interface OpenQuestionDraftStore {
  /** Unsent answers per thread. They survive a reload, as questions can stay open for days. */
  readonly draftsByThreadKey: ThreadOpenQuestionDrafts;
}

const draftStorage = createTabMergedStorage();

const useOpenQuestionDraftStore = create<OpenQuestionDraftStore>()(
  persist((): OpenQuestionDraftStore => ({ draftsByThreadKey: {} }), {
    name: "t3code:open-question-drafts:v1",
    storage: draftStorage,
  }),
);

export const useOpenQuestionDrafts = (threadRef: ScopedThreadRef): OpenQuestionDrafts =>
  useOpenQuestionDraftStore(
    (state) => state.draftsByThreadKey[scopedThreadKey(threadRef)] ?? NO_OPEN_QUESTION_DRAFTS,
  );

export function updateOpenQuestionDraft(
  threadRef: ScopedThreadRef,
  open: ReadonlyArray<OpenQuestion>,
  questionId: string,
  change: (draft: OpenQuestionDraft | undefined) => OpenQuestionDraft,
) {
  const key = scopedThreadKey(threadRef);
  draftStorage.claim(key, "draftsByThreadKey");
  useOpenQuestionDraftStore.setState(({ draftsByThreadKey }) => ({
    draftsByThreadKey: withOpenQuestionDraft(draftsByThreadKey, key, open, questionId, change),
  }));
}

export function forgetOpenQuestionDrafts(
  threadRef: ScopedThreadRef,
  questionIds: ReadonlyArray<string>,
) {
  const key = scopedThreadKey(threadRef);
  draftStorage.claim(key, "draftsByThreadKey");
  useOpenQuestionDraftStore.setState(({ draftsByThreadKey }) => ({
    draftsByThreadKey: withoutOpenQuestionDrafts(draftsByThreadKey, key, questionIds),
  }));
}
