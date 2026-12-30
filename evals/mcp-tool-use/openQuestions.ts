/**
 * T3's real `t3_open_question` handler and decider. The eval only keeps the thread's list, which
 * T3 would store: prior calls whose result is "default" fill it before the sample starts.
 */
import {
  CommandId,
  EnvironmentId,
  ProviderSessionId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import type { ThreadOpenQuestions } from "@t3tools/contracts/openQuestion";
import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts/orchestrationV2";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Result from "effect/Result";
import * as McpSchema from "effect/ai/McpSchema";
// oxlint-disable-next-line t3code/no-raw-mcp-registration -- the eval calls the tool McpHttpServer registered and registers none.
import * as McpServer from "effect/ai/McpServer";

import * as McpHttpServer from "../../apps/server/src/mcp/McpHttpServer.ts";
import * as McpInvocationContext from "../../apps/server/src/mcp/McpInvocationContext.ts";
import { liveThreadShell } from "../../apps/server/src/mcp/McpToolAccess.testkit.ts";
import * as OpenQuestionHandlers from "../../apps/server/src/mcp/toolkits/openQuestion/handlers.ts";
import { OpenQuestionToolkit } from "../../apps/server/src/mcp/toolkits/openQuestion/tools.ts";
import { decideOpenQuestionChange } from "../../apps/server/src/orchestration-v2/OpenQuestionDecider.ts";
import { OrchestratorDispatchError } from "../../apps/server/src/orchestration-v2/Orchestrator.ts";
import * as ThreadManagementService from "../../apps/server/src/orchestration-v2/ThreadManagementService.ts";

const threadId = ThreadId.make("mcp-tool-use-eval");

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
  type Entry = Parameters<McpServer.McpServer["Service"]["addTool"]>[0];
  // The registry keeps each tool's handler; its public type lists only definitions.
  const tools = Context.get(context, McpServer.McpServer).tools as ReadonlyArray<Entry>;
  const entry = tools.find((tool) => tool.tool.name === "t3_open_question");
  if (entry === undefined) return yield* Effect.die(new Error("T3 has no t3_open_question."));
  const scope: McpInvocationContext.McpThreadInvocationScope = {
    environmentId: EnvironmentId.make("00000000-0000-4000-8000-0000000000e0"),
    requestNamespace: "mcp-tool-use-eval",
    thread: {
      threadId,
      providerSessionId: ProviderSessionId.make("mcp-tool-use-eval"),
      providerInstanceId: ProviderInstanceId.make("codex"),
    },
    client: undefined,
    capabilities: new Set<McpInvocationContext.McpCapability>(["orchestration"]),
    issuedAt: 0,
  };
  const request = McpSchema.McpRequestContext.of({
    clientId: 0,
    protocolVersion: "2025-06-18",
    clientCapabilities: {},
  });
  return Effect.fn("evaluateMcpToolUse.openQuestion")(function* (input: unknown) {
    const result = yield* entry.handle(input).pipe(
      Effect.provideService(McpInvocationContext.McpInvocationContext, scope),
      Effect.provideService(McpSchema.McpRequestContext, request),
      // An MCP client shows a protocol error, such as bad parameters, as the tool's error.
      Effect.catch((error) =>
        Effect.succeed(
          new McpSchema.CallToolResult({
            isError: true,
            content: [{ type: "text", text: error.message }],
          }),
        ),
      ),
    );
    if (!("content" in result)) {
      return yield* Effect.die(new Error("t3_open_question asked for input."));
    }
    const text = result.content
      .flatMap((part) => (part.type === "text" ? [part.text] : []))
      .join("\n");
    if (text === "Tool execution failed due to an internal server error.") {
      return yield* Effect.die(new Error("t3_open_question hit a defect in T3 or the eval."));
    }
    return { text, isError: result.isError === true };
  });
});
export type OpenQuestions = Effect.Success<ReturnType<typeof makeOpenQuestions>>;
