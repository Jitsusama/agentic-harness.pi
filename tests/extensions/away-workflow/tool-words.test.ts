/**
 * What the away tool teaches of the line that says a reply needs the
 * person.
 *
 * Joel, 8 December: sessions that had saved a Slack draft ended their
 * replies "Needs you: send the draft from your Slack drafts" and laid
 * a row on his list for it. "i didn't ask, you need to"; "stop
 * blocking on me". A draft saved for him is his to send when he
 * likes, and nothing waits on it: the session says once where it is
 * and goes on.
 */

import { describe, expect, it } from "vitest";
import { needsNothing } from "../../../extensions/away-workflow/asking.ts";
import { AWAY_TOOL } from "../../../extensions/away-workflow/tool-words.ts";

describe("what the away tool teaches of a message saved as a draft", () => {
	const taught = AWAY_TOOL.promptGuidelines.filter((line) =>
		line.includes("saved as a draft"),
	);

	it("says in one line of its own that it is the person's to send when they like", () => {
		expect(taught).toHaveLength(1);
		expect(taught[0]).toMatch(
			/^A message saved as a draft for the user to send \(a Slack draft, a mail draft or any other tool's; not a review's draft, which waits on their word to post\) is theirs to send when they like, away or not: /,
		);
	});

	// The same day, of a mail draft: nothing named it, so a session
	// could still end on "send the email draft". The ruling covers any
	// message written for him to send, said once as the run ends, with
	// that nothing was sent, and never asked after.
	//
	// A second council: "say it in the reply that ends the run, and
	// carry on" asked for two things in an order that can't hold.
	it("carries on first, and says once, as the run ends, where it is and that nothing was sent", () => {
		expect(taught[0]).toContain(
			": carry on by a road of your own, and say once, in the reply that ends the run, where it is and that nothing was sent.",
		);
	});

	// The same council: with everything left needing the draft's answer,
	// an away run had no ending it was let use. `Blocked:` is forbidden
	// here, a `Waiting:` on a reply nothing wakes is sent back to end
	// `Blocked:`, and `Done:` was taught as the goal met. `Done:` is the
	// one the run rests on, so the words name it.
	it("never asks after it, and leaves undone what needs its answer, saying so on the ending an away run rests on", () => {
		expect(taught[0]).toContain(
			"Never ask later whether it was sent; work that needs its answer stays undone, and the reply says so: while away, on a `Done:` line that names what is left.",
		);
	});

	// A council, 8 December: taught beside `Needs you:` alone, an away run
	// could still end `Blocked:` on it, or on a question about it, and
	// each of those lists the session as needing him.
	it("names every ending that would list the session as needing them", () => {
		expect(taught[0]).toMatch(
			/never a `Needs you:` line, a `Blocked:` line or a closing question\.$/,
		);
	});

	// The same council: "a draft" is also a draft pull request and a
	// review's draft, and a review's draft does wait on his word. With
	// "any other tool's" beside it, the words leave that one out by name.
	it("speaks of a message, not of every draft, and leaves a review's draft out by name", () => {
		const others = AWAY_TOOL.promptGuidelines.filter(
			(line) => /\bdraft\b/.test(line) && !line.includes("message saved"),
		);

		expect(others).toEqual([]);
		expect(taught[0]).toContain(
			"not a review's draft, which waits on their word to post",
		);
	});
});

describe("what the away tool teaches of an ask that no longer needs them", () => {
	const line = AWAY_TOOL.promptGuidelines.find((one) =>
		one.includes("`Needs you: nothing`"),
	);

	const taught = AWAY_TOOL.promptGuidelines.filter((one) =>
		one.includes("Needs you: nothing"),
	);

	it("says in one line of its own what takes a standing ask back", () => {
		expect(taught).toHaveLength(1);
		expect(line).toMatch(/^With the user not away, an ask so listed,/);
		expect(line).toContain("stands until they answer it");
		expect(line).toContain(
			"Only once that ask no longer needs them, as when a peer answered it, end a reply with the last line `Needs you: nothing`",
		);
	});

	// Read as "end any reply that needs nothing on the mark", the line
	// would teach the habit that wipes an ask nobody has read.
	it("says when not to write it, and what a reply meanwhile ends on", () => {
		expect(line).toContain("a reply to a peer while it stands ends unmarked");
		expect(line).toContain("A reply with no ask standing needs no such line");
		expect(line).toContain(
			"never write it while an ask of yours still waits on them",
		);
	});

	it("says it ends no Blocked:", () => {
		expect(line).toContain(
			"It ends no `Blocked:`, which stands until they write or a run ends `Done:` or `Waiting:`",
		);
	});

	// The line it teaches, and the one with its reason, are ones the
	// code reads as taking an ask back.
	it("teaches a line the reader takes as its word", () => {
		const literal = /`(Needs you: nothing)`/.exec(line ?? "")?.[1] ?? "";

		expect(needsNothing(`Read it.\n\n${literal}`), "the taught line").toBe(
			true,
		);
		expect(
			needsNothing(`Read it.\n\n${literal}, a peer answered it.`),
			"with its reason after a comma",
		).toBe(true);
	});
});

describe("what the away tool teaches of a push of a branch", () => {
	const taught = AWAY_TOOL.promptGuidelines.filter((line) =>
		line.includes("push of a branch"),
	);

	// The person, 8 December, of a commit a session had kept back for
	// their word while they were away, with a wait laid on them over
	// it: "you don't ever need my permission to push a branch." No gate
	// held it; the session judged the push theirs to allow.
	it("says in one line of its own that it needs nobody's word, away or not", () => {
		expect(taught).toHaveLength(1);
		expect(taught[0]).toMatch(
			/^A push of a branch to the remote its checkout fetches from needs nobody's word, away or not: push it, and say what went where\./,
		);
	});

	// Each of these lists the session as needing them, or leaves the
	// branch unpushed until they answer. A council, the same day: the
	// ask tool was left out, and "hold" read as overriding a gate.
	it("names every way of making one wait on them by its own judgement", () => {
		expect(taught[0]).toContain(
			"Never keep one back for the user by your own judgement, and never end on a `Needs you:` line, a `Blocked:` line or a closing question over one, or lay an ask, a wait or a look for one.",
		);
	});

	// The same council: a push a guard, a check or the remote refuses
	// had no word in the line, which read as leave to force it.
	it("leaves a refused push to its refusal", () => {
		expect(taught[0]).toContain(
			"A push that a tool or the remote refuses is done as its refusal says.",
		);
	});

	// The same council: the limits stood in the skill alone, and what
	// stays the person's was said by whether it was asked for, which
	// read as leave for the asked-for kind. It is said as what does
	// not change.
	it("leaves out a replacing push and a push to trunk, and gives leave for nothing else", () => {
		expect(taught[0]).toMatch(
			/A push that replaces what the remote holds, and a push to trunk, are not this; nor is a merge, a post in the user's name or a go to production, which are as they were\.$/,
		);
	});
});
