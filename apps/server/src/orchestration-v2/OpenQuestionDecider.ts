import {
  OPEN_QUESTIONS_MAX,
  type OpenQuestion,
  type OpenQuestionAnswer,
  type OpenQuestionChange,
  type OpenQuestionContent,
  type ThreadOpenQuestions,
} from "@t3tools/contracts/openQuestion";
import type { RunId } from "@t3tools/contracts/baseSchemas";
import type * as DateTime from "effect/DateTime";
import * as Equal from "effect/Equal";
import * as Result from "effect/Result";

const NONE: ThreadOpenQuestions = { asked: 0, items: [] };

const topicKey = (topic: string) => topic.trim().toLowerCase();

const closed = (id: string) =>
  `Question ${id} is not open. It was answered, dismissed or withdrawn, or never existed.`;

function invalidContent(
  content: OpenQuestionContent,
  others: ReadonlyArray<OpenQuestion>,
): string | null {
  const same = others.find((item) => topicKey(item.topic) === topicKey(content.topic));
  if (same !== undefined) {
    return `"${same.topic}" is already open as ${same.id}. Update ${same.id} instead of asking again.`;
  }
  const labels = content.options.map((option) => option.label);
  if (new Set(labels).size !== labels.length) return "Give each option a different label.";
  if (content.recommended !== null && !labels.includes(content.recommended)) {
    return "`recommended` must be the label of one of the options.";
  }
  return null;
}

/** Applies an agent's change to a thread's open questions. */
export function decideOpenQuestionChange(input: {
  readonly current: ThreadOpenQuestions | null | undefined;
  readonly change: OpenQuestionChange;
  readonly runId: RunId | null;
  readonly now: DateTime.Utc;
}): Result.Result<ThreadOpenQuestions, string> {
  const current = input.current ?? NONE;
  const { change, now } = input;
  if (change.type === "ask") {
    const invalid = invalidContent(change.content, current.items);
    if (invalid !== null) return Result.fail(invalid);
    if (current.items.length >= OPEN_QUESTIONS_MAX) {
      return Result.fail(
        `${OPEN_QUESTIONS_MAX} questions are already open. Withdraw the ones that no longer matter first.`,
      );
    }
    const asked = current.asked + 1;
    return Result.succeed({
      asked,
      items: [
        ...current.items,
        {
          ...change.content,
          id: `q${asked}`,
          revision: 1,
          runId: input.runId,
          askedAt: now,
          updatedAt: now,
        },
      ],
    });
  }
  const existing = current.items.find((item) => item.id === change.questionId);
  if (existing === undefined) return Result.fail(closed(change.questionId));
  const others = current.items.filter((item) => item !== existing);
  if (change.type === "withdraw") return Result.succeed({ ...current, items: others });

  const { id, revision, runId, askedAt, updatedAt: _updatedAt, ...before } = existing;
  const edit = change.content;
  const merged: OpenQuestionContent = {
    topic: edit.topic ?? before.topic,
    question: edit.question ?? before.question,
    context: edit.context ?? before.context,
    options: edit.options ?? before.options,
    multiSelect: edit.multiSelect ?? before.multiSelect,
    recommended: edit.recommended === undefined ? before.recommended : edit.recommended,
  };
  // New options leave an earlier recommendation behind unless the agent names one again.
  const content: OpenQuestionContent =
    edit.recommended === undefined &&
    !merged.options.some((option) => option.label === merged.recommended)
      ? { ...merged, recommended: null }
      : merged;
  const invalid = invalidContent(content, others);
  if (invalid !== null) return Result.fail(invalid);
  if (Equal.equals(content, before)) {
    return Result.fail(`${id} already says this. Only update it when something changed.`);
  }
  return Result.succeed({
    ...current,
    items: current.items.map((item) =>
      item === existing
        ? { ...content, id, revision: revision + 1, runId, askedAt, updatedAt: now }
        : item,
    ),
  });
}

/** Comes first in every answer, so an agent's topic such as "/goal" never reads as a command. */
const ANSWERS_HEADING = "Answers to your open questions:";

/** Takes the answered questions off the list, and writes the one message the agent gets for them. */
export function decideOpenQuestionAnswers(input: {
  readonly current: ThreadOpenQuestions | null | undefined;
  readonly answers: ReadonlyArray<OpenQuestionAnswer>;
}): Result.Result<{ readonly next: ThreadOpenQuestions; readonly text: string }, string> {
  const current = input.current ?? NONE;
  const answered = new Set<string>();
  const parts: Array<string> = [ANSWERS_HEADING];
  for (const { questionId, revision, answer } of input.answers) {
    const item = current.items.find((candidate) => candidate.id === questionId);
    if (item === undefined || answered.has(questionId)) {
      return Result.fail("One of these questions is no longer open. Check your answers again.");
    }
    if (item.revision !== revision) {
      return Result.fail(`The agent changed "${item.topic}". Check your answer again.`);
    }
    answered.add(questionId);
    parts.push(`${item.topic}: ${item.question}\n${answer}`);
  }
  return Result.succeed({
    next: { ...current, items: current.items.filter((item) => !answered.has(item.id)) },
    text: parts.join("\n\n"),
  });
}

export function decideOpenQuestionDismiss(
  current: ThreadOpenQuestions | null | undefined,
  questionId: string,
): Result.Result<ThreadOpenQuestions, string> {
  const open = current ?? NONE;
  return open.items.some((item) => item.id === questionId)
    ? Result.succeed({ ...open, items: open.items.filter((item) => item.id !== questionId) })
    : Result.fail("This question is no longer open.");
}

/** Tells a moved thread's agent what was still open, since the list itself stays behind. */
export function movedOpenQuestionsNotice(open: ThreadOpenQuestions | null | undefined): string {
  if (open == null || open.items.length === 0) return "";
  const list = open.items.map((item) => `- ${item.topic}: ${item.question}`).join("\n");
  return `\n\nThese open questions for the user did not move with the thread. Ask the ones that still matter again with \`t3_open_question\`:\n${list}`;
}
