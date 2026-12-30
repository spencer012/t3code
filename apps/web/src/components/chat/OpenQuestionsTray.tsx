import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  expandedOpenQuestionId,
  type OpenQuestionDraft,
  openQuestionReply,
  openQuestionSelection,
  openQuestionStatus,
  readyOpenQuestionAnswers,
  selectOpenQuestions,
  selectRolledBackOpenQuestions,
  setOpenQuestionIncluded,
  setOpenQuestionText,
  toggleOpenQuestionOption,
} from "@t3tools/client-runtime/state/open-questions";
import { MessageId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { type OpenQuestion, openQuestionItemId } from "@t3tools/contracts/openQuestion";
import { useNavigate } from "@tanstack/react-router";
import { part, plural, useGT, useMessages } from "gt-react";
import { MessageCircleQuestionIcon } from "lucide-react";
import { useId, useRef, useState } from "react";

import { openAssistantCitation, useSideChatParentId } from "~/lib/assistantCitationNavigation";
import { cn } from "~/lib/utils";
import {
  forgetOpenQuestionDrafts,
  updateOpenQuestionDraft,
  useOpenQuestionDrafts,
} from "~/openQuestionDraftStore";
import { useThreadStructureValue } from "~/state/entities";
import { threadEnvironment } from "~/state/threads";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";
import { textDirection } from "~/textDirection";
import ChatMarkdown from "../ChatMarkdown";
import { Button } from "../ui/button";
import { Checkbox, CheckboxMark } from "../ui/checkbox";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import { ComposerBanner } from "./ComposerBanner";
import { OptionRadio } from "./ComposerPendingUserInputPanel";

// The gray pulls the info blue inside sRGB. Outside it, Chromium can paint this border lime.
const trayColors = cn(
  "[--tray-blue:color-mix(in_srgb,var(--info)_92%,gray)]",
  "[--chat-composer-attached-outline:color-mix(in_srgb,var(--tray-blue)_36%,transparent)]",
  "[--chat-composer-attached-tint:color-mix(in_srgb,var(--tray-blue)_8%,transparent)]",
);

/**
 * Questions the agent left while it keeps working. Closed, it is one row that always shows how
 * many are open; the message box below stays an ordinary message box either way.
 */
export function OpenQuestionsTray({
  threadRef,
  cwd,
  disabled,
  compact,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly cwd: string | undefined;
  readonly disabled: boolean;
  /** A blocking question or an approval is on screen below, and needs the room more. */
  readonly compact: boolean;
}) {
  const questions = useThreadStructureValue(threadRef, selectOpenQuestions);
  return questions.length === 0 ? null : (
    <Tray
      threadRef={threadRef}
      cwd={cwd}
      disabled={disabled}
      compact={compact}
      questions={questions}
    />
  );
}

function Tray({
  threadRef,
  cwd,
  disabled,
  compact,
  questions,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly cwd: string | undefined;
  readonly disabled: boolean;
  readonly compact: boolean;
  readonly questions: ReadonlyArray<OpenQuestion>;
}) {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const parentThreadId = useSideChatParentId(threadRef);
  const drafts = useOpenQuestionDrafts(threadRef);
  const rolledBack = useThreadStructureValue(threadRef, selectRolledBackOpenQuestions).split(" ");
  const [open, setOpen] = useState(false);
  const [pickedId, setPickedId] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const answerQuestions = useOrchestrationCommand(threadEnvironment.answerOpenQuestions, {
    reportFailure: false,
  });
  const dismissQuestion = useOrchestrationCommand(threadEnvironment.dismissOpenQuestion, {
    reportFailure: false,
  });

  const answers = readyOpenQuestionAnswers(questions, drafts);
  const count = questions.length;
  const ready = answers.length;
  const expandedId = expandedOpenQuestionId(questions, drafts, pickedId);
  const changeOpen = (next: boolean) => {
    setOpen(next);
    // What it opens at stays open while the user reads it, even if another question changes. Opened
    // again, as after a look at the source, it is back at the same question.
    if (next) setPickedId(expandedOpenQuestionId(questions, drafts, pickedId ?? undefined));
  };

  const run = async (
    command: () => ReturnType<typeof answerQuestions> | ReturnType<typeof dismissQuestion>,
    questionIds: ReadonlyArray<string>,
    failureTitle: string,
  ) => {
    if (busy || disabled) return;
    setBusy(true);
    const result = await command();
    setBusy(false);
    if (result._tag === "Success") {
      forgetOpenQuestionDrafts(threadRef, questionIds);
      setPickedId(undefined);
      return;
    }
    toastManager.add({
      type: "error",
      title: failureTitle,
      description: thrownErrorMessage(squashAtomCommandFailure(result), m),
    });
  };
  const send = () => {
    const [first, ...rest] = answers;
    if (first === undefined) return;
    void run(
      () =>
        answerQuestions({
          environmentId: threadRef.environmentId,
          input: { threadId: threadRef.threadId, answers: [first, ...rest] },
        }),
      answers.map((answer) => answer.questionId),
      gt`Your answers were not sent`,
    );
  };
  const showInChat = (question: OpenQuestion) => {
    // Open, the list would cover the messages around the question.
    changeOpen(false);
    openAssistantCitation(
      navigate,
      {
        version: 1,
        ...threadRef,
        messageId: MessageId.make(openQuestionItemId(threadRef.threadId, question.id)),
        text: question.topic,
        start: 0,
        end: question.topic.length,
        prefix: "",
        suffix: "",
      },
      parentThreadId,
    );
  };

  return (
    <ComposerBanner.Attachment>
      <ComposerBanner.Root
        data-open-questions-tray={open ? "open" : "closed"}
        className={trayColors}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !open || event.nativeEvent.isComposing) return;
          event.preventDefault();
          event.stopPropagation();
          changeOpen(false);
          triggerRef.current?.focus();
        }}
      >
        <Collapsible open={open} onOpenChange={changeOpen}>
          <CollapsibleTrigger
            ref={triggerRef}
            render={<ComposerBanner.Row render={<button type="button" />} />}
            title={open ? gt`Hide open questions` : gt`Show open questions`}
          >
            <ComposerBanner.Icon className="text-info-foreground [&>svg]:size-3.5">
              <MessageCircleQuestionIcon />
            </ComposerBanner.Icon>
            <ComposerBanner.Content>
              <span className="flex-none font-medium text-foreground tabular-nums">
                {gt`${plural(
                  { count },
                  {
                    one: part`${{ count }} open question`,
                    other: part`${{ count }} open questions`,
                  },
                )}`}
              </span>
              {open ? null : (
                <>
                  <ComposerBanner.Separator />
                  <span className="min-w-0 truncate text-secondary-label" dir="auto">
                    {questions.map((question) => question.topic).join(", ")}
                  </span>
                </>
              )}
            </ComposerBanner.Content>
            <ComposerBanner.Actions>
              {ready > 0 && !open ? (
                <span className="text-info-foreground tabular-nums">
                  {gt`${{ count: ready }} ready to send`}
                </span>
              ) : null}
              <ComposerBanner.ToggleIcon expanded={open} />
            </ComposerBanner.Actions>
          </CollapsibleTrigger>
          <CollapsiblePanel>
            <ComposerBanner.Scroll
              className={compact ? "max-h-[min(16rem,30dvh)]" : "max-h-[min(32rem,55dvh)]"}
            >
              <ul className="flex flex-col gap-px pb-1">
                {questions.map((question) => (
                  <QuestionItem
                    key={question.id}
                    question={question}
                    draft={drafts[question.id]}
                    expanded={question.id === expandedId}
                    disabled={disabled || busy}
                    cwd={cwd}
                    threadRef={threadRef}
                    onExpandedChange={(expanded) => setPickedId(expanded ? question.id : null)}
                    onDraft={(change) => {
                      setPickedId(expandedId);
                      updateOpenQuestionDraft(threadRef, questions, question.id, change);
                    }}
                    onSend={send}
                    onShowInChat={
                      rolledBack.includes(question.id) ? undefined : () => showInChat(question)
                    }
                    onDismiss={() =>
                      void run(
                        () =>
                          dismissQuestion({
                            environmentId: threadRef.environmentId,
                            input: { threadId: threadRef.threadId, questionId: question.id },
                          }),
                        [question.id],
                        gt`The question was not dismissed`,
                      )
                    }
                  />
                ))}
              </ul>
            </ComposerBanner.Scroll>
            <div className="flex items-center justify-end gap-2 px-2 py-1.5">
              <span className="min-w-0 flex-1 text-secondary-label text-xs">
                {ready < count ? gt`Questions you leave out stay open.` : null}
              </span>
              <Button
                type="button"
                size="sm"
                disabled={disabled || busy || ready === 0}
                onClick={send}
              >
                {ready === 0
                  ? gt`Send answers`
                  : gt`${plural(
                      { count: ready },
                      {
                        one: part`Send ${{ count: ready }} answer`,
                        other: part`Send ${{ count: ready }} answers`,
                      },
                    )}`}
              </Button>
            </div>
          </CollapsiblePanel>
        </Collapsible>
      </ComposerBanner.Root>
    </ComposerBanner.Attachment>
  );
}

