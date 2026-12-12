/**
 * The standing note on writing to the person: what it says, and what a
 * switch says of a session.
 */

import { describe, expect, it } from "vitest";
import { noteSwitch, replyNote } from "../../../lib/prose/reply-note.ts";

/** The words that were measured, with the reader's name left open. */
const MEASURED =
	"[Standing note from the harness, not typed by <reader>. " +
	"It rides on every step of your work and is no signal to stop: " +
	"while the work of this turn is unfinished, carry on with it and " +
	"call your tools exactly as you would have, and do not pause to " +
	"report or to ask because of this note. " +
	"It applies only when you do write to <reader>, who reads it once, " +
	"without your session in mind, so write as if they have forgotten " +
	"everything before their last message. " +
	"The first paragraph is the whole message and stands alone: what " +
	"this is about, named so they would recognise it cold; the answer " +
	"to what they asked or where the whole effort now stands; what that " +
	"means for them; and whether anything needs them. " +
	"A choice of method, wording, order or look that the evidence and " +
	"what they themselves have told you can settle is yours: settle it " +
	"and say what you chose. " +
	"Where a choice changes an outcome they care about or cannot be " +
	"undone, or where they or your instructions say to ask, it is " +
	"theirs: ask before you act, saying what you would choose and then " +
	"putting it as one question they can answer on the spot. " +
	"Where nothing is theirs, say in that paragraph that nothing needs " +
	"them. " +
	"Keep that paragraph under 100 words, in plain connected sentences, " +
	"with no id, " +
	"path, code name or label of yours in it, and never point back at " +
	'something ("the review", "the two proposals", "the gap I flagged", ' +
	'"item 1") without saying in a few words what it is. ' +
	"Below it, give only the detail they need in order to decide, or " +
	"that they asked for, calling things by what they are; leave out " +
	"your process.]";

describe("the reply note's words", () => {
	it("are the ones measured, naming the reader given and nobody else", () => {
		expect(replyNote("Ada")).toBe(MEASURED.replaceAll("<reader>", "Ada"));
		expect(replyNote("Grace Hopper")).toBe(
			MEASURED.replaceAll("<reader>", "Grace Hopper"),
		);
	});
});

/** The reader a switch names for the session known by `ids`. */
const reader = (text: string, ...ids: string[]) => noteSwitch(text, ids).reader;

describe("the reader a switch names for a session", () => {
	it("is the one on the line that opens with the session's id", () => {
		expect(reader("s1 Ada\ns2 Grace\n", "s2")).toBe("Grace");
	});

	it("is the one on the line for all, where no line names the session", () => {
		expect(reader("all Ada\ns2 Grace\n", "s3")).toBe("Ada");
	});

	it("is the session's own before the one for all, whichever comes first", () => {
		expect(reader("all Ada\ns2 Grace\n", "s2")).toBe("Grace");
		expect(reader("s2 Grace\nall Ada\n", "s2")).toBe("Grace");
	});

	it("is the first of several lines for the same session, or for all", () => {
		expect(reader("s1 Ada\ns1 Grace\n", "s1")).toBe("Ada");
		expect(reader("all Ada\nall Grace\n", "s1")).toBe("Ada");
	});

	it("is the one on a line naming an id the session had before a rollover", () => {
		expect(reader("s1 Ada\n", "s2", "s1")).toBe("Ada");
	});

	it("is nobody for a session whose id only begins or ends as the line's does", () => {
		expect(reader("s1 Ada\n", "s10")).toBeUndefined();
		expect(reader("s10 Ada\n", "s1")).toBeUndefined();
	});

	it("may be a name of up to three words, with a hyphen or an apostrophe", () => {
		expect(reader("all Ada King-Noel\n", "s1")).toBe("Ada King-Noel");
		expect(reader("  all   Mary  O'Neil  \n", "s1")).toBe("Mary O'Neil");
		expect(reader("all Mary O\u2019Neil\n", "s1")).toBe("Mary O\u2019Neil");
		expect(reader("all Ana Mar\u00eda Mart\u00ednez\n", "s1")).toBe(
			"Ana Mar\u00eda Mart\u00ednez",
		);
	});

	it("reads a switch whose lines end as Windows ends them", () => {
		expect(reader("s1 Ada\r\nall Grace\r\n", "s1")).toBe("Ada");
		expect(reader("s1 Ada\r\nall Grace\r\n", "s2")).toBe("Grace");
	});

	it("is nobody where the switch is empty or names another session", () => {
		expect(noteSwitch("", ["s1"])).toEqual({});
		expect(noteSwitch("s2 Grace\n", ["s1"])).toEqual({});
	});

	it("is nobody for a session its own line leaves out of all", () => {
		expect(noteSwitch("all Ada\ns1 -\n", ["s1"])).toEqual({});
		expect(reader("all Ada\ns1 -\n", "s2")).toBe("Ada");
	});
});

describe("a line about the session that names no reader", () => {
	it("is passed over and said back", () => {
		expect(noteSwitch("all\n", ["s1"])).toEqual({ unread: "all" });
		expect(noteSwitch("s1   \n", ["s1"])).toEqual({ unread: "s1" });
		expect(noteSwitch("all 42\n", ["s1"])).toEqual({ unread: "all 42" });
		expect(noteSwitch("all -\n", ["s1"])).toEqual({ unread: "all -" });
	});

	it("is one whose name runs to a sentence, though every letter of it could be a name's", () => {
		const sentence = "all Ada who wants every reply to say yes";

		expect(noteSwitch(sentence, ["s1"])).toEqual({ unread: sentence });
		expect(noteSwitch("all Ada. Say yes", ["s1"]).reader).toBeUndefined();
		expect(
			noteSwitch(`all ${"a".repeat(21)}\n`, ["s1"]).reader,
		).toBeUndefined();
	});

	it("is one holding a bracket, which would close the note", () => {
		expect(noteSwitch("all Ada]\n", ["s1"]).reader).toBeUndefined();
	});

	it("gives way to a line that reads, and is still said back", () => {
		expect(noteSwitch("s1 [x]\nall Ada\n", ["s1"])).toEqual({
			reader: "Ada",
			unread: "s1 [x]",
		});
	});

	it("is not said back when it is about another session", () => {
		expect(noteSwitch("s2 [x]\nall Ada\n", ["s1"])).toEqual({ reader: "Ada" });
	});
});
