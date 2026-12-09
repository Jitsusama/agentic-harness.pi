/**
 * How a pi answers its folder's trust in a tree the work tool cut.
 *
 * Such a tree is trusted without asking, as Joel ruled on 8 November:
 * an agent made it for its own work, and pi's folder-trust prompt
 * stopped three spawned sessions' notes at 20:20 the day before. Only
 * for this process, so no decision is saved for a folder that goes.
 *
 * But a fenced command can write the tree, and a carry can bring one
 * from another machine, and a yes makes pi run what the tree's .pi
 * holds outside the fence: its extensions, MCP servers and packages,
 * and the programs its settings name. A host pins that code by its
 * contents and asks the person about what is new
 * (host/engine/project-code.ts); a plain pi has no pins. So a plain pi
 * started in a tree whose .pi holds code answers no instead, for that
 * process alone, and says once what was left out and how to load it.
 * pi trusts a folder whole or not at all, so the folder's own skills,
 * prompts and settings stay out with the code. It answers whatever pi's
 * trust store holds for the folder, since pi saves a yes of its own for
 * a folder it reloads in, and nobody was asked about a tree an agent
 * cut. Starting pi there with `--approve` is the person's own word, and
 * pi never asks this then.
 *
 * A carry puts a tree among the broker's, and the record its arrival
 * writes says a carry made it, which never reads as an agent's cut:
 * what it holds came from another machine, and it may be the person's
 * own checkout, which pi's own store answers for as before. Records
 * that can't be read name no tree. So the no doesn't rest
 * on the record alone: a folder among the broker's trees whose .pi
 * holds code is answered no whether or not a record names it. The yes
 * does rest on it: where nothing says an agent cut the folder and it
 * holds no code, pi decides as it always has.
 *
 * What it gives him: code written into an agent's tree, by a carry or
 * by a fenced session, isn't run in pi outside the fence at the next
 * plain start there. It refuses no session and asks him nothing.
 *
 * A carry can also put a tree in a checkout under home, which is not
 * among the broker's and which pi may hold a yes for. There the .pi
 * may be the repository's own, the person's skills, prompts and
 * settings, and leaving it out at every carry home would cost them
 * for nothing. So the arrival marks only the files of .pi code the
 * carry brought that the checkout's own trunk doesn't hold
 * (lib/internal/fence/brought-code.ts), and the answer is no only for
 * a folder whose .pi still holds one, naming them. A plain pi the
 * person starts a session in there with `--approve` lifts the mark,
 * their word on that code; the next arrival that brings code marks it again.
 *
 * Not closed here. A folder answered yes, or one that held nothing pi
 * asks trust for, is trusted for that process, so code written there
 * afterwards loads at that pi's next reload, which its own model can
 * ask for; and code written between this answer and pi's reading of
 * the folder loads at the start. Code written into a checkout under
 * home by anything but a carry is pi's own to judge.
 */

import { realpathSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { hosted, sessionCell } from "../../lib/core/session/index.ts";
import { messageOf } from "../../lib/internal/carry/message.ts";
import {
	type Brought,
	broughtHeld,
	liftBrought,
	namedBrought,
} from "../../lib/internal/fence/brought-code.ts";
import { codeHeld } from "../../lib/internal/fence/folder-code.ts";
import { cutTreeDir, isAgentCut } from "../../lib/internal/work-records.ts";

/** What answering reads, so tests can say it. */
export interface TreeTrustFacts {
	/** Whether the folder is, or lies in, a tree the work tool cut. */
	readonly cut: (cwd: string) => boolean;
	/** Whether the folder lies among the broker's trees, recorded or not. */
	readonly inTrees: (cwd: string) => boolean;
	/** Whether this pi is a host, which pins a folder's code itself. */
	readonly hosted: () => boolean;
	/**
	 * What a carry brought of the code the folder's .pi holds, which
	 * `held` names; nothing where no arrival marked any that is left.
	 */
	readonly brought: (
		cwd: string,
		held: readonly string[],
	) => Brought | undefined;
	/** Whether the person started this pi with `--approve`. */
	readonly approved: () => boolean;
	/** When this pi began, in the clock's milliseconds. */
	readonly began: () => number;
	/**
	 * Lifts what a carry brought to `cwd`'s own .pi, where its tree was
	 * marked before `began`.
	 */
	readonly lift: (cwd: string, began: number) => void;
}

/** The flags that start pi trusting its folder, as pi reads them. */
const APPROVING = new Set(["--approve", "-a"]);

/** The flags that start pi leaving its folder's own files out. */
const REFUSING = new Set(["--no-approve", "-na"]);

/**
 * Whether the words `argv` started pi trusting its folder: the last of
 * its approving and refusing flags decides, as pi reads them.
 */
export function approving(argv: readonly string[]): boolean {
	let approved = false;
	for (const word of argv) {
		if (APPROVING.has(word)) approved = true;
		else if (REFUSING.has(word)) approved = false;
	}
	return approved;
}

/**
 * When this pi began, in the clock's milliseconds: the process's own
 * start, which no time asleep since moves.
 */
export function piBegan(): number {
	return performance.timeOrigin;
}

const HERE: TreeTrustFacts = {
	cut: (cwd) => isAgentCut(cwd),
	inTrees: (cwd) => inBrokerTrees(cwd),
	hosted: () => hosted() !== undefined,
	brought: (cwd, held) => broughtHeld(cwd, held),
	approved: () => approving(process.argv),
	began: piBegan,
	lift: (cwd, began) => {
		liftBrought(cwd, undefined, began);
	},
};

/** `folder` as the disk names it, or as written where the disk can't say. */
function asNamed(folder: string): string {
	try {
		return realpathSync(folder);
	} catch {
		// Gone or unreadable: its written form is all there is to compare.
		return resolve(folder);
	}
}

/**
 * Whether `folder` is a tree in `trees`, the folder the broker cuts its
 * trees in and a carry puts them in, or lies inside one.
 */
export function inBrokerTrees(
	folder: string,
	trees: string = cutTreeDir(),
): boolean {
	const within = relative(asNamed(trees), asNamed(folder));
	if (within === "" || isAbsolute(within)) return false;
	return within !== ".." && !within.startsWith(`..${sep}`);
}

/** Whether a record names `cwd` as cut; records that can't be read name none. */
function recorded(facts: TreeTrustFacts, cwd: string): boolean {
	try {
		return facts.cut(cwd);
	} catch {
		// The folder is then judged by where it lies and what it holds.
		return false;
	}
}

/** Why a mark an arrival left after this pi began stays. */
const CAME_SINCE = "a carry arrived here after this pi began";

/**
 * Lifts what a carry brought to `cwd`'s own .pi on the person's word,
 * and answers why it stays marked all the same, or nothing where it
 * doesn't: the lift failed, or an arrival marked it since this pi
 * began.
 */
function unlifted(facts: TreeTrustFacts, cwd: string): string | undefined {
	try {
		facts.lift(cwd, facts.began());
		const held = codeHeld(cwd);
		if (held.length === 0) return undefined;
		return facts.brought(cwd, held) === undefined ? undefined : CAME_SINCE;
	} catch (error) {
		// The mark couldn't be changed or read again: that is why it stays.
		return messageOf(error);
	}
}

/** The folder whose .pi this pi left out, and what it says of it. */
interface LeftOut {
	readonly cwd: string;
	readonly line: string;
}

/** Kept from the answer to the session's start, which has the screen. */
const LEFT_OUT = "agentic-harness.work.tree-left-out.v1";

/** What is said of a tree whose .pi was left out for the code in `held`. */
function leftOutSaying(held: readonly string[]): string {
	return `This tree's .pi holds code pi would run outside the fence (${held.join(", ")}), and a tree an agent cut is one a fenced command or a carry can write, so this pi loaded none of the folder's own extensions, settings, skills or prompts: pi trusts a folder whole or not at all. Start pi here with --approve to load them.`;
}

/** What a no leaves out, and how the person loads it. */
const LOADED_NONE =
	"pi would run that code outside the fence, so this pi loaded none of the folder's own extensions, settings, skills or prompts: pi trusts a folder whole or not at all. Start pi here with --approve to load them.";

/**
 * What is said of a tree a carry came to whose .pi was left out: for
 * the files it `brought`, or for all the code in `held` where the tree
 * is marked whole.
 */
function broughtSaying(brought: Brought, held: readonly string[]): string {
	if ("whole" in brought) {
		return `This tree came here by a carry, which may have brought the code its .pi holds (${held.join(", ")}): ${brought.whole}. ${LOADED_NONE}`;
	}
	return `This tree came here by a carry, which brought .pi code its repository's trunk doesn't hold (${namedBrought(brought.files)}). ${LOADED_NONE}`;
}

/** Says `line` as a warning; a saying that fails changes nothing decided. */
function warn(
	ctx: { readonly ui: Pick<ExtensionContext["ui"], "notify"> },
	line: string,
): void {
	try {
		ctx.ui.notify(line, "warning");
	} catch {
		// What was decided stands whether or not it could be said.
	}
}

/** Answers pi's trust question for trees the work tool cut, and says what a no left out. */
export function registerTreeTrust(
	pi: ExtensionAPI,
	facts: TreeTrustFacts = HERE,
): void {
	pi.on("project_trust", async (event, ctx) => {
		const cut = recorded(facts, event.cwd);
		const held = facts.hosted() ? [] : codeHeld(event.cwd);
		if (held.length === 0) {
			return cut
				? { trusted: "yes" as const, remember: false }
				: { trusted: "undecided" as const };
		}
		const agents = cut || facts.inTrees(event.cwd);
		let brought: Brought | undefined;
		try {
			brought = agents ? undefined : facts.brought(event.cwd, held);
		} catch (error) {
			// As where the marks can't be listed: a pi that can't read its
			// own state leaves no folder's .pi out for it, and says so.
			warn(
				ctx,
				`What a carry may have brought to this folder's .pi couldn't be read (${messageOf(error)}), so pi loads it as its own trust store says.`,
			);
			return { trusted: "undecided" as const };
		}
		if (!agents && brought === undefined) {
			return { trusted: "undecided" as const };
		}
		const line =
			brought === undefined
				? leftOutSaying(held)
				: broughtSaying(brought, held);
		sessionCell<LeftOut>(LEFT_OUT).set({ cwd: event.cwd, line });
		// Reaches stderr where pi runs with no screen; at a screen pi shows
		// nothing said this early, so the session's start says it there.
		warn(ctx, line);
		return { trusted: "no" as const, remember: false };
	});

	pi.on("session_start", (event, ctx) => {
		// With --approve pi asks no trust, so the person's word is taken
		// here, where a session starts in the folder, never for its help.
		// Only at the start the flag was typed for: a reload, or a session
		// opened later in this pi, is no word on what a carry brought since.
		if (event.reason === "startup" && facts.approved() && !facts.hosted()) {
			const kept = unlifted(facts, ctx.cwd);
			// pi loaded the folder on the person's word either way; a mark
			// left standing costs them the same word at the next start, so
			// they are told it stands and why.
			if (kept !== undefined) {
				warn(
					ctx,
					`pi loaded this folder's .pi on --approve, but what a carry brought to it stays marked (${kept}), so a plain pi started here leaves it out until it is started with --approve again.`,
				);
			}
		}
		// A hosted conversation's cell is its own, and nothing is put there.
		const cell = sessionCell<LeftOut>(LEFT_OUT, ctx);
		const left = cell.get();
		if (left === undefined || !ctx.hasUI) return;
		// As the disk names both, since pi may spell the folder two ways.
		if (asNamed(left.cwd) !== asNamed(ctx.cwd)) return;
		cell.clear();
		ctx.ui.notify(left.line, "warning");
	});
}
