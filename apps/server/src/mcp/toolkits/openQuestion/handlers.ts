import type { OpenQuestionChange } from "@t3tools/contracts/openQuestion";
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import * as Effect from "effect/Effect";

import * as McpToolAccess from "../../McpToolAccess.ts";
import { dispatchFailure, newCommandId, readCaller, unavailable } from "../../threadAccess.ts";
import { OpenQuestionToolkit, openQuestionSummaries } from "./tools.ts";

const DONE = {
  ask: "The user sees it above their message box and can answer any time. Do what doesn't depend on it, and leave it out of your replies, the final one too.",
  update: "The user sees the new version.",
  withdraw: "Removed from the user's list.",
} as const;

const needs = (fields: string) =>
  new OrchestratorMcpFailure({ code: "invalid_request", message: `This action needs ${fields}.` });

const handlers = {
  t3_open_question: McpToolAccess.actsAsCaller((input, runId) =>
    Effect.gen(function* () {
      const { threads, caller } = yield* readCaller();
      if (caller === undefined) return yield* unavailable();
      const openNow = threads.getThreadRecords(caller.id, []).pipe(
        Effect.mapBoth({
          onSuccess: ({ thread }) =>
            openQuestionSummaries(thread.openQuestions, input.action === "list"),
          onFailure: unavailable,
        }),
      );
      const { action, id, ...content } = input;
      if (action === "list") return { open: yield* openNow };
      let change: OpenQuestionChange;
      if (action === "ask") {
        const { topic, question, context } = content;
        if (topic === undefined || question === undefined || context === undefined) {
          return yield* needs("`topic`, `question` and `context`");
        }
        change = {
          type: "ask",
          content: {
            topic,
            question,
            context,
            options: content.options ?? [],
            multiSelect: content.multiSelect ?? false,
            recommended: content.recommended ?? null,
          },
        };
      } else {
        if (id === undefined) return yield* needs("`id`");
        change =
          action === "withdraw"
            ? { type: "withdraw", questionId: id }
            : { type: "update", questionId: id, content };
      }
      yield* threads
        .dispatch({
          type: "open_question.record",
          commandId: yield* newCommandId(),
          threadId: caller.id,
          runId,
          change,
        })
        .pipe(Effect.mapError(dispatchFailure));
      return {
        message: DONE[action],
        open: yield* openNow,
      };
    }),
  ),
} satisfies McpToolAccess.Handlers<typeof OpenQuestionToolkit.tools>;

export const layer = McpToolAccess.toLayer(OpenQuestionToolkit, handlers);
