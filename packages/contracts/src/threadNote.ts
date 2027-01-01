import * as Schema from "effect/Schema";

import { NonNegativeInt, TrimmedNonEmptyString } from "./baseSchemas.ts";

export const THREAD_NOTES_MAX = 20;

/** Unique within its thread, and never reused there. */
export const ThreadNoteId = TrimmedNonEmptyString.check(Schema.isMaxLength(32));
export type ThreadNoteId = typeof ThreadNoteId.Type;

export const ThreadNoteContent = Schema.Struct({
  label: TrimmedNonEmptyString.check(Schema.isMaxLength(80)),
  url: Schema.NullOr(TrimmedNonEmptyString.check(Schema.isMaxLength(2_048))),
  text: Schema.NullOr(TrimmedNonEmptyString.check(Schema.isMaxLength(500))),
});
export type ThreadNoteContent = typeof ThreadNoteContent.Type;

/** A link or short fact kept beside a thread, so nobody has to find it in the conversation again. */
export const ThreadNote = Schema.Struct({
  ...ThreadNoteContent.fields,
  id: ThreadNoteId,
  updatedAt: Schema.DateTimeUtc,
});
export type ThreadNote = typeof ThreadNote.Type;

export const ThreadNotes = Schema.Struct({
  /** Notes ever added here, which numbers the next one. */
  added: NonNegativeInt,
  items: Schema.Array(ThreadNote),
});
export type ThreadNotes = typeof ThreadNotes.Type;

/** `ThreadNotes` with dates as text, for stored and exported threads. */
export const ThreadNotesJson = ThreadNotes.mapFields((fields) => ({
  ...fields,
  items: Schema.Array(
    ThreadNote.mapFields((note) => ({ ...note, updatedAt: Schema.DateTimeUtcFromString })),
  ),
}));
