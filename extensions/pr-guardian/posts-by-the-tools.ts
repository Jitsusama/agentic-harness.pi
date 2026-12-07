/**
 * Sending a shell `gh` or `dt` that posts on a change to the review
 * tools, which know whose change it is and whether the person asked.
 *
 * Every session posts under the person's own account, so whatever it
 * says on a colleague's change is read as the person's word. The
 * review tools post only on the person's own change, on a listed
 * author's, on a review the person asked for themselves, or on a draft
 * they were shown and said to post
 * (extensions/review-integration/posting.ts). The shell had the same
 * doors open beside them and knew none of that: on 6 December two
 * reviews went out through `dt api` past the guard, on a ruling made
 * for that night alone. So a shell command that posts on a change is
 * refused here, naming the review tool that makes the same post.
 *
 * What is read as a post: `gh pr` and `dt pr` with `review`,
 * `comment`, `resolve` or `unresolve`; and `gh api` or `dt api` sent
 * with a writing method, or with fields or an input that make it one,
 * to a change's reviews, comments, replies or reactions, or holding a
 * GraphQL mutation that does the same. A `--help`, every read, and
 * every other `gh` and `dt` go through.
 *
 * Detection is broader than the reading, so one inside a subshell, a
 * brace group or control flow reaches the fail-closed check that asks
 * for a simpler form. Not read: a command inside a quoted string
 * handed to another shell (`bash -c '...'`), aliases, `gh issue
 * comment` on a change's number, and a post made with `curl` or
 * another client, which hold a token of their own.
 */

import {
	type SimpleCommand,
	tokenize,
	type Word,
} from "../../lib/command/index.ts";
import { refusalUnder } from "../../lib/guardian/apply.ts";
import type {
	CommandGuardian,
	GuardianBlock,
} from "../../lib/guardian/types.ts";
import { GUARDS } from "../../lib/internal/guardian/guards.ts";
import { unquote } from "../../lib/shell/index.ts";

/** A shell command that posts on a change, and what to use instead. */
export interface ShellPost {
	/** The move, as the refusal says it, e.g. `gh pr review`. */
	readonly move: string;
	/** The review tool that makes the same post. */
	readonly instead: string;
	/** The command as written, which an override is kept for. */
	readonly command: string;
}

/** The clients read here, by the name each is run as. */
const CLIENTS = new Set(["gh", "dt"]);

/** Programs that run the command after them, and how many words of their own each takes. */
const WRAPPERS: Readonly<Record<string, number>> = {
	command: 0,
	builtin: 0,
	exec: 0,
	env: 0,
	nohup: 0,
	nice: 0,
	time: 0,
	stdbuf: 0,
	xargs: 0,
	timeout: 1,
};

/** The flags either client takes before a subcommand that take a value. */
const VALUED_BEFORE = new Set([
	"-R",
	"--repo",
	"--host",
	"--hostname",
	"--remote",
	"--send-token-to",
]);

/** What each posting `pr` subcommand is done with instead. */
const PR_POSTS: Readonly<Record<string, string>> = {
	review:
		"review_draft (verdict and finding, then publish), which posts the review whole",
	comment: "review_say comment, or review_say reply into a thread",
	resolve: "review_say resolve",
	unresolve: "review_say unresolve",
};

/** The flags of `api` that take a value, by either client's names. */
const API_VALUED = new Set([
	"-X",
	"--method",
	"-f",
	"--raw-field",
	"-F",
	"--field",
	"--input",
	"-H",
	"--header",
	"-q",
	"--jq",
	"-t",
	"--template",
	"--cache",
	"--preview",
	"-p",
	...VALUED_BEFORE,
]);

/** The flags of `api` whose presence makes a request with no method a POST. */
const API_SENDS = new Set(["-f", "--raw-field", "-F", "--field", "--input"]);

/** An endpoint that posts on a change's conversation when written to. */
const POSTS_ON_A_CHANGE =
	/(?:^|\/)pulls\/\d+\/(?:reviews|comments)(?:\/|$)|(?:^|\/)pulls\/comments\/\d+\/(?:replies|reactions)(?:\/|$)|(?:^|\/)issues\/\d+\/(?:comments|reactions)(?:\/|$)|(?:^|\/)issues\/comments\/\d+\/reactions(?:\/|$)/;

/** A GraphQL mutation that posts on a change's conversation. */
const MUTATES_A_CHANGE =
	/\b(?:addPullRequestReview\w*|submitPullRequestReview|updatePullRequestReview\w*|addComment|addReaction|resolveReviewThread|unresolveReviewThread)\b/;

/**
 * Where a client's own arguments start in `words`, past any wrapper
 * running it (`timeout 60 gh`, `env FOO=1 dt`, `/usr/bin/gh`), with
 * the name it was run as; or nothing when the command is neither.
 */
function clientStart(
	words: readonly string[],
): { client: string; at: number } | undefined {
	let i = 0;
	while (i < words.length) {
		const word = words[i] ?? "";
		const name = word.slice(word.lastIndexOf("/") + 1);
		if (CLIENTS.has(name)) return { client: name, at: i + 1 };
		const own = WRAPPERS[name];
		if (own === undefined) return undefined;
		i++;
		while (words[i]?.startsWith("-") || words[i]?.includes("=")) i++;
		i += own;
	}
	return undefined;
}

