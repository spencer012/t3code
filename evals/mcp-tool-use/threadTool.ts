/** Calls one T3 tool through the registration McpHttpServer serves, as a top-level thread's agent. */
import { EnvironmentId, ProviderSessionId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as McpSchema from "effect/ai/McpSchema";
// oxlint-disable-next-line t3code/no-raw-mcp-registration -- the eval calls the tool McpHttpServer registered and registers none.
import * as McpServer from "effect/ai/McpServer";

import * as McpInvocationContext from "../../apps/server/src/mcp/McpInvocationContext.ts";

export const threadId = ThreadId.make("mcp-tool-use-eval");

export const threadTool = Effect.fn("evaluateMcpToolUse.threadTool")(function* (
  context: Context.Context<McpServer.McpServer>,
  name: string,
) {
  type Entry = Parameters<McpServer.McpServer["Service"]["addTool"]>[0];
  // The registry keeps each tool's handler; its public type lists only definitions.
  const tools = Context.get(context, McpServer.McpServer).tools as ReadonlyArray<Entry>;
  const entry = tools.find((tool) => tool.tool.name === name);
  if (entry === undefined) return yield* Effect.die(new Error(`T3 has no ${name}.`));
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
  return Effect.fn("evaluateMcpToolUse.callThreadTool")(function* (input: unknown) {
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
      return yield* Effect.die(new Error(`${name} asked for input.`));
    }
    const text = result.content
      .flatMap((part) => (part.type === "text" ? [part.text] : []))
      .join("\n");
    if (text === "Tool execution failed due to an internal server error.") {
      return yield* Effect.die(new Error(`${name} hit a defect in T3 or the eval.`));
    }
    return { text, isError: result.isError === true };
  });
});
export type ThreadTool = Effect.Success<ReturnType<typeof threadTool>>;
