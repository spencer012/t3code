import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { formatRelativeTimeLabel } from "@t3tools/client-runtime/relative-time";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  selectThreadNotes,
  threadNoteCopyText,
  threadNoteDetail,
} from "@t3tools/client-runtime/state/thread-notes";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ThreadNote } from "@t3tools/contracts/threadNote";
import { T, useGT, useMessages, Var } from "gt-react";
import * as DateTime from "effect/DateTime";
import { CopyIcon, ExternalLinkIcon, StickyNoteIcon, XIcon } from "lucide-react";
import { type MouseEvent, useState } from "react";

import { useOpenLink } from "../../browser/useOpenLink";
import { writeTextToClipboard } from "../../hooks/useCopyToClipboard";
import { cn } from "../../lib/utils";
import { useThreadStructureValue } from "../../state/entities";
import { useEnvironmentScope } from "../../state/session";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from "../ui/tooltip";
import { ThreadDetailsControl, ThreadDetailsMoreButton } from "./ThreadDetailsControl";
import { ThreadDetailsSection } from "./ThreadDetailsSection";
import { THREAD_DETAILS_PANEL_ICON_CLASS } from "./threadDetailsPanelStyles";

const COLLAPSED_COUNT = 4;

/** Links and short facts an agent kept beside the thread for the user. Hidden while there are none. */
export function ThreadNotesPanel(props: { readonly threadRef: ScopedThreadRef }) {
  const notes = useThreadStructureValue(props.threadRef, selectThreadNotes);
  return notes.length === 0 ? null : (
    // Adjacent rows share the hover delay, so the next row's tooltip opens at once.
    <TooltipProvider>
      <ThreadNotesList
        key={`${props.threadRef.environmentId}:${props.threadRef.threadId}`}
        threadRef={props.threadRef}
        notes={notes}
      />
    </TooltipProvider>
  );
}

function ThreadNotesList(props: {
  readonly threadRef: ScopedThreadRef;
  readonly notes: ReadonlyArray<ThreadNote>;
}) {
  const { notes, threadRef } = props;
  const gt = useGT();
  const m = useMessages();
  const openLink = useOpenLink(threadRef);
  const canRemove = useEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope);
  const removeNote = useAtomCommand(threadEnvironment.removeNote, { reportFailure: false });
  const [expanded, setExpanded] = useState(false);

  const reportFailure = (title: string, error: unknown) =>
    toastManager.add(
      stackedThreadToast({
        type: "error",
        title,
        description: thrownErrorMessage(error, m) ?? String(error),
      }),
    );
  const copy = (note: ThreadNote) =>
    void writeTextToClipboard(threadNoteCopyText(note)).then(
      () => toastManager.add({ type: "success", title: gt`Copied “${{ label: note.label }}”` }),
      (error: unknown) => reportFailure(gt`Could not copy`, error),
    );
  const open = (note: ThreadNote, event: MouseEvent<HTMLElement>) => {
    if (event.button > 1) return;
    event.preventDefault();
    if (note.url === null) {
      if (event.button === 0) copy(note);
      return;
    }
    void openLink(note.url, {
      // A middle click leaves the app, as it does for links in the conversation.
      event: {
        metaKey: event.metaKey || event.button === 1,
        ctrlKey: event.ctrlKey || event.button === 1,
      },
    }).catch((error: unknown) => reportFailure(gt`Could not open the link`, error));
  };
  const remove = async (note: ThreadNote) => {
    const result = await removeNote({
      environmentId: threadRef.environmentId,
      input: { threadId: threadRef.threadId, noteId: note.id },
    });
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      reportFailure(gt`Could not remove the note`, squashAtomCommandFailure(result));
    }
  };

  return (
    <ThreadDetailsSection headingId="thread-details-notes-heading" title={gt`Links & notes`}>
      <ul className="m-0 list-none p-0">
        {(expanded ? notes : notes.slice(0, COLLAPSED_COUNT)).map((note) => {
          const Icon = note.url === null ? StickyNoteIcon : ExternalLinkIcon;
          return (
            <li key={note.id} className="group relative flex items-center rounded-lg">
              <Tooltip>
                <TooltipTrigger
                  delay={200}
                  render={
                    <ThreadDetailsControl
                      size="sm"
                      variant="ghost"
                      part="row"
                      multiline
                      onClick={(event) => open(note, event)}
                      onAuxClick={(event) => open(note, event)}
                    />
                  }
                >
                  <Icon aria-hidden className={THREAD_DETAILS_PANEL_ICON_CLASS} />
                  {/* Clear of the buttons only while they show, so an address is not cut short. */}
                  <span
                    className={cn(
                      "flex min-w-0 flex-1 flex-col gap-0.5",
                      canRemove
                        ? "group-hover:pe-12 group-focus-within:pe-12 pointer-coarse:pe-12 [@media(hover:none)]:pe-12"
                        : "group-hover:pe-6 group-focus-within:pe-6 pointer-coarse:pe-6 [@media(hover:none)]:pe-6",
                    )}
                  >
                    <span
                      dir="auto"
                      className="truncate text-sm font-medium leading-4 text-foreground/85"
                    >
                      {note.label}
                    </span>
                    <span
                      dir="auto"
                      className="truncate text-2xs font-normal leading-4 text-muted-foreground"
                    >
                      {threadNoteDetail(note)}
                    </span>
                  </span>
                </TooltipTrigger>
                <TooltipPopup side="left" className="max-w-80 whitespace-pre-wrap break-words">
                  {[note.url, note.text].filter((part) => part !== null).join("\n")}
                  <span className="mt-1 block text-muted-foreground">
                    <T>
                      Updated{" "}
                      <Var>{formatRelativeTimeLabel(DateTime.formatIso(note.updatedAt), m)}</Var>
                    </T>
                  </span>
                </TooltipPopup>
              </Tooltip>
              <div className="pointer-events-none absolute right-1 top-1/2 flex -translate-y-1/2 items-center gap-0.5 opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100 [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-100">
                <SharedTooltipTrigger
                  render={
                    <ThreadDetailsControl
                      size="icon-xs"
                      variant="ghost"
                      part="icon"
                      aria-label={gt`Copy ${{ label: note.label }}`}
                      onClick={() => copy(note)}
                    />
                  }
                  label={note.url === null ? <T>Copy text</T> : <T>Copy link</T>}
                  side="left"
                >
                  <CopyIcon aria-hidden className="size-3.5" />
                </SharedTooltipTrigger>
                {canRemove ? (
                  <SharedTooltipTrigger
                    render={
                      <ThreadDetailsControl
                        size="icon-xs"
                        variant="ghost"
                        part="icon"
                        tone="destructive"
                        aria-label={gt`Remove ${{ label: note.label }}`}
                        onClick={() => void remove(note)}
                      />
                    }
                    label={<T>Remove</T>}
                    side="left"
                  >
                    <XIcon aria-hidden className="size-3.5" />
                  </SharedTooltipTrigger>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      {notes.length > COLLAPSED_COUNT ? (
        <ThreadDetailsMoreButton
          expanded={expanded}
          remaining={notes.length - COLLAPSED_COUNT}
          onToggle={() => setExpanded(!expanded)}
        />
      ) : null}
    </ThreadDetailsSection>
  );
}
