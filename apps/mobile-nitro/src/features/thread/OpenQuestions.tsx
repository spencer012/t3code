import { useAtomValue } from "@effect/atom-react";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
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
  type AtomCommandResult,
  isAtomCommandInterrupted,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { requestThreadMessageJump } from "@t3tools/client-runtime/thread-message-jump";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { MessageId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { type OpenQuestion, openQuestionItemId } from "@t3tools/contracts/openQuestion";
import { msg, part, plural } from "gt-i18n";
import { type StackNavigationProp, useNavigation, useRoute } from "nitro-ui-navigation";
import { Text, TextInput, View } from "nitro-ui-renderer";
import { useState } from "react";

import { m as mNow, useMessages } from "../../i18n/messages.ts";
import type { DetailRoutes } from "../../routes.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { useEnvironmentScope } from "../../state/server.ts";
import { environmentThreadDetails, threadEnvironment } from "../../state/threads.ts";
import { Button } from "../../ui/Button.tsx";
import { GroupedRow, GroupedSection } from "../../ui/Grouped.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { MenuOverlay } from "../../ui/MenuButton.tsx";
import { NavigationBar } from "../../ui/NavigationBar.tsx";
import { Pressable } from "../../ui/Pressable.tsx";
import { ScrollPage } from "../../ui/ScrollPage.tsx";
import { Switch } from "../../ui/Switch.tsx";
import { useTheme } from "../../ui/theme.ts";
import { alert } from "../../ui/uikit.ts";
import { MessageMarkdown } from "./MessageMarkdown.tsx";

const NOOP_SELECT = () => {};
const BADGE_LAYOUT = { flexDirection: "row", alignItems: "center", gap: 2 } as const;

const useThreadOpenQuestions = (threadRef: ScopedThreadRef) =>
  useAtomValue(environmentThreadDetails.structureValueAtom(threadRef, selectOpenQuestions));

const useThreadDrafts = (threadRef: ScopedThreadRef) =>
  useAtomValue(
    openQuestionDraftsAtom,
    (all) => all[scopedThreadKey(threadRef)] ?? NO_OPEN_QUESTION_DRAFTS,
  );

const openQuestionsLabel = (count: number) =>
  msg`${plural({ count }, { one: part`${{ count }} open question`, other: part`${{ count }} open questions` })}`;

/** apps/mobile's OpenQuestionsBadge: adds to a row's status and never replaces it. */
export function OpenQuestionsBadge(props: {
  readonly count: number;
  readonly color?: string | null;
  readonly opacity?: number;
}) {
  const theme = useTheme();
  if (props.count === 0) return null;
  const color = props.color ?? theme.working;
  return (
    <View layout={BADGE_LAYOUT} style={{ opacity: props.opacity ?? 1 }}>
      <Icon name="questionmark.bubble" size={12} color={color} />
      <Text fontSize={12} fontWeight="medium" color={color}>
        {props.count > 99 ? "99+" : String(props.count)}
      </Text>
    </View>
  );
}

/** apps/mobile's OpenQuestionsBar: one row above the composer that opens the questions. */
export function OpenQuestionsBar(props: { readonly threadRef: ScopedThreadRef }) {
  const { threadRef } = props;
  const theme = useTheme();
  const m = useMessages();
  const navigation = useNavigation<StackNavigationProp<DetailRoutes>>();
  const questions = useThreadOpenQuestions(threadRef);
  const drafts = useThreadDrafts(threadRef);
  if (questions.length === 0) return null;
  const ready = readyOpenQuestionAnswers(questions, drafts).length;
  return (
    <Pressable
      onPress={() => navigation.push("OpenQuestions", threadRef)}
      layout={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        minHeight: 44,
        marginBottom: 8,
        paddingLeft: 14,
        paddingRight: 14,
        borderWidth: 1,
      }}
      style={{ background: theme.cardAlt, borderColor: theme.border, cornerRadius: 16 }}
    >
      <Icon name="questionmark.bubble" size={16} color={theme.working} />
      <Text fontSize={14} fontWeight="medium" color={theme.foreground}>
        {m(openQuestionsLabel(questions.length))}
      </Text>
      <Text
        fontSize={14}
        color={theme.muted}
        numberOfLines={1}
        ellipsizeMode="tail"
        iosRenderer="label"
        layout={{ flex: 1, minWidth: 0 }}
      >
        {questions.map((question) => question.topic).join(", ")}
      </Text>
      {ready > 0 ? (
        <Text fontSize={12} color={theme.working}>
          {m(msg`${{ count: ready }} ready to send`)}
        </Text>
      ) : null}
      <Icon name="chevron.up" size={12} color={theme.muted} />
    </Pressable>
  );
}

