import { describe, expect, it } from "vite-plus/test";
import type { OpenQuestion } from "@t3tools/contracts/openQuestion";
import * as DateTime from "effect/DateTime";

import {
  expandedOpenQuestionId,
  openQuestionStatus,
  type OpenQuestionDraft,
  readyOpenQuestionAnswers,
  setOpenQuestionIncluded,
  setOpenQuestionText,
  toggleOpenQuestionOption,
} from "./openQuestions.ts";

const now = DateTime.makeUnsafe("2026-12-30T12:00:00.000Z");
const question = (overrides: Partial<OpenQuestion> = {}): OpenQuestion => ({
  id: "q1",
  revision: 1,
  runId: null,
  topic: "Port",
  question: "Which port?",
  context: "The dev server needs one.",
  options: [{ label: "3000" }, { label: "8080" }],
  multiSelect: false,
  recommended: null,
  askedAt: now,
  updatedAt: now,
  ...overrides,
});

describe("open question drafts", () => {
  it("sends the picked option with the note, and nothing for a cleared one", () => {
    const asked = question();
    const picked = toggleOpenQuestionOption(asked, undefined, "8080");
    const noted = setOpenQuestionText(asked, picked, "  only locally ");
    expect(readyOpenQuestionAnswers([asked], { q1: noted })).toEqual([
      { questionId: "q1", revision: 1, answer: "8080\nonly locally" },
    ]);
    const cleared = toggleOpenQuestionOption(asked, picked, "8080");
    expect(openQuestionStatus(asked, cleared)).toBe("empty");
  });

  it("holds an answer back when the agent edits the question, until the user confirms it", () => {
    const draft = toggleOpenQuestionOption(question(), undefined, "8080");
    const edited = question({ revision: 2, question: "Which public port?" });
    expect(openQuestionStatus(edited, draft)).toBe("changed");
    expect(readyOpenQuestionAnswers([edited], { q1: draft })).toEqual([]);
    const confirmed = setOpenQuestionIncluded(edited, draft, true);
    expect(readyOpenQuestionAnswers([edited], { q1: confirmed })).toEqual([
      { questionId: "q1", revision: 2, answer: "8080" },
    ]);
    // The option it picked is gone, so there is no answer left to confirm.
    const dropped = question({ revision: 2, options: [{ label: "4000" }] });
    expect(openQuestionStatus(dropped, draft)).toBe("empty");
  });

  it("keeps a held back answer without sending it", () => {
    const asked = question({ multiSelect: true });
    let draft: OpenQuestionDraft = toggleOpenQuestionOption(asked, undefined, "3000");
    draft = toggleOpenQuestionOption(asked, draft, "8080");
    const held = setOpenQuestionIncluded(asked, draft, false);
    expect(readyOpenQuestionAnswers([asked], { q1: held })).toEqual([]);
    expect(
      readyOpenQuestionAnswers([asked], { q1: setOpenQuestionIncluded(asked, held, true) }),
    ).toEqual([{ questionId: "q1", revision: 1, answer: "3000, 8080" }]);
  });

  it("keeps an answer left out, or due a second look, while the user types on", () => {
    const asked = question();
    const held = setOpenQuestionIncluded(asked, setOpenQuestionText(asked, undefined, "a"), false);
    expect(openQuestionStatus(asked, setOpenQuestionText(asked, held, "ab"))).toBe("held-back");
    // The agent's edit can land between two keystrokes, before the user has read it.
    const typed = setOpenQuestionText(asked, undefined, "a");
    const edited = question({ revision: 2 });
    const typedOn = setOpenQuestionText(edited, typed, "ab");
    expect(openQuestionStatus(edited, typedOn)).toBe("changed");
    const restarted = setOpenQuestionText(edited, setOpenQuestionText(edited, typedOn, ""), "c");
    expect(openQuestionStatus(edited, restarted)).toBe("ready");
  });

  it("asks again when several picks meet a question that now takes one", () => {
    const several = question({ multiSelect: true });
    const one = toggleOpenQuestionOption(several, undefined, "3000");
    const both = toggleOpenQuestionOption(several, one, "8080");
    const single = question({ revision: 2 });
    expect(openQuestionStatus(single, both)).toBe("empty");
    expect(
      readyOpenQuestionAnswers([single], { q1: toggleOpenQuestionOption(single, both, "8080") }),
    ).toEqual([{ questionId: "q1", revision: 2, answer: "8080" }]);
  });

  it("keeps all of an answer that is too long, and does not send it", () => {
    const asked = question();
    const long = setOpenQuestionText(asked, undefined, "x".repeat(20_001));
    expect(long.customAnswer).toHaveLength(20_001);
    expect(openQuestionStatus(asked, long)).toBe("too-long");
    expect(readyOpenQuestionAnswers([asked], { q1: long })).toEqual([]);
  });

  it("keeps the pinned question open once it has an answer", () => {
    const questions = [question(), question({ id: "q2", topic: "Name" })];
    const opened = expandedOpenQuestionId(questions, {}, undefined);
    expect(opened).toBe("q1");
    const drafts = { q1: setOpenQuestionText(question(), undefined, "8") };
    expect(expandedOpenQuestionId(questions, drafts, opened)).toBe("q1");
    expect(expandedOpenQuestionId(questions.slice(1), drafts, opened)).toBe("q2");
  });
});
