import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import { SavedConnectionRequestResult } from "@t3tools/contracts/savedConnectionRequest";
import * as Schema from "effect/Schema";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";
import * as SavedConnectionRequests from "../../SavedConnectionRequests.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as ThreadManagement from "../../../orchestration-v2/ThreadManagementService.ts";

const waitMs = Schema.optional(
  Schema.Finite.annotate({
    description:
      "Optional. Wait up to this many milliseconds (max 120000) for the user to answer the card and return the outcome directly. Without it, or if the wait ends first, the result is pending and the outcome arrives later as a thread notification. Codex sessions may cut off tool calls after about 60 s; use 50000 or less there.",
  }),
);

const shared = {
  failure: OrchestratorMcpFailure,
  failureMode: "return" as const,
  success: SavedConnectionRequestResult,
  dependencies: [
    SavedConnectionRequests.SavedConnectionRequests,
    McpInvocationContext.McpInvocationContext,
    ThreadManagement.ThreadManagementService,
  ],
};
export const SavedConnectionsToolkit = Toolkit.make(
  Tool.make("t3_saved_connection_add", {
    ...shared,
    description:
      "Ask the user to add a single-use pairing URL to THIS CLIENT APP's saved connections. Shows a thread card; the user clicks Add or Decline. Returns pending immediately, or pass waitMs to wait for the answer in this call; otherwise the outcome arrives as a notification after your turn. Requires a live T3 thread in auto or full-access runtime mode and default (not plan) interaction mode; outside OAuth clients are refused. Never repeat the pairing URL in chat, labels, or clientRequestId. Retry with the same clientRequestId to read the existing card. No remote machine is changed.",
    parameters: Schema.Struct({
      pairingUrl: Schema.String,
      label: Schema.optional(Schema.String),
      clientRequestId: Schema.String,
      waitMs,
    }),
  }).annotate(Tool.Destructive, false),
  Tool.make("t3_saved_connection_remove", {
    ...shared,
    description:
      "Ask the user to forget a saved connection and its credential in the app that answers the thread card. Identify it by environmentId and/or exact label or host. Ambiguous matches fail; retry with an id. Returns pending immediately, or pass waitMs to wait for the answer in this call; otherwise the outcome arrives as a thread notification. Requires a live T3 thread in auto or full-access runtime mode and default (not plan) interaction mode; outside OAuth clients are refused. Never contacts or changes the remote machine. Reuse clientRequestId for retries.",
    parameters: Schema.Struct({
      environmentId: Schema.optional(EnvironmentId),
      label: Schema.optional(Schema.String),
      host: Schema.optional(Schema.String),
      clientRequestId: Schema.String,
      waitMs,
    }),
  }).annotate(Tool.Destructive, true),
);
