import { assert, it } from "@effect/vitest";
import { CommandId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";

import * as ProviderReplayHarness from "../../testkit/ProviderReplayHarness.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import { CodexProviderCapabilities } from "./Adapters/CodexAdapterSupport.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as ProjectionStore from "./ProjectionStore.ts";
import * as ProviderAdapterRegistry from "./ProviderAdapterRegistry.ts";
import { movedThreadNotesNotice } from "./ThreadNoteDecider.ts";

const instanceId = ProviderInstanceId.make("codex");
const adapter = {
  instanceId,
  driver: ProviderDriverKind.make("codex"),
  getCapabilities: () => Effect.succeed(CodexProviderCapabilities),
  planSelectionTransition: () => Effect.succeed({ type: "apply_on_next_turn" as const }),
  openSession: () => Effect.die("No provider process needed for notes"),
} as ProviderAdapter.ProviderAdapter["Service"];
const layerDatabase = SqlitePersistence.layerMemory;
const layerTest = Layer.mergeAll(
  ProjectionStore.layer.pipe(Layer.provide(NodeCrypto.layerDigest), Layer.provide(layerDatabase)),
  ProviderReplayHarness.layerWithRegistry(
    { name: "thread-notes" },
    ProviderAdapterRegistry.layerFromAdapters([adapter]),
    { databaseLayer: layerDatabase, runEffectWorker: false },
  ),
);

const threadId = ThreadId.make("thread:notes");

it.effect("keeps one note per link, refuses unsafe ones, and is not thread activity", () =>
  Effect.gen(function* () {
    const orchestrator = yield* Orchestrator.OrchestratorV2;
    const projections = yield* ProjectionStore.ProjectionStoreV2;
    yield* orchestrator.dispatch({
      type: "thread.create",
      commandId: CommandId.make("create"),
      threadId,
      projectId: ProjectId.make("project:notes"),
      title: "Worker",
      modelSelection: { instanceId, model: "gpt-5.1-codex" },
      runtimeMode: "full-access",
      interactionMode: "default",
      branch: null,
      worktreePath: null,
      createdBy: "user",
      creationSource: "web",
    });
    let commands = 0;
    const set = (
      label: string,
      url: string | null,
      options: { readonly id?: string; readonly text?: string } = {},
    ) =>
      orchestrator.dispatch({
        type: "thread.note.set",
        commandId: CommandId.make(`note:${++commands}`),
        threadId,
        noteId: options.id ?? null,
        content: { label, url, text: options.text ?? null },
      });
    const remove = (noteId: string) =>
      orchestrator.dispatch({
        type: "thread.note.remove",
        commandId: CommandId.make(`note:${++commands}`),
        threadId,
        noteId,
      });
    const refusal = <A, R>(effect: Effect.Effect<A, Orchestrator.OrchestratorV2Error, R>) =>
      Effect.flip(effect).pipe(
        Effect.map((error) => ("cause" in error ? String(error.cause) : error.message)),
      );
    // Read back from the database, so a note that does not survive a restart fails here.
    const notes = projections
      .getThread(threadId)
      .pipe(
        Effect.map((thread) =>
          (thread.notes?.items ?? []).map(({ id, label, url, text }) => [id, label, url, text]),
        ),
      );
    const before = yield* projections.getThread(threadId);

    yield* set("Preview", "https://a.example");
    yield* set("Login", null, { text: "Use the demo account" });
    // The same link again, in another spelling, updates its note instead of adding one.
    yield* set("App preview", "https://A.example/");
    yield* set("App preview", "https://b.example/", { id: "n1", text: "New branch" });
    assert.deepEqual(yield* notes, [
      ["n1", "App preview", "https://b.example/", "New branch"],
      ["n2", "Login", null, "Use the demo account"],
    ]);

    assert.include(yield* refusal(set("app PREVIEW", "https://c.example")), "already n1");
    assert.include(yield* refusal(set("Other", "https://c.example", { id: "n9" })), "no note n9");
    assert.include(yield* refusal(set("Script", "javascript:alert(1)")), "http or https");
    assert.include(
      yield* refusal(set("Login", "https://me:pw@c.example", { id: "n2" })),
      "password",
    );
    assert.include(yield* refusal(set("Empty", null)), "`url`, `text` or both");

    yield* remove("n2");
    assert.include(yield* refusal(remove("n2")), "no note n2");
    yield* set("Docs", "https://docs.example/");
    const after = yield* projections.getThread(threadId);
    assert.deepEqual(
      after.notes?.items.map((note) => note.id),
      ["n1", "n3"],
    );
    // Thread lists sort by activity, and a note must not move the thread in them.
    assert.deepEqual(after.updatedAt, before.updatedAt);
    assert.include(movedThreadNotesNotice(after.notes), "- App preview | https://b.example/ | New");
  }).pipe(Effect.provide(Layer.fresh(layerTest))),
);