function QuestionItem({
  question,
  draft,
  expanded,
  disabled,
  cwd,
  threadRef,
  onExpandedChange,
  onDraft,
  onSend,
  onShowInChat,
  onDismiss,
}: {
  readonly question: OpenQuestion;
  readonly draft: OpenQuestionDraft | undefined;
  readonly expanded: boolean;
  readonly disabled: boolean;
  readonly cwd: string | undefined;
  readonly threadRef: ScopedThreadRef;
  readonly onExpandedChange: (expanded: boolean) => void;
  readonly onDraft: (change: (draft: OpenQuestionDraft | undefined) => OpenQuestionDraft) => void;
  readonly onSend: () => void;
  /** Absent when the turn that asked was rolled back, which hides it from the conversation. */
  readonly onShowInChat: (() => void) | undefined;
  readonly onDismiss: () => void;
}) {
  const gt = useGT();
  const questionTextId = useId();
  const status = openQuestionStatus(question, draft);
  const selected = openQuestionSelection(question, draft);
  const topicDirection = textDirection(question.topic);

  return (
    <li>
      <Collapsible open={expanded} onOpenChange={onExpandedChange}>
        <div className="flex min-h-8 items-center gap-2 ps-2 pe-1">
          <Checkbox
            aria-label={gt`Send the answer to ${{ topic: question.topic }}`}
            checked={status === "ready"}
            disabled={disabled || status === "empty" || status === "too-long"}
            onCheckedChange={(checked) => {
              if (draft)
                onDraft((current) => setOpenQuestionIncluded(question, current ?? draft, checked));
            }}
          />
          <CollapsibleTrigger
            render={<button type="button" />}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-1 py-1 text-start text-sm outline-none hover:bg-foreground/5 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <span
              className={cn(
                "truncate font-medium",
                expanded ? "min-w-0 flex-1" : "max-w-1/2 flex-none",
              )}
              dir={topicDirection}
            >
              {question.topic}
            </span>
            {expanded ? null : (
              <span className="min-w-0 flex-1 truncate text-secondary-label text-xs" dir="auto">
                {question.question}
              </span>
            )}
            {status === "changed" || status === "too-long" ? (
              <span className="flex-none text-warning-foreground text-xs">
                {status === "changed" ? gt`Changed since you answered` : gt`Too long to send`}
              </span>
            ) : question.revision > 1 && status === "empty" ? (
              <span className="flex-none text-info-foreground text-xs">
                {gt({ context: "the agent edited its question" })`Updated`}
              </span>
            ) : null}
            <ComposerBanner.ToggleIcon expanded={expanded} />
          </CollapsibleTrigger>
        </div>
        <CollapsiblePanel>
          <div className="flex flex-col gap-2 ps-9 pe-3 pb-3 sm:ps-8.5">
            <div id={questionTextId} className="wrap-anywhere">
              <ChatMarkdown
                text={question.question}
                cwd={cwd}
                threadRef={threadRef}
                lineBreaks
                className="text-foreground text-sm"
              />
            </div>
            <ChatMarkdown
              text={question.context}
              cwd={cwd}
              threadRef={threadRef}
              lineBreaks
              className="text-secondary-label text-xs wrap-anywhere"
            />
            {question.options.length > 0 ? (
              <div role="group" aria-labelledby={questionTextId} className="-ms-1.5">
                {question.options.map((option) => {
                  const isSelected = selected.includes(option.label);
                  return (
                    <button
                      key={option.label}
                      type="button"
                      aria-pressed={isSelected}
                      disabled={disabled}
                      onClick={() =>
                        onDraft((current) =>
                          toggleOpenQuestionOption(question, current, option.label),
                        )
                      }
                      className={cn(
                        "flex w-full cursor-pointer items-start gap-2.5 rounded-md px-1.5 py-1.5 text-start outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
                        isSelected ? "text-foreground" : "text-foreground/80 hover:bg-muted/30",
                      )}
                    >
                      <span className="flex h-5 shrink-0 items-center">
                        {question.multiSelect ? (
                          <CheckboxMark checked={isSelected} />
                        ) : (
                          <OptionRadio checked={isSelected} />
                        )}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5 wrap-anywhere">
                        <span className="font-medium text-sm" dir={textDirection(option.label)}>
                          {option.label}
                          {option.label === question.recommended ? (
                            <span className="ms-1.5 font-normal text-secondary-label text-xs">
                              {gt`Recommended`}
                            </span>
                          ) : null}
                        </span>
                        {option.description ? (
                          <span className="text-secondary-label text-xs" dir="auto">
                            {option.description}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}
            <Textarea
              size="sm"
              rows={2}
              aria-labelledby={questionTextId}
              placeholder={
                question.options.length > 0 ? gt`Add a note or your own answer` : gt`Your answer`
              }
              value={draft?.customAnswer ?? ""}
              disabled={disabled}
              onChange={(event) => {
                const text = event.target.value;
                onDraft((current) => setOpenQuestionText(question, current, text));
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return;
                event.preventDefault();
                event.stopPropagation();
                onSend();
              }}
            />
            <div className="-ms-2 flex flex-wrap items-center gap-1">
              <Button
                type="button"
                size="xs"
                variant="ghost"
                disabled={disabled}
                onClick={() =>
                  onDraft((current) =>
                    openQuestionReply(
                      question,
                      current,
                      gt({ context: "answer that leaves the choice to the agent" })`You decide`,
                    ),
                  )
                }
              >
                {gt({ context: "answer that leaves the choice to the agent" })`You decide`}
              </Button>
              {onShowInChat ? (
                <Button type="button" size="xs" variant="ghost" onClick={onShowInChat}>
                  {gt`Show in chat`}
                </Button>
              ) : (
                <span className="px-2 text-secondary-label text-xs">
                  {gt`The chat was rewound to before this question`}
                </span>
              )}
              <Button
                type="button"
                size="xs"
                variant="ghost"
                disabled={disabled}
                onClick={onDismiss}
                title={gt`Close the question without answering`}
              >
                {gt`Dismiss`}
              </Button>
            </div>
          </div>
        </CollapsiblePanel>
      </Collapsible>
    </li>
  );
}
