/**
 * Which kinds of refusal kept trees pi's git wouldn't run in, as a
 * sweep's log line says them.
 */

import { expect, it } from "vitest";
import {
	GIT_REFUSALS_NAMED,
	gitRefusedSaid,
} from "../../../../lib/core/work/sweep-refused.ts";

const UNGUARDED = (tree: string, common: string) =>
	`${tree} is a worktree of ${common}, which the sandbox doesn't keep read-only, so a sandboxed command could have set what git runs there, and pi runs git outside the sandbox. Cut it somewhere pi keeps.`;

it("says nothing where no git was refused", () => {
	expect(gitRefusedSaid(undefined)).toEqual({});
	expect(gitRefusedSaid([])).toEqual({});
});

it("counts refusals that differ only by their folders as one kind, and names its first tree", () => {
	const said = gitRefusedSaid([
		{ path: "/t/one", said: UNGUARDED("/t/one", "/src/alpha/.git") },
		{ path: "/t/two", said: UNGUARDED("/t/two", "/src/beta/.git") },
		{
			path: "/t/linked",
			said: "/t/linked's .git is a link, which pi won't follow outside the sandbox: git would run whatever settings it leads to.",
		},
	]);

	expect(said).toEqual({
		gitRefused: {
			"a folder is a worktree of a folder, which the sandbox doesn't keep read-only, so a sandboxed command could have set what git runs there, and pi runs git outside the sandbox.":
				{ count: 2, first: "/t/one" },
			"a folder's .git is a link, which pi won't follow outside the sandbox: git would run whatever settings it leads to.":
				{ count: 1, first: "/t/linked" },
		},
	});
});

it("reads a refusal's kind past the door it opens with", () => {
	const door =
		"Cut it from ~/src/alpha, if it's the same repository: `work tree` with checkout /home/someone/src/alpha. ";
	const said = gitRefusedSaid([
		{
			path: "/t/one",
			said: door + UNGUARDED("/t/one", "/elsewhere/alpha/.git"),
		},
		{ path: "/t/two", said: UNGUARDED("/t/two", "/src/beta/.git") },
	]);

	expect(Object.values(said.gitRefused ?? {}), "one kind for both").toEqual([
		{ count: 2, first: "/t/one" },
	]);
});

it("keeps a folder named at a sentence's end apart from the stop after it", () => {
	const said = gitRefusedSaid([
		{ path: "/t/one", said: "Git won't run in /t/one. Release it." },
	]);

	expect(Object.keys(said.gitRefused ?? {})).toEqual([
		"Git won't run in a folder.",
	]);
});

it("says a refusal that came with no words as one kind of its own", () => {
	const said = gitRefusedSaid([
		{ path: "/t/mute", said: "" },
		{ path: "/t/blank", said: " \n" },
	]);

	expect(said).toEqual({
		gitRefused: { "it said nothing": { count: 2, first: "/t/mute" } },
	});
});

it("names the commonest kinds first, and no more than a line holds", () => {
	const refused = Array.from({ length: GIT_REFUSALS_NAMED + 2 }, (_, kind) =>
		Array.from({ length: kind + 1 }, (_, at) => ({
			path: `/t/${kind}-${at}`,
			said: `/t/${kind}-${at} is refused for reason ${kind}.`,
		})),
	).flat();

	const kinds = Object.entries(gitRefusedSaid(refused).gitRefused ?? {});

	expect(kinds, "the kinds named").toHaveLength(GIT_REFUSALS_NAMED);
	expect(kinds[0], "the commonest first").toEqual([
		`a folder is refused for reason ${GIT_REFUSALS_NAMED + 1}.`,
		{ count: GIT_REFUSALS_NAMED + 2, first: `/t/${GIT_REFUSALS_NAMED + 1}-0` },
	]);
});
