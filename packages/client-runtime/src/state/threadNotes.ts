import type { ThreadNote } from "@t3tools/contracts/threadNote";
import { parseUrl } from "@t3tools/shared/url";

import type { ThreadStructure } from "./models.ts";

const NO_NOTES: ReadonlyArray<ThreadNote> = [];

/** A moved thread keeps its notes where it went; its links here are for the machine it left. */
export const selectThreadNotes = (structure: ThreadStructure | null): ReadonlyArray<ThreadNote> =>
  structure === null || structure.thread.handoff?.state === "departed"
    ? NO_NOTES
    : (structure.thread.notes?.items ?? NO_NOTES);

function linkTarget(url: string): string {
  const parsed = parseUrl(url);
  return parsed === null ? url : parsed.host + (parsed.pathname === "/" ? "" : parsed.pathname);
}

/** Shown under the label: where a link goes, host first so a label can never hide it, then the text. */
export const threadNoteDetail = (note: ThreadNote): string =>
  [note.url === null ? null : linkTarget(note.url), note.text]
    .filter((part) => part !== null)
    .join(" · ");

/** What copying a note puts on the clipboard. */
export const threadNoteCopyText = (note: ThreadNote): string => note.url ?? note.text ?? note.label;
