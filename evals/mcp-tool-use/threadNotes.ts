/**
 * T3's real `t3_thread_note` handler and decider. The eval only keeps the thread's list, which T3
 * would store: prior calls whose result is "default" fill it before the sample starts.
 */
import { CommandId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts/orchestrationV2";
import type { ThreadNotes } from "@t3tools/contracts/threadNote";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Result from "effect/Result";

import * as McpHttpServer from "../../apps/server/src/mcp/McpHttpServer.ts";
import { liveThreadShell } from "../../apps/server/src/mcp/McpToolAccess.testkit.ts";
import * as ThreadNoteHandlers from "../../apps/server/src/mcp/toolkits/threadNote/handlers.ts";
import { ThreadNoteToolkit } from "../../apps/server/src/mcp/toolkits/threadNote/tools.ts";
import { OrchestratorDispatchError } from "../../apps/server/src/orchestration-v2/Orchestrator.ts";
import {
  decideThreadNoteRemove,
  decideThreadNoteSet,
} from "../../apps/server/src/orchestration-v2/ThreadNoteDecider.ts";
import * as ThreadManagementService from "../../apps/server/src/orchestration-v2/ThreadManagementService.ts";
import { threadId, threadTool } from "./threadTool.ts";

/** Calls T3's `t3_thread_note` on a thread that starts with no notes. */
export const makeThreadNotes = Effect.fn("evaluateMcpToolUse.makeThreadNotes")(function* () {
  let notes: ThreadNotes = { added: 0, items: [] };
  const context = yield* Layer.build(
    McpHttpServer.toolkitRegistration(ThreadNoteToolkit, ThreadNoteHandlers.layer).pipe(
      Layer.provideMerge(McpHttpServer.layerInProcessMcpServer),
      Layer.provide(
        Layer.mock(ThreadManagementService.ThreadManagementService)({
          getThreadShell: () => Effect.succeed(liveThreadShell(threadId)),
          getProjectThreadRecords: () =>
            Effect.sync(
              () =>
                ({
                  thread: {
                    id: threadId,
                    projectId: ProjectId.make("mcp-tool-use-eval"),
                    lineage: { relationshipToParent: null },
                    notes,
                  },
                }) as unknown as OrchestrationV2ThreadProjection,
            ),
          dispatch: Effect.fn("evaluateMcpToolUse.changeThreadNote")(function* (command) {
            if (command.type !== "thread.note.set" && command.type !== "thread.note.remove") {
              return yield* Effect.die(new Error(`Unexpected command ${command.type}.`));
            }
            const decided =
              command.type === "thread.note.set"
                ? decideThreadNoteSet({ ...command, current: notes, now: yield* DateTime.now })
                : decideThreadNoteRemove(notes, command.noteId);
            if (Result.isFailure(decided)) {
              return yield* new OrchestratorDispatchError({
                commandId: CommandId.make("mcp-tool-use-eval"),
                commandType: command.type,
                cause: decided.failure,
              });
            }
            notes = decided.success;
            return { sequence: 1, storedEvents: [] };
          }),
        }),
      ),
    ),
  );
  return yield* threadTool(context, "t3_thread_note");
});
