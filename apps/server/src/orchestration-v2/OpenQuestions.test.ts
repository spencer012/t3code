import { assert, it } from "@effect/vitest";
import { CommandId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { type OpenQuestionChange, openQuestionItemId } from "@t3tools/contracts/openQuestion";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { sentMessageFromToolItem } from "@t3tools/shared/toolOutput";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";

import * as SqlitePersistence from "../persistence/Sqlite.ts";
import { CodexProviderCapabilities } from "./Adapters/CodexAdapterSupport.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as ProjectionStore from "./ProjectionStore.ts";
import * as ProviderAdapterRegistry from "./ProviderAdapterRegistry.ts";
import { isAutoSettlementCandidate } from "./ThreadSettlementService.ts";
import * as ProviderReplayHarness from "../../testkit/ProviderReplayHarness.ts";

const instanceId = ProviderInstanceId.make("codex");
const adapter = {
  instanceId,
  driver: ProviderDriverKind.make("codex"),
  getCapabilities: () => Effect.succeed(CodexProviderCapabilities),
  planSelectionTransition: () => Effect.succeed({ type: "apply_on_next_turn" as const }),
  openSession: () => Effect.die("No provider process needed for open questions"),
} as ProviderAdapter.ProviderAdapter["Service"];
const layerDatabase = SqlitePersistence.layerMemory;
const layerTest = Layer.mergeAll(
  ProjectionStore.layer.pipe(Layer.provide(NodeCrypto.layerDigest), Layer.provide(layerDatabase)),
  ProviderReplayHarness.layerWithRegistry(
    { name: "open-questions" },
    ProviderAdapterRegistry.layerFromAdapters([adapter]),
    { databaseLayer: layerDatabase, runEffectWorker: false },
  ),
);

const threadId = ThreadId.make("thread:open-questions");

const setup = Effect.gen(function* () {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  yield* orchestrator.dispatch({
    type: "thread.create",
    commandId: CommandId.make("create"),
    threadId,
    projectId: ProjectId.make("project:open-questions"),
    title: "Manager",
    modelSelection: { instanceId, model: "gpt-5.1-codex" },
    runtimeMode: "full-access",
    interactionMode: "default",
    branch: null,
    worktreePath: null,
    createdBy: "user",
    creationSource: "web",
  });
  let commands = 0;
  const record = (change: OpenQuestionChange) =>
    orchestrator.dispatch({
      type: "open_question.record",
      commandId: CommandId.make(`record:${++commands}`),
      threadId,
      runId: null,
      change,
    });
  const ask = (topic: string, options: ReadonlyArray<string> = []) =>
    record({
      type: "ask",
      content: {
        topic,
        question: `${topic}?`,
        context: `About ${topic}.`,
        options: options.map((label) => ({ label })),
        multiSelect: false,
        recommended: options[0] ?? null,
      },
    });
  const answer = (...answers: ReadonlyArray<readonly [id: string, revision: number]>) =>
    orchestrator.dispatch({
      type: "thread.open-questions.answer",
      commandId: CommandId.make(`answer:${++commands}`),
      threadId,
      answers: answers.map(([questionId, revision]) => ({
        questionId,
        revision,
        answer: `Answer to ${questionId}`,
      })) as never,
    });
  const items = projections
    .getThread(threadId)
    .pipe(Effect.map((thread) => thread.openQuestions?.items ?? []));
  return { orchestrator, projections, record, ask, answer, items };
});

const refusal = <A, R>(effect: Effect.Effect<A, Orchestrator.OrchestratorV2Error, R>) =>
  Effect.flip(effect).pipe(
    Effect.map((error) => ("cause" in error ? String(error.cause) : error.message)),
  );

it.effect("keeps questions open until each is answered, and refuses answers to old wording", () =>
  Effect.gen(function* () {
    const { orchestrator, projections, record, ask, answer, items } = yield* setup;
    yield* ask("Name");
    yield* ask("Port", ["3000", "8080"]);
    yield* ask("Deploy");
    assert.include(yield* refusal(ask("  name ")), "already open as q1");
    assert.equal((yield* projections.getThreadShell(threadId))?.openQuestionCount, 3);
    // Each ask shows where it was made, under the id a client links back to.
    const asked = (yield* orchestrator.getThreadProjection(threadId)).turnItems.map((item) => [
      item.id,
      item.type === "dynamic_tool" ? sentMessageFromToolItem(item) : undefined,
    ]);
    assert.deepEqual(asked[1], [openQuestionItemId(threadId, "q2"), "**Port**\n\nPort?"]);
    assert.lengthOf(asked, 3);

    yield* record({
      type: "update",
      questionId: "q2",
      content: { options: [{ label: "4000" }, { label: "5000" }] },
    });
    const port = (yield* items)[1];
    assert.equal(port?.revision, 2);
    assert.equal(port?.question, "Port?");
    // The option it recommended is gone, so nothing is recommended.
    assert.isNull(port?.recommended);
    assert.include(
      yield* refusal(record({ type: "update", questionId: "q1", content: { topic: "Name" } })),
      "already says this",
    );

    // One stale answer refuses the whole set, so nothing is sent by halves.
    assert.include(yield* refusal(answer(["q1", 1], ["q2", 1])), 'changed "Port"');
    assert.lengthOf(yield* items, 3);
    assert.lengthOf((yield* orchestrator.getThreadProjection(threadId)).messages, 0);

    yield* answer(["q1", 1], ["q2", 2]);
    assert.deepEqual(
      (yield* items).map((item) => item.id),
      ["q3"],
    );
    const { messages, runs } = yield* orchestrator.getThreadProjection(threadId);
    assert.deepEqual(
      messages.map(({ text, createdBy }) => ({ text, createdBy })),
      [
        {
          text: "Answers to your open questions:\n\nName: Name?\nAnswer to q1\n\nPort: Port?\nAnswer to q2",
          createdBy: "user",
        },
      ],
    );
    assert.lengthOf(runs, 1);
    assert.include(yield* refusal(answer(["q1", 1])), "no longer open");

    yield* orchestrator.dispatch({
      type: "thread.open-questions.dismiss",
      commandId: CommandId.make("dismiss"),
      threadId,
      questionId: "q3",
    });
    assert.include(
      yield* refusal(record({ type: "withdraw", questionId: "q3" })),
      "q3 is not open",
    );
    // An id is never given out twice, so an old draft cannot answer a new question.
    yield* ask("Name");
    assert.deepEqual(
      (yield* items).map((item) => item.id),
      ["q4"],
    );
  }).pipe(Effect.provide(Layer.fresh(layerTest))),
);

it.effect(
  "a new question ends a snooze and holds off automatic settling, but edits do not wake",
  () =>
    Effect.gen(function* () {
      const { orchestrator, projections, record, ask } = yield* setup;
      const snooze = (id: string) =>
        orchestrator.dispatch({
          type: "thread.snooze",
          commandId: CommandId.make(id),
          threadId,
          snoozedUntil: "2099-07-25T09:00:00.000Z",
        });
      const settles = Effect.gen(function* () {
        const [candidate] = yield* projections.getSettlementCandidates(threadId);
        const nowMs = DateTime.toEpochMillis(yield* DateTime.now);
        return candidate !== undefined && isAutoSettlementCandidate(candidate, nowMs);
      });
      assert.isTrue(yield* settles);
      yield* snooze("snooze-1");
      yield* ask("Name");
      assert.isNull((yield* projections.getThread(threadId)).snoozedUntil);
      assert.isFalse(yield* settles);
      const { updatedAt } = yield* projections.getThread(threadId);
      yield* refusal(
        orchestrator.dispatch({
          type: "thread.auto-settle",
          commandId: CommandId.make("auto-settle"),
          threadId,
          snapshotAt: updatedAt,
        }),
      );

      yield* snooze("snooze-2");
      yield* record({ type: "update", questionId: "q1", content: { question: "New name?" } });
      assert.isNotNull((yield* projections.getThread(threadId)).snoozedUntil);
      assert.isNull((yield* projections.getThreadShell(threadId))?.pendingRuntimeRequest);
    }).pipe(Effect.provide(Layer.fresh(layerTest))),
);

it.effect("sends a delegated agent's question back to the agent that gave it the task", () =>
  Effect.gen(function* () {
    const { projections, ask, items } = yield* setup;
    const thread = yield* projections.getThread(threadId);
    yield* projections.apply({
      id: "delegate" as never,
      type: "thread.metadata-updated",
      threadId,
      occurredAt: yield* DateTime.now,
      payload: {
        ...thread,
        lineage: {
          ...thread.lineage,
          parentThreadId: ThreadId.make("thread:parent"),
          relationshipToParent: "subagent",
        },
      },
    });
    assert.include(yield* refusal(ask("Name")), "final reply");
    assert.lengthOf(yield* items, 0);
  }).pipe(Effect.provide(Layer.fresh(layerTest))),
);