/** apps/mobile's OpenQuestionsSheet: answer some or all of the questions and send them together. */
export function OpenQuestionsScreen() {
  const theme = useTheme();
  const m = useMessages();
  const navigation = useNavigation<StackNavigationProp<DetailRoutes>>();
  const params = useRoute().params as DetailRoutes["OpenQuestions"];
  const [threadRef] = useState(() => ({
    environmentId: params.environmentId,
    threadId: params.threadId,
  }));
  const { environmentId, threadId } = threadRef;
  const threadKey = scopedThreadKey(threadRef);
  const questions = useThreadOpenQuestions(threadRef);
  const drafts = useThreadDrafts(threadRef);
  const canOperate = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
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
    command: () => Promise<AtomCommandResult<unknown, unknown>>,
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
    alert(
      failureTitle,
      errorDisplayMessage(squashAtomCommandFailure(result), mNow) ?? mNow(msg("Try again.")),
    );
  };
  const send = () => {
    const [first, ...rest] = answers;
    if (first === undefined) return;
    void run(
      () =>
        runAtomCommand(
          appAtomRegistry,
          threadEnvironment.answerOpenQuestions,
          {
            environmentId,
            input: { threadId, answers: [first, ...rest], creationSource: "mobile" },
          },
          { reportFailure: false },
        ),
      answers.map((answer) => answer.questionId),
      m(msg("Your answers were not sent")),
    );
  };

  return (
    <View layout={{ flex: 1 }} style={{ background: theme.screen }}>
      <NavigationBar title={{ text: m(msg("Open questions")) }} />
      <ScrollPage lazy gap={20} paddingTop={16} paddingBottom={24} paddingHorizontal={16}>
        {questions.length === 0 ? (
          <Text key="empty" fontSize={14} color={theme.muted} textAlign="center">
            {m(msg("No open questions."))}
          </Text>
        ) : null}
        {questions.map((question) => (
          <QuestionSection
            key={question.id}
            threadRef={threadRef}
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
                  runAtomCommand(
                    appAtomRegistry,
                    threadEnvironment.dismissOpenQuestion,
                    { environmentId, input: { threadId, questionId: question.id } },
                    { reportFailure: false },
                  ),
                [question.id],
                m(msg("The question was not dismissed")),
              )
            }
          />
        ))}
        {questions.length > 0 ? (
          <View key="send" layout={{ gap: 8 }}>
            <Button
              fullWidth
              tone={ready > 0 ? "primary" : "secondary"}
              disabled={disabled || ready === 0}
              onPress={send}
              label={
                ready === 0
                  ? m(msg("Send answers"))
                  : m(
                      msg`${plural({ count: ready }, { one: part`Send ${{ count: ready }} answer`, other: part`Send ${{ count: ready }} answers` })}`,
                    )
              }
            />
            {canOperate && ready === questions.length ? null : (
              <Text fontSize={13} color={theme.muted} textAlign="center" numberOfLines={0}>
                {canOperate
                  ? m(msg("Questions you leave out stay open."))
                  : m(msg("This connection cannot submit answers."))}
              </Text>
            )}
          </View>
        ) : null}
      </ScrollPage>
    </View>
  );
}

