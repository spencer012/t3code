import type { OrchestrationV2Command } from "@t3tools/contracts/orchestrationV2";
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import * as Effect from "effect/Effect";

import * as McpToolAccess from "../../McpToolAccess.ts";
import { dispatchFailure, newCommandId, readThread } from "../../threadAccess.ts";
import { ThreadNoteToolkit } from "./tools.ts";

const needs = (fields: string) =>
  new OrchestratorMcpFailure({ code: "invalid_request", message: `This action needs ${fields}.` });

const handlers = {
  t3_thread_note: McpToolAccess.writesThreads(
    (input) => [input.threadId],
    (input) =>
      Effect.gen(function* () {
        const { caller, threads, projection } = yield* readThread(input.threadId);
        const threadId = projection.thread.id;
        const { action, id } = input;
        const result = Effect.fnUntraced(function* (message?: string) {
          const { projection: now } = yield* readThread(threadId);
          return {
            ...(message === undefined ? {} : { message }),
            notes: (now.thread.notes?.items ?? []).map((note) => ({
              id: note.id,
              label: note.label,
              ...(note.url === null ? {} : { url: note.url }),
              ...(note.text === null ? {} : { text: note.text }),
            })),
          };
        });
        if (action === "list") return yield* result();
        const common = { commandId: yield* newCommandId(), threadId };
        let command: OrchestrationV2Command;
        if (action === "remove") {
          if (id === undefined) return yield* needs("`id`");
          command = { ...common, type: "thread.note.remove", noteId: id };
        } else {
          if (input.label === undefined) return yield* needs("`label`");
          command = {
            ...common,
            type: "thread.note.set",
            noteId: id ?? null,
            content: { label: input.label, url: input.url ?? null, text: input.text ?? null },
          };
        }
        yield* threads.dispatch(command).pipe(Effect.mapError(dispatchFailure));
        if (action === "remove") return yield* result("Removed from Links & notes.");
        // The user reads the parent, so a note only on the child is one they may never see.
        return yield* result(
          threadId === caller?.id && projection.thread.lineage.relationshipToParent === "subagent"
            ? "Shown beside this delegated thread, which the user may never open. Put it in your final reply too, so the agent that gave you the task can add it to its own thread."
            : "Shown in Links & notes beside the thread.",
        );
      }),
  ),
} satisfies McpToolAccess.Handlers<typeof ThreadNoteToolkit.tools>;

export const layer = McpToolAccess.toLayer(ThreadNoteToolkit, handlers);
