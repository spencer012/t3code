import {
  THREAD_NOTES_MAX,
  type ThreadNote,
  type ThreadNoteContent,
  type ThreadNotes,
} from "@t3tools/contracts/threadNote";
import type * as DateTime from "effect/DateTime";
import * as Result from "effect/Result";

const NONE: ThreadNotes = { added: 0, items: [] };

const labelKey = (label: string) => label.trim().toLowerCase();

const missing = (id: string) =>
  `There is no note ${id} on this thread. The user may have removed it, so only add it again if they ask.`;

/** A web address in one spelling, so the same link is recognized when it comes back. */
function webUrl(value: string): Result.Result<string, string> {
  const url = URL.parse(value);
  if (url === null || (url.protocol !== "http:" && url.protocol !== "https:")) {
    return Result.fail("`url` must be a full http or https address.");
  }
  if (url.username !== "" || url.password !== "") {
    return Result.fail("Leave the username and password out of `url`.");
  }
  return Result.succeed(url.href);
}

/** Adds a note, or replaces the one with this id or link. */
export function decideThreadNoteSet(input: {
  readonly current: ThreadNotes | null | undefined;
  readonly noteId: string | null;
  readonly content: ThreadNoteContent;
  readonly now: DateTime.Utc;
}): Result.Result<ThreadNotes, string> {
  const current = input.current ?? NONE;
  const { noteId, now } = input;
  const { label, text } = input.content;
  if (input.content.url === null && text === null) {
    return Result.fail("A note needs `url`, `text` or both.");
  }
  const parsed = input.content.url === null ? Result.succeed(null) : webUrl(input.content.url);
  if (Result.isFailure(parsed)) return Result.fail(parsed.failure);
  const url = parsed.success;

  const existing = current.items.find((note) =>
    noteId === null ? url !== null && note.url === url : note.id === noteId,
  );
  if (noteId !== null && existing === undefined) return Result.fail(missing(noteId));
  const same = current.items.find(
    (note) => note !== existing && labelKey(note.label) === labelKey(label),
  );
  if (same !== undefined) {
    return Result.fail(
      `"${same.label}" is already ${same.id}. Pass id ${same.id} to replace it, or use another label.`,
    );
  }
  if (existing !== undefined) {
    const next: ThreadNote = { id: existing.id, label, url, text, updatedAt: now };
    return Result.succeed({
      ...current,
      items: current.items.map((note) => (note === existing ? next : note)),
    });
  }
  if (current.items.length >= THREAD_NOTES_MAX) {
    return Result.fail(
      `This thread already has ${THREAD_NOTES_MAX} notes. Ask the user which one to remove.`,
    );
  }
  const added = current.added + 1;
  return Result.succeed({
    added,
    items: [...current.items, { id: `n${added}`, label, url, text, updatedAt: now }],
  });
}

export function decideThreadNoteRemove(
  current: ThreadNotes | null | undefined,
  noteId: string,
): Result.Result<ThreadNotes, string> {
  const notes = current ?? NONE;
  return notes.items.some((note) => note.id === noteId)
    ? Result.succeed({ ...notes, items: notes.items.filter((note) => note.id !== noteId) })
    : Result.fail(missing(noteId));
}

/** Names a moved thread's notes to its agent. Their links often point at the machine it left. */
export function movedThreadNotesNotice(notes: ThreadNotes | null | undefined): string {
  if (notes == null || notes.items.length === 0) return "";
  const list = notes.items
    .map((note) => `- ${[note.label, note.url, note.text].filter((part) => part).join(" | ")}`)
    .join("\n");
  return `\n\nThese links and notes beside the thread did not move with it. Add the ones that are still right here again with \`t3_thread_note\`:\n${list}`;
}