function QuestionSection(props: {
  readonly threadRef: ScopedThreadRef;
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
  const theme = useTheme();
  const m = useMessages();
  // The native field keeps its own text, so text set for the user needs a fresh field.
  const [fieldKey, setFieldKey] = useState(0);
  const status = openQuestionStatus(question, draft);
  const selected = openQuestionSelection(question, draft);
  const note =
    status === "ready"
      ? m(msg("Ready to send"))
      : status === "too-long"
        ? m(msg("Too long to send"))
        : status === "changed"
          ? m(msg("Changed since you answered"))
          : status === "empty" && question.revision > 1
            ? m(msg({ context: "the agent edited its question" })`Updated`)
            : null;
  const youDecide = m(msg({ context: "answer that leaves the choice to the agent" })`You decide`);
  return (
    <GroupedSection separated>
      <Pressable
        onPress={props.onToggle}
        layout={{
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          minHeight: 56,
          paddingLeft: 16,
          paddingRight: 16,
          paddingTop: 12,
          paddingBottom: 12,
        }}
      >
        <View layout={{ flex: 1, gap: 2 }}>
          <Text fontSize={16} fontWeight="medium" color={theme.foreground} numberOfLines={0}>
            {question.topic}
          </Text>
          {expanded ? null : (
            <Text fontSize={14} color={theme.secondary} numberOfLines={2} ellipsizeMode="tail">
              {question.question}
            </Text>
          )}
          {note === null ? null : (
            <Text
              fontSize={13}
              color={
                status === "changed" || status === "too-long"
                  ? theme.warningForeground
                  : theme.working
              }
            >
              {note}
            </Text>
          )}
        </View>
        <Icon name={expanded ? "chevron.up" : "chevron.down"} size={12} color={theme.muted} />
      </Pressable>
      {expanded ? (
        <View layout={{ gap: 8, padding: 16 }}>
          <MessageMarkdown threadRef={props.threadRef} text={question.question} />
          <MessageMarkdown threadRef={props.threadRef} text={question.context} />
        </View>
      ) : null}
      {expanded
        ? question.options.map((option) => {
            const isSelected = selected.includes(option.label);
            const title = [option.label, option.description].filter(Boolean).join(", ");
            return (
              <View
                key={option.label}
                layout={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  minHeight: 56,
                  paddingLeft: 16,
                  paddingRight: 16,
                  paddingTop: 12,
                  paddingBottom: 12,
                }}
                style={{ opacity: disabled ? 0.45 : 1 }}
              >
                <View layout={{ flex: 1, gap: 2 }}>
                  <Text fontSize={16} color={theme.foreground} numberOfLines={0}>
                    {option.label}
                  </Text>
                  {option.description ? (
                    <Text fontSize={14} lineHeight={20} color={theme.secondary} numberOfLines={0}>
                      {option.description}
                    </Text>
                  ) : null}
                  {option.label === question.recommended ? (
                    <Text fontSize={13} color={theme.muted}>
                      {m(msg("Recommended"))}
                    </Text>
                  ) : null}
                </View>
                <View layout={{ width: 24, alignItems: "center" }}>
                  {isSelected ? (
                    <Icon name="checkmark" size={18} color={theme.primaryText} />
                  ) : null}
                </View>
                {disabled ? null : (
                  <MenuOverlay
                    items={[]}
                    onSelect={NOOP_SELECT}
                    accessibilityTitle={
                      isSelected
                        ? m(msg`${{ title }} (selected)`)
                        : m(msg`${{ title }} (not selected)`)
                    }
                    onPress={() =>
                      onDraft((current) =>
                        toggleOpenQuestionOption(question, current, option.label),
                      )
                    }
                  />
                )}
              </View>
            );
          })
        : null}
      {expanded ? (
        <TextInput
          key={`field:${fieldKey}`}
          multiline
          defaultValue={draft?.customAnswer ?? ""}
          placeholder={
            question.options.length > 0
              ? m(msg("Add a note or your own answer"))
              : m(msg("Your answer"))
          }
          onBeforeTextChange={(edit) => (disabled ? edit.text : edit.proposedText)}
          onTextChanged={(change) =>
            onDraft((current) => setOpenQuestionText(question, current, change.text))
          }
          layout={{
            minHeight: 72,
            maxHeight: 200,
            height: undefined,
            paddingLeft: 16,
            paddingRight: 16,
            paddingTop: 12,
            paddingBottom: 12,
          }}
        />
      ) : null}
      {expanded && draft !== undefined && status !== "empty" && status !== "too-long" ? (
        <GroupedRow
          title={m(msg("Send this answer"))}
          accessory={
            <Switch
              accessibilityTitle={m(msg("Send this answer"))}
              disabled={disabled}
              value={status === "ready"}
              onChange={(included) =>
                onDraft((current) => setOpenQuestionIncluded(question, current ?? draft, included))
              }
            />
          }
        />
      ) : null}
      {expanded ? (
        <GroupedRow
          icon="robot"
          title={youDecide}
          disabled={disabled}
          onPress={() => {
            onDraft((current) => openQuestionReply(question, current, youDecide));
            setFieldKey((current) => current + 1);
          }}
        />
      ) : null}
      {expanded ? (
        <GroupedRow
          icon="arrow.up.right"
          title={
            props.onShowInChat
              ? m(msg("Show in chat"))
              : m(msg("The chat was rewound to before this question"))
          }
          disabled={props.onShowInChat === undefined}
          onPress={() => props.onShowInChat?.()}
        />
      ) : null}
      {expanded ? (
        <GroupedRow
          icon="xmark"
          title={m(msg("Dismiss"))}
          disabled={disabled}
          onPress={props.onDismiss}
        />
      ) : null}
    </GroupedSection>
  );
}