/**
 * A command's words as the shell hands them over: unquoted, and cut at
 * an unquoted `#`, where a comment starts, since the tokenizer reads a
 * comment's words as arguments.
 */
function wordsOf(command: SimpleCommand): string[] {
	const end = command.argv.findIndex(
		(word: Word) => word.quoting === "none" && word.text.startsWith("#"),
	);
	return (end < 0 ? command.argv : command.argv.slice(0, end)).map((word) =>
		unquote(word.text),
	);
}

/** `words` from `at`, past the flags a client takes before a subcommand. */
function pastFlags(words: readonly string[], at: number): number {
	let i = at;
	while (words[i]?.startsWith("-")) {
		i += VALUED_BEFORE.has(words[i] ?? "") ? 2 : 1;
	}
	return i;
}

/** Whether `words` ask only for a command's help. */
function asksHelp(words: readonly string[]): boolean {
	return words.includes("--help") || words.includes("-h");
}

/** What an `api` call's words say of its method, its sending and its endpoint. */
function apiCall(words: readonly string[]): {
	method: string | undefined;
	sends: boolean;
	endpoint: string | undefined;
} {
	let method: string | undefined;
	let sends = false;
	let endpoint: string | undefined;
	for (let i = 0; i < words.length; i++) {
		const word = words[i] ?? "";
		if (!word.startsWith("-")) {
			endpoint ??= word;
			continue;
		}
		const cut = word.startsWith("--") ? word.indexOf("=") : -1;
		const flag = cut < 0 ? word : word.slice(0, cut);
		// `-XPOST` says the method in the same word.
		const glued = /^-X(.+)$/.exec(word)?.[1];
		if (glued !== undefined) {
			method = glued;
			continue;
		}
		if (API_SENDS.has(flag) || /^-[fF]./.test(word)) sends = true;
		const value = cut < 0 ? words[i + 1] : word.slice(cut + 1);
		if (flag === "-X" || flag === "--method") method = value;
		if (cut < 0 && API_VALUED.has(flag)) i++;
	}
	return { method: method?.toUpperCase(), sends, endpoint };
}

/** What a `gh` or `dt` command posts on a change, or null when it posts nothing. */
function posts(words: readonly string[], command: string): ShellPost | null {
	const start = clientStart(words);
	if (start === undefined) return null;
	const { client } = start;
	const at = pastFlags(words, start.at);
	const rest = words.slice(at + 1);
	if (words[at] === "pr") {
		const sub = rest[pastFlags(rest, 0)] ?? "";
		const instead = PR_POSTS[sub];
		if (instead === undefined || asksHelp(rest)) return null;
		return { move: `${client} pr ${sub}`, instead, command };
	}
	if (words[at] !== "api" || asksHelp(rest)) return null;
	const { method, sends, endpoint } = apiCall(rest);
	const writes = method === undefined ? sends : method !== "GET";
	if (!writes || endpoint === undefined) return null;
	const instead =
		"review_draft for a review, or review_say for a comment, a reply, a resolution or a reaction";
	if (POSTS_ON_A_CHANGE.test(endpoint)) {
		return { move: `${client} api to ${endpoint}`, instead, command };
	}
	if (
		endpoint === "graphql" &&
		rest.some((word) => MUTATES_A_CHANGE.test(word))
	) {
		return { move: `${client} api graphql with a mutation`, instead, command };
	}
	return null;
}

/** The first command in a line that posts on a change. */
export function shellPost(command: string): ShellPost | null {
	const line = tokenize(command);
	for (const one of line.commands) {
		const written = line.source.slice(one.span.start, one.span.end);
		const post = posts(wordsOf(one), written);
		if (post) return post;
	}
	return null;
}

/**
 * Whether a command line, with its quoted data stripped as the gate
 * hands it over, might hold a post on a change. Broader than the
 * reading on purpose: one inside a subshell or control flow, or with
 * its words quoted, has to reach the fail-closed check rather than
 * slip past it.
 */
export function mightPost(stripped: string): boolean {
	return (
		/(?:^|[^\w.-])(?:gh|dt)(?:$|[^\w.-])/.test(stripped) &&
		/\b(?:pr|api)\b|''|""/.test(stripped) &&
		/\b(?:review|comment|resolve|unresolve|api)\b|''|""/.test(stripped)
	);
}

/** The refusal, naming the review tool to use instead. */
function refusal(post: ShellPost): GuardianBlock {
	return {
		block: true,
		reason:
			`${post.move} posts on a change in the person's name, and the shell ` +
			"can't tell whose change it is or whether they asked. Use " +
			`${post.instead}: the review tools post on the person's own change, ` +
			"on a listed author's, and on a review the person asked for " +
			"themselves, and say what stands in the way where they don't.",
	};
}

/** Guardian refusing a shell post on a change, in favour of the review tools. */
export const postsByTheToolsGuardian: CommandGuardian<ShellPost> = {
	detect: mightPost,
	parse: shellPost,
	review: async (post) =>
		refusalUnder(
			GUARDS.postsByTheTools.name,
			refusal(post),
			"a shell post on a change",
			post.command,
		),
};
