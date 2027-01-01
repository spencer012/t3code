/**
 * T3's real `t3_open_question` handler and decider. The eval only keeps the thread's list, which
 * T3 would store: prior calls whose result is "default" fill it before the sample starts.
 */
import { CommandId } from "@t3tools/contracts/baseSchemas";
import type { ThreadOpenQuestions } from "@t3tools/contracts/openQuestion";
import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Result from "effect/Result";

import * as McpHttpServer from "../../apps/server/src/mcp/McpHttpServer.ts";
import { liveThreadShell } from "../../apps/server/src/mcp/McpToolAccess.testkit.ts";
import * as OpenQuestionHandlers from "../../apps/server/src/mcp/toolkits/openQuestion/handlers.ts";
import { OpenQuestionToolkit } from "../../apps/server/src/mcp/toolkits/openQuestion/tools.ts";
import { decideOpenQuestionChange } from "../../apps/server/src/orchestration-v2/OpenQuestionDecider.ts";
import { OrchestratorDispatchError } from "../../apps/server/src/orchestration-v2/Orchestrator.ts";
import * as ThreadManagementService from "../../apps/server/src/orchestration-v2/ThreadManagementService.ts";
import { threadId, threadTool } from "./threadTool.ts";

/** Calls T3's `t3_open_question` on a thread that starts with no open questions. */
export const makeOpenQuestions = Effect.fn("evaluateMcpToolUse.makeOpenQuestions")(function* () {
  let open: ThreadOpenQuestions = { asked: 0, items: [] };
  const context = yield* Layer.build(
    McpHttpServer.toolkitRegistration(OpenQuestionToolkit, OpenQuestionHandlers.layer).pipe(
      Layer.provideMerge(McpHttpServer.layerInProcessMcpServer),
      Layer.provide(
        Layer.mock(ThreadManagementService.ThreadManagementService)({
          getThreadShell: () => Effect.succeed(liveThreadShell(threadId)),
          getThreadRecords: () =>
            Effect.sync(
              () =>
                ({
                  thread: { id: threadId, openQuestions: open },
                }) as unknown as OrchestrationV2ThreadProjection,
            ),
          dispatch: Effect.fn("evaluateMcpToolUse.recordOpenQuestion")(function* (command) {
            if (command.type !== "open_question.record") {
              return yield* Effect.die(new Error(`Unexpected command ${command.type}.`));
            }
            const decided = decideOpenQuestionChange({
              current: open,
              change: command.change,
              runId: command.runId,
              now: yield* DateTime.now,
            });
            if (Result.isFailure(decided)) {
              return yield* new OrchestratorDispatchError({
                commandId: CommandId.make("mcp-tool-use-eval"),
                commandType: command.type,
                cause: decided.failure,
              });
            }
            open = decided.success;
            return { sequence: 1, storedEvents: [] };
          }),
        }),
      ),
    ),
  );
  return yield* threadTool(context, "t3_open_question");
});
