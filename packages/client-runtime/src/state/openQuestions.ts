import {
  OPEN_QUESTION_ANSWER_MAX_LENGTH,
  type OpenQuestion,
  type OpenQuestionAnswer,
} from "@t3tools/contracts/openQuestion";

import * as Atom from "effect/reactivity/Atom";

import {
  normalizeSelectedOptionValues,
  type PendingUserInputDraftAnswer,
  setPendingUserInputCustomAnswer,
  togglePendingUserInputOptionSelection,
} from "./pendingUserInput.ts";
import type { ThreadStructure } from "./models.ts";

const NO_QUESTIONS: ReadonlyArray<OpenQuestion> = [];

/** A thread that moved to another machine is asked and answered there. */
export const selectOpenQuestions = (
  structure: ThreadStructure | null,
): ReadonlyArray<OpenQuestion> =>
  structure === null || structure.thread.handoff?.state === "departed"
    ? NO_QUESTIONS
    : (structure.thread.openQuestions?.items ?? NO_QUESTIONS);

const NONE_ROLLED_BACK = "";

/**
 * The open questions whose turn was rolled back, joined by spaces so the value compares by content.
 * They stay open, but the conversation no longer shows where they were asked.
 */
export const selectRolledBackOpenQuestions = (structure: ThreadStructure | null): string => {
  const open = selectOpenQuestions(structure);
  if (structure === null || open.length === 0) return NONE_ROLLED_BACK;
  const gone = new Set(
    structure.runs.flatMap((run) => (run.status === "rolled_back" ? [run.id] : [])),
  );
  return open
    .flatMap((question) => (question.runId !== null && gone.has(question.runId) ? question.id : []))
    .join(" ");
};

/** What a closed heading shows for the rows it hides. */
export const openQuestionTotal = (
  threads: ReadonlyArray<{ readonly openQuestionCount?: number }>,
): number => threads.reduce((sum, thread) => sum + (thread.openQuestionCount ?? 0), 0);

/** What the user has filled in for one open question and not sent yet. */
export interface OpenQuestionDraft extends PendingUserInputDraftAnswer {
  /** The wording the user answered. The agent can edit the question afterwards. */
  readonly revision: number;
  /** Filled in, but left out of the next send. */
  readonly heldBack?: boolean;
}

export type OpenQuestionDrafts = Readonly<Record<string, OpenQuestionDraft>>;

export type OpenQuestionStatus =
  | "empty"
  | "ready"
  | "held-back"
  | "too-long"
  /** The agent edited the question after the user answered it, so the answer waits for a look. */
  | "changed";

export const openQuestionSelection = (
  question: OpenQuestion,
  draft: OpenQuestionDraft | undefined,
): ReadonlyArray<string> => {
  const selected = normalizeSelectedOptionValues(question, draft?.selectedOptionValues);
  // The agent made it a single choice after the user picked several, so the user picks again.
  return !question.multiSelect && selected.length > 1 ? [] : selected;
};

function answerText(question: OpenQuestion, draft: OpenQuestionDraft | undefined): string {
  const selected = openQuestionSelection(question, draft).join(", ");
  return [selected, draft?.customAnswer?.trim() ?? ""].filter((part) => part !== "").join("\n");
}

export function openQuestionStatus(
  question: OpenQuestion,
  draft: OpenQuestionDraft | undefined,
): OpenQuestionStatus {
  const answer = answerText(question, draft);
  if (draft === undefined || answer === "") return "empty";
  if (answer.length > OPEN_QUESTION_ANSWER_MAX_LENGTH) return "too-long";
  if (draft.revision !== question.revision) return "changed";
  return draft.heldBack === true ? "held-back" : "ready";
}

/** An edit keeps the user's choice to leave the answer out. An emptied answer starts over. */
const edited = (
  question: OpenQuestion,
  before: OpenQuestionDraft | undefined,
  next: PendingUserInputDraftAnswer,
  revision: number,
): OpenQuestionDraft =>
  before?.heldBack === true && answerText(question, before) !== ""
    ? { ...next, revision, heldBack: true }
    : { ...next, revision };

