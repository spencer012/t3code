import * as Schema from "effect/Schema";

import {
  NonNegativeInt,
  PositiveInt,
  RunId,
  type ThreadId,
  TrimmedNonEmptyString,
  TurnItemId,
} from "./baseSchemas.ts";

export const OPEN_QUESTIONS_MAX = 20;
export const OPEN_QUESTION_ANSWER_MAX_LENGTH = 20_000;

/** Unique within its thread, and never reused there. */
export const OpenQuestionId = TrimmedNonEmptyString.check(Schema.isMaxLength(32));
export type OpenQuestionId = typeof OpenQuestionId.Type;

export const OpenQuestionOption = Schema.Struct({
  label: TrimmedNonEmptyString.check(Schema.isMaxLength(200)),
  description: Schema.optional(TrimmedNonEmptyString.check(Schema.isMaxLength(500))),
});
export type OpenQuestionOption = typeof OpenQuestionOption.Type;

/** What an agent writes. The item has to make sense long after the messages around it. */
export const OpenQuestionContent = Schema.Struct({
  topic: TrimmedNonEmptyString.check(Schema.isMaxLength(80)),
  question: TrimmedNonEmptyString.check(Schema.isMaxLength(2_000)),
  context: TrimmedNonEmptyString.check(Schema.isMaxLength(4_000)),
  options: Schema.Array(OpenQuestionOption).check(Schema.isMaxLength(8)),
  multiSelect: Schema.Boolean,
  /** The label of the option the agent would pick. */
  recommended: Schema.NullOr(TrimmedNonEmptyString),
});
export type OpenQuestionContent = typeof OpenQuestionContent.Type;

/**
 * A question an agent left for the user while it keeps working. It is thread state, not a runtime
 * request: nothing waits on it, so it outlives its run and never makes the thread look blocked.
 */
export const OpenQuestion = Schema.Struct({
  ...OpenQuestionContent.fields,
  id: OpenQuestionId,
  /** Goes up with each edit, so an answer to an older wording is refused. */
  revision: PositiveInt,
  runId: Schema.NullOr(RunId),
  askedAt: Schema.DateTimeUtc,
  updatedAt: Schema.DateTimeUtc,
});
export type OpenQuestion = typeof OpenQuestion.Type;

export const ThreadOpenQuestions = Schema.Struct({
  /** Questions ever asked here, which numbers the next one. */
  asked: NonNegativeInt,
  items: Schema.Array(OpenQuestion),
});
export type ThreadOpenQuestions = typeof ThreadOpenQuestions.Type;

/** `ThreadOpenQuestions` with dates as text, for stored and exported threads. */
export const ThreadOpenQuestionsJson = ThreadOpenQuestions.mapFields((fields) => ({
  ...fields,
  items: Schema.Array(
    OpenQuestion.mapFields((question) => ({
      ...question,
      askedAt: Schema.DateTimeUtcFromString,
      updatedAt: Schema.DateTimeUtcFromString,
    })),
  ),
}));

const ITEM_ID_PREFIX = "turn-item:open-question:";

/** The timeline item that shows the question where it was asked. */
export const openQuestionItemId = (threadId: ThreadId, questionId: string) =>
  TurnItemId.make(`${ITEM_ID_PREFIX}${threadId}:${questionId}`);

export const isOpenQuestionItemId = (id: TurnItemId): boolean => id.startsWith(ITEM_ID_PREFIX);

/** A departed thread's agent asks again where the thread went, so nothing is open here any more. */
export const openQuestionCount = (thread: {
  readonly openQuestions?: ThreadOpenQuestions | null | undefined;
  readonly handoff?: { readonly state: string } | null | undefined;
}): number =>
  thread.handoff?.state === "departed" ? 0 : (thread.openQuestions?.items.length ?? 0);

export const OpenQuestionAnswer = Schema.Struct({
  questionId: OpenQuestionId,
  revision: PositiveInt,
  answer: TrimmedNonEmptyString.check(Schema.isMaxLength(OPEN_QUESTION_ANSWER_MAX_LENGTH)),
});
export type OpenQuestionAnswer = typeof OpenQuestionAnswer.Type;

export const OpenQuestionChange = Schema.Union([
  Schema.Struct({ type: Schema.Literal("ask"), content: OpenQuestionContent }),
  Schema.Struct({
    type: Schema.Literal("update"),
    questionId: OpenQuestionId,
    content: Schema.Struct({
      topic: Schema.optional(OpenQuestionContent.fields.topic),
      question: Schema.optional(OpenQuestionContent.fields.question),
      context: Schema.optional(OpenQuestionContent.fields.context),
      options: Schema.optional(OpenQuestionContent.fields.options),
      multiSelect: Schema.optional(OpenQuestionContent.fields.multiSelect),
      recommended: Schema.optional(OpenQuestionContent.fields.recommended),
    }),
  }),
  Schema.Struct({ type: Schema.Literal("withdraw"), questionId: OpenQuestionId }),
]);
export type OpenQuestionChange = typeof OpenQuestionChange.Type;
