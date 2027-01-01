import { ThreadId } from "@t3tools/contracts/baseSchemas";
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import { ThreadNoteContent, ThreadNoteId } from "@t3tools/contracts/threadNote";
import * as Schema from "effect/Schema";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";
import * as SecureRandom from "effect/crypto/SecureRandom";

import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

const { label, url, text } = ThreadNoteContent.fields;

const ThreadNoteInput = Schema.Struct({
  action: Schema.Literals(["set", "remove", "list"]),
  id: Schema.optional(ThreadNoteId).annotate({
    description: "Required for remove. With set, replaces that whole note.",
  }),
  label: Schema.optional(label).annotate({
    description: "2-5 words, such as what the link opens.",
  }),
  url: Schema.optional(url.members[0]).annotate({ description: "http or https." }),
  text: Schema.optional(text.members[0]).annotate({ description: "Plain text." }),
  threadId: Schema.optional(ThreadId).annotate({ description: "Defaults to this thread." }),
});

const ThreadNoteResult = Schema.Struct({
  message: Schema.optional(Schema.String),
  notes: Schema.Array(
    Schema.Struct({
      id: ThreadNoteId,
      label,
      url: Schema.optional(url.members[0]),
      text: Schema.optional(text.members[0]),
    }),
  ),
});

const ThreadNoteTool = Tool.make("t3_thread_note", {
  description:
    "Keep a link or short fact in the Links & notes list beside a thread, where the user finds it without searching the conversation. Only for what the user asks you to pin, save or keep there, or asks for again after you already gave it to them in this thread, most often a URL. Never add anything on your own initiative, and never a secret, a pairing link or a link with a token in it. Once a note is there, keep it right: `set` its id when the link changes, `remove` it when it is gone for good, not when a server is just down. The user can remove notes too: `list` before you say one is still there, and don't add it back unless they ask. To pin the thread itself, use t3_thread_organize.",
  parameters: ThreadNoteInput,
  success: ThreadNoteResult,
  failure: OrchestratorMcpFailure,
  failureMode: "return",
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagementService.ThreadManagementService,
    SecureRandom.SecureRandom,
  ],
})
  .annotate(Tool.Title, "Keep a link or note beside a thread")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const ThreadNoteToolkit = Toolkit.make(ThreadNoteTool);