/** Picks an option, or clears it when picked again. Picking also confirms the wording it is under. */
export function toggleOpenQuestionOption(
  question: OpenQuestion,
  draft: OpenQuestionDraft | undefined,
  label: string,
): OpenQuestionDraft {
  const next =
    !question.multiSelect && openQuestionSelection(question, draft).includes(label)
      ? { customAnswer: draft?.customAnswer ?? "" }
      : togglePendingUserInputOptionSelection(question, draft, label);
  return edited(question, draft, next, question.revision);
}

/** Typing on does not confirm new wording, which can arrive between two keystrokes. */
export const setOpenQuestionText = (
  question: OpenQuestion,
  draft: OpenQuestionDraft | undefined,
  text: string,
): OpenQuestionDraft =>
  edited(
    question,
    draft,
    setPendingUserInputCustomAnswer(question, draft, text),
    draft === undefined || answerText(question, draft) === "" ? question.revision : draft.revision,
  );

/** Replaces the whole answer with one the user picked from a button. */
export const openQuestionReply = (
  question: OpenQuestion,
  draft: OpenQuestionDraft | undefined,
  text: string,
): OpenQuestionDraft => edited(question, draft, { customAnswer: text }, question.revision);

/** Including an answer to an edited question confirms it still holds. */
export const setOpenQuestionIncluded = (
  question: OpenQuestion,
  draft: OpenQuestionDraft,
  included: boolean,
): OpenQuestionDraft => ({
  ...draft,
  revision: included ? question.revision : draft.revision,
  heldBack: !included,
});

export const readyOpenQuestionAnswers = (
  questions: ReadonlyArray<OpenQuestion>,
  drafts: OpenQuestionDrafts,
): ReadonlyArray<OpenQuestionAnswer> =>
  questions.flatMap((question) => {
    const draft = drafts[question.id];
    return openQuestionStatus(question, draft) === "ready"
      ? [
          {
            questionId: question.id,
            revision: question.revision,
            answer: answerText(question, draft),
          },
        ]
      : [];
  });

/**
 * The one question shown in full. `picked` is what the user opened, `null` when they closed it;
 * until they choose, it is the first one that still needs them. Clients pin it on the first edit,
 * or answering a question would close the field the user is typing in.
 */
export const expandedOpenQuestionId = (
  questions: ReadonlyArray<OpenQuestion>,
  drafts: OpenQuestionDrafts,
  picked: string | null | undefined,
): string | null | undefined =>
  picked === null || questions.some((question) => question.id === picked)
    ? picked
    : questions.find((question) => {
        const status = openQuestionStatus(question, drafts[question.id]);
        return status === "empty" || status === "changed" || status === "too-long";
      })?.id;

/** Unsent answers by scoped thread key. */
export type ThreadOpenQuestionDrafts = Readonly<Record<string, OpenQuestionDrafts>>;

export const NO_OPEN_QUESTION_DRAFTS: OpenQuestionDrafts = {};

/** Holds them on mobile. The web app stores them in the browser instead. */
export const openQuestionDraftsAtom = Atom.make<ThreadOpenQuestionDrafts>({}).pipe(Atom.keepAlive);

/** Changes one draft, and drops those of questions that closed in the meantime. */
export function withOpenQuestionDraft(
  all: ThreadOpenQuestionDrafts,
  threadKey: string,
  open: ReadonlyArray<OpenQuestion>,
  questionId: string,
  change: (draft: OpenQuestionDraft | undefined) => OpenQuestionDraft,
): ThreadOpenQuestionDrafts {
  const drafts = all[threadKey] ?? NO_OPEN_QUESTION_DRAFTS;
  const kept = Object.entries(drafts).filter(([id]) => open.some((question) => question.id === id));
  return {
    ...all,
    [threadKey]: { ...Object.fromEntries(kept), [questionId]: change(drafts[questionId]) },
  };
}

/** Forgets drafts of questions that were just sent or dismissed. */
export function withoutOpenQuestionDrafts(
  all: ThreadOpenQuestionDrafts,
  threadKey: string,
  questionIds: ReadonlyArray<string>,
): ThreadOpenQuestionDrafts {
  const { [threadKey]: drafts = NO_OPEN_QUESTION_DRAFTS, ...others } = all;
  const left = Object.entries(drafts).filter(([id]) => !questionIds.includes(id));
  return left.length === 0 ? others : { ...others, [threadKey]: Object.fromEntries(left) };
}
