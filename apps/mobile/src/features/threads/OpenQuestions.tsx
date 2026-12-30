import { useAtomValue } from "@effect/atom-react";
import { useNavigation, type StaticScreenProps } from "@react-navigation/native";
import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import {
  expandedOpenQuestionId,
  NO_OPEN_QUESTION_DRAFTS,
  type OpenQuestionDraft,
  openQuestionDraftsAtom,
  openQuestionReply,
  openQuestionSelection,
  openQuestionStatus,
  readyOpenQuestionAnswers,
  selectOpenQuestions,
  selectRolledBackOpenQuestions,
  setOpenQuestionIncluded,
  setOpenQuestionText,
  toggleOpenQuestionOption,
  withOpenQuestionDraft,
  withoutOpenQuestionDrafts,
} from "@t3tools/client-runtime/state/open-questions";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { requestThreadMessageJump } from "@t3tools/client-runtime/thread-message-jump";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { MessageId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { type OpenQuestion, openQuestionItemId } from "@t3tools/contracts/openQuestion";
import { textDirection } from "@t3tools/shared/textDirection";
import { part, plural, T, useGT, useMessages } from "gt-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import * as Dialog from "../../components/ui/Dialog";
import { ListActionRow } from "../../components/ui/ListActionRow";
import { ListChoiceRow } from "../../components/ui/ListChoiceRow";
import { ListInputRow } from "../../components/ui/ListInputRow";
import { ListSection } from "../../components/ui/ListSection";
import { ListToggleRow } from "../../components/ui/ListToggleRow";
import { ScreenContent } from "../../components/ui/ScreenContent";
import { SheetFormScrollView } from "../../components/ui/SheetFormScrollView";
import { SheetHeader } from "../../components/ui/SheetHeader";
import { SheetPane } from "../../components/ui/SheetPane";
import { cn } from "../../lib/cn";
import { scopedThreadKey } from "../../lib/scopedEntities";
import { appAtomRegistry } from "../../state/atom-registry";
import { useQuietThreadShell } from "../../state/entities";
import { useEnvironmentScope } from "../../state/session";
import { environmentThreadDetails, threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { QuestionText } from "./PendingUserInputCard";

const useThreadOpenQuestions = (threadRef: ScopedThreadRef) =>
  useAtomValue(environmentThreadDetails.structureValueAtom(threadRef, selectOpenQuestions));

const useThreadDrafts = ({ environmentId, threadId }: ScopedThreadRef) =>
  useAtomValue(
    openQuestionDraftsAtom,
    (all) => all[scopedThreadKey(environmentId, threadId)] ?? NO_OPEN_QUESTION_DRAFTS,
  );

export const openQuestionsLabel = (gt: ReturnType<typeof useGT>, count: number) =>
  gt`${plural(
    { count },
    { one: part`${{ count }} open question`, other: part`${{ count }} open questions` },
  )}`;

/** Questions the agent left while it works. They add to a row's status and never replace it. */
export function OpenQuestionsBadge(props: { readonly count: number; readonly selected?: boolean }) {
  const gt = useGT();
  return props.count === 0 ? null : (
    <View
      accessibilityLabel={openQuestionsLabel(gt, props.count)}
      className="shrink-0 flex-row items-center gap-0.5"
    >
      <SymbolView
        name="questionmark.bubble"
        size={12}
        tintColorClassName={props.selected ? "accent-foreground" : "accent-adaptive-sky-600-400"}
        type="monochrome"
      />
      <Text
        className={cn(
          "text-xs font-t3-medium tabular-nums",
          props.selected ? "text-foreground" : "text-adaptive-sky-600-400",
        )}
      >
        {props.count > 99 ? "99+" : props.count}
      </Text>
    </View>
  );
}

/** One row above the composer while the thread has open questions. It opens them in a sheet. */
export function OpenQuestionsBar(props: { readonly threadRef: ScopedThreadRef }) {
  const { threadRef } = props;
  const gt = useGT();
  const navigation = useNavigation();
  const questions = useThreadOpenQuestions(threadRef);
  const drafts = useThreadDrafts(threadRef);
  if (questions.length === 0) return null;
  const ready = readyOpenQuestionAnswers(questions, drafts).length;
  const label = openQuestionsLabel(gt, questions.length);
  const topics = questions.map((question) => question.topic).join(", ");
  return (
    <View className="shrink-0 px-4 pb-2">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${topics}`}
        className="min-h-[44px] flex-row items-center gap-2 rounded-2xl border border-border bg-card-alt px-3.5 active:opacity-70"
        onPress={() => navigation.navigate("OpenQuestions", { ...threadRef })}
      >
        <SymbolView
          name="questionmark.bubble"
          size={16}
          tintColorClassName="accent-adaptive-sky-600-400"
          type="monochrome"
        />
        <Text className="shrink-0 text-sm font-t3-medium text-foreground">{label}</Text>
        <Text className="min-w-0 flex-1 text-sm text-foreground-muted" numberOfLines={1}>
          {topics}
        </Text>
        {ready > 0 ? (
          <Text className="shrink-0 text-xs text-adaptive-sky-600-400">
            {gt`${{ count: ready }} ready to send`}
          </Text>
        ) : null}
        <SymbolView
          name="chevron.up"
          size={12}
          tintColorClassName="accent-foreground-muted"
          type="monochrome"
        />
      </Pressable>
    </View>
  );
}

export function OpenQuestionsSheet({ route }: StaticScreenProps<ScopedThreadRef>) {
  const { environmentId, threadId } = route.params;
  const threadRef = { environmentId, threadId };
  const threadKey = scopedThreadKey(environmentId, threadId);
  const gt = useGT();
  const m = useMessages();
  const navigation = useNavigation();
  const questions = useThreadOpenQuestions(threadRef);
  const drafts = useThreadDrafts(threadRef);
  const workspaceRoot = useQuietThreadShell(threadRef)?.worktreePath ?? null;
  const canOperate = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const answerQuestions = useAtomCommand(threadEnvironment.answerOpenQuestions, {
    reportFailure: false,
  });
  const dismissQuestion = useAtomCommand(threadEnvironment.dismissOpenQuestion, {
    reportFailure: false,
  });
  const rolledBack = useAtomValue(
    environmentThreadDetails.structureValueAtom(threadRef, selectRolledBackOpenQuestions),
  ).split(" ");
  // What it opens at stays open while the user reads it, even if another question changes.
  const [pickedId, setPickedId] = useState(() =>
    expandedOpenQuestionId(questions, drafts, undefined),
  );
  const [busy, setBusy] = useState(false);

  const answers = readyOpenQuestionAnswers(questions, drafts);
  const ready = answers.length;
  const disabled = busy || !canOperate;
  const expandedId = expandedOpenQuestionId(questions, drafts, pickedId);

  const run = async (
    command: () => ReturnType<typeof answerQuestions> | ReturnType<typeof dismissQuestion>,
    questionIds: ReadonlyArray<string>,
    failureTitle: string,
  ) => {
    if (disabled) return;
    setBusy(true);
    const result = await command();
    setBusy(false);
    if (result._tag === "Success") {
      appAtomRegistry.update(openQuestionDraftsAtom, (all) =>
        withoutOpenQuestionDrafts(all, threadKey, questionIds),
      );
      setPickedId(undefined);
      if (questionIds.length === questions.length && navigation.isFocused()) navigation.goBack();
      return;
    }
    if (isAtomCommandInterrupted(result)) return;
    Dialog.alert(
      failureTitle,
      errorDisplayMessage(squashAtomCommandFailure(result), m) ?? gt`Try again.`,
    );
  };
  const send = () => {
    const [first, ...rest] = answers;
    if (first === undefined) return;
    void run(
      () =>
        answerQuestions({
          environmentId,
          input: { threadId, answers: [first, ...rest], creationSource: "mobile" },
        }),
      answers.map((answer) => answer.questionId),
      gt`Your answers were not sent`,
    );
  };

  return (
    <SheetPane>
      <SheetHeader title={gt`Open questions`} onClose={() => navigation.goBack()} />
      <ScreenContent>
        <SheetFormScrollView>
          {questions.length === 0 ? (
            <Text className="pt-6 text-center text-sm text-foreground-muted">
              <T>No open questions.</T>
            </Text>
          ) : null}
          {questions.map((question) => (
            <QuestionSection
              key={question.id}
              threadRef={threadRef}
              workspaceRoot={workspaceRoot}
              question={question}
              draft={drafts[question.id]}
              expanded={question.id === expandedId}
              disabled={disabled}
              onToggle={() => setPickedId(question.id === expandedId ? null : question.id)}
              onDraft={(change) => {
                setPickedId(expandedId);
                appAtomRegistry.update(openQuestionDraftsAtom, (all) =>
                  withOpenQuestionDraft(all, threadKey, questions, question.id, change),
                );
              }}
              onShowInChat={
                rolledBack.includes(question.id)
                  ? undefined
                  : () => {
                      navigation.goBack();
                      requestThreadMessageJump(
                        threadKey,
                        MessageId.make(openQuestionItemId(threadId, question.id)),
                      );
                    }
              }
              onDismiss={() =>
                void run(
                  () =>
                    dismissQuestion({
                      environmentId,
                      input: { threadId, questionId: question.id },
                    }),
                  [question.id],
                  gt`The question was not dismissed`,
                )
              }
            />
          ))}
          {questions.length > 0 ? (
            <View className="gap-2">
              <Button
                fullWidth
                tone={ready > 0 ? "primary" : "secondary"}
                disabled={disabled || ready === 0}
                loading={busy}
                onPress={send}
                label={
                  ready === 0
                    ? gt`Send answers`
                    : gt`${plural(
                        { count: ready },
                        {
                          one: part`Send ${{ count: ready }} answer`,
                          other: part`Send ${{ count: ready }} answers`,
                        },
                      )}`
                }
              />
              {canOperate && ready === questions.length ? null : (
                <Text textRole="footnote" className="px-4 text-center text-foreground-muted">
                  {canOperate
                    ? gt`Questions you leave out stay open.`
                    : gt`This connection cannot submit answers.`}
                </Text>
              )}
            </View>
          ) : null}
        </SheetFormScrollView>
      </ScreenContent>
    </SheetPane>
  );
}

function QuestionSection(props: {
  readonly threadRef: ScopedThreadRef;
  readonly workspaceRoot: string | null;
  readonly question: OpenQuestion;
  readonly draft: OpenQuestionDraft | undefined;
  readonly expanded: boolean;
  readonly disabled: boolean;
  readonly onToggle: () => void;
  readonly onDraft: (change: (draft: OpenQuestionDraft | undefined) => OpenQuestionDraft) => void;
  /** Absent when the turn that asked was rolled back, which hides it from the conversation. */
  readonly onShowInChat: (() => void) | undefined;
  readonly onDismiss: () => void;
}) {
  const { question, draft, expanded, disabled, onDraft } = props;
  const gt = useGT();
  const status = openQuestionStatus(question, draft);
  const selected = openQuestionSelection(question, draft);
  const note =
    status === "ready"
      ? gt`Ready to send`
      : status === "too-long"
        ? gt`Too long to send`
        : status === "changed"
          ? gt`Changed since you answered`
          : status === "empty" && question.revision > 1
            ? gt({ context: "the agent edited its question" })`Updated`
            : null;
  const youDecide = gt({ context: "answer that leaves the choice to the agent" })`You decide`;
  return (
    <ListSection separated>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[question.topic, note, expanded ? null : question.question]
          .filter(Boolean)
          .join(", ")}
        accessibilityState={{ expanded }}
        className="min-h-14 flex-row items-center gap-3 px-4 py-3 active:bg-subtle"
        onPress={props.onToggle}
      >
        <View className="min-w-0 flex-1 gap-0.5">
          <Text textRole="body" className="font-t3-medium">
            {question.topic}
          </Text>
          {expanded ? null : (
            <Text textRole="footnote" className="text-foreground-secondary" numberOfLines={2}>
              {question.question}
            </Text>
          )}
          {note === null ? null : (
            <Text
              textRole="footnote"
              className={
                status === "changed" || status === "too-long"
                  ? "text-warning-foreground"
                  : "text-adaptive-sky-600-400"
              }
            >
              {note}
            </Text>
          )}
        </View>
        <SymbolView
          name={expanded ? "chevron.up" : "chevron.down"}
          size={12}
          tintColorClassName="accent-foreground-muted"
          type="monochrome"
        />
      </Pressable>
      {expanded ? (
        <View className="gap-2 px-4 py-3">
          {[question.question, question.context].map((markdown, index) => (
            <QuestionText
              // oxlint-disable-next-line react/no-array-index-key -- two fixed slots
              key={index}
              markdown={markdown}
              environmentId={props.threadRef.environmentId}
              threadId={props.threadRef.threadId}
              workspaceRoot={props.workspaceRoot}
              setDirection={textDirection(question.question)}
              preserveSoftBreaks
            />
          ))}
        </View>
      ) : null}
      {expanded
        ? question.options.map((option) => (
            <ListChoiceRow
              key={option.label}
              label={option.label}
              {...(option.description ? { description: option.description } : {})}
              meta={
                option.label === question.recommended ? (
                  <Text textRole="footnote" className="text-foreground-muted">
                    <T>Recommended</T>
                  </Text>
                ) : undefined
              }
              multiple={question.multiSelect}
              selected={selected.includes(option.label)}
              disabled={disabled}
              onPress={() =>
                onDraft((current) => toggleOpenQuestionOption(question, current, option.label))
              }
            />
          ))
        : null}
      {expanded ? (
        <ListInputRow
          accessibilityLabel={question.question}
          placeholder={
            question.options.length > 0 ? gt`Add a note or your own answer` : gt`Your answer`
          }
          multiline
          disabled={disabled}
          value={draft?.customAnswer ?? ""}
          onChangeText={(text) =>
            onDraft((current) => setOpenQuestionText(question, current, text))
          }
        />
      ) : null}
      {expanded && draft !== undefined && status !== "empty" && status !== "too-long" ? (
        <ListToggleRow
          label={gt`Send this answer`}
          disabled={disabled}
          value={status === "ready"}
          onValueChange={(included) =>
            onDraft((current) => setOpenQuestionIncluded(question, current ?? draft, included))
          }
        />
      ) : null}
      {expanded ? (
        <ListActionRow
          icon="robot"
          label={youDecide}
          disabled={disabled}
          onPress={() => onDraft((current) => openQuestionReply(question, current, youDecide))}
        />
      ) : null}
      {expanded ? (
        <ListActionRow
          icon="arrow.up.right"
          label={
            props.onShowInChat ? gt`Show in chat` : gt`The chat was rewound to before this question`
          }
          disabled={props.onShowInChat === undefined}
          onPress={() => props.onShowInChat?.()}
        />
      ) : null}
      {expanded ? (
        <ListActionRow
          icon="xmark"
          label={gt`Dismiss`}
          disabled={disabled}
          onPress={props.onDismiss}
        />
      ) : null}
    </ListSection>
  );
}
