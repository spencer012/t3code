import {
  OpenQuestionContent,
  OpenQuestionId,
  type ThreadOpenQuestions,
} from "@t3tools/contracts/openQuestion";
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import { OPEN_QUESTION_TOOL_NAME } from "@t3tools/shared/toolOutput";
import * as Schema from "effect/Schema";
import * as McpSchema from "effect/ai/McpSchema";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";
import * as SecureRandom from "effect/crypto/SecureRandom";

import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

const { topic, question, context, options, multiSelect, recommended } = OpenQuestionContent.fields;

const OpenQuestionInput = Schema.Struct({
  action: Schema.Literals(["ask", "update", "withdraw", "list"]),
  id: Schema.optional(OpenQuestionId).annotate({ description: "For update and withdraw." }),
  topic: Schema.optional(topic).annotate({ description: "2-5 words." }),
  question: Schema.optional(question),
  context: Schema.optional(context).annotate({
    description:
      "What the user needs to decide without rereading the thread: the situation, the tradeoff, and what you do meanwhile. Markdown.",
  }),
  options: Schema.optional(options),
  multiSelect: Schema.optional(multiSelect),
  recommended: Schema.optional(recommended).annotate({ description: "An option's label." }),
});

const OpenQuestionResult = Schema.Struct({
  message: Schema.optional(Schema.String),
  open: Schema.Array(
    Schema.Struct({
      id: OpenQuestionId,
      topic,
      question,
      context: Schema.optional(context),
      options: Schema.optional(options),
      multiSelect: Schema.optional(multiSelect),
      recommended: Schema.optional(recommended),
    }),
  ),
});

/** `full` lets an agent that lost its earlier messages edit a question it can no longer see. */
export const openQuestionSummaries = (
  state: ThreadOpenQuestions | null | undefined,
  full: boolean,
) =>
  (state?.items ?? []).map(
    ({ id, topic, question, context, options, multiSelect, recommended }) => ({
      id,
      topic,
      question,
      ...(full ? { context, options, multiSelect, recommended } : {}),
    }),
  );

// It affects only the caller's thread, so read-only sandboxes and plan mode may use it.
const OpenQuestionTool = Tool.make(OPEN_QUESTION_TOOL_NAME, {
  description:
    "Leave the user a question that waits in a list above their message box until they answer. Every decision you need from them goes here instead of in a reply, where it gets buried, also when you are about to finish your turn. Ask one per call, then do whatever doesn't depend on it. Replies don't list or repeat open questions. Answers arrive as a message and close the question. `update` it when facts change. `withdraw` it when it is moot or the user answers it in chat. Use your blocking question tool instead when the user asks for a question card, or when none of the task can start without the answer.",
  parameters: OpenQuestionInput,
  success: OpenQuestionResult,
  failure: OrchestratorMcpFailure,
  failureMode: "return",
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagementService.ThreadManagementService,
    SecureRandom.SecureRandom,
  ],
})
  .annotate(Tool.Title, "Leave the user a question")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients)
  // An agent that never loads this one asks in prose, which is what buries questions.
  .annotate(Tool.Meta, { "anthropic/alwaysLoad": true });

export const OpenQuestionToolkit = Toolkit.make(OpenQuestionTool);
