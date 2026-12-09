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
 * Not closed here. A folder answered yes, or one that held nothing pi
 * asks trust for, is trusted for that process, so code written there
 * afterwards loads at that pi's next reload, which its own model can
 * ask for; and code written between this answer and pi's reading of
 * the folder loads at the start. A tree a carry puts in a checkout
 * under home, not among the broker's, is pi's own to judge.
 */

import { realpathSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { hosted, sessionCell } from "../../lib/core/session/index.ts";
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
}

const HERE: TreeTrustFacts = {
	cut: (cwd) => isAgentCut(cwd),
	inTrees: (cwd) => inBrokerTrees(cwd),
	hosted: () => hosted() !== undefined,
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
		if (!cut && !facts.inTrees(event.cwd)) {
			return { trusted: "undecided" as const };
		}
		const line = leftOutSaying(held);
		sessionCell<LeftOut>(LEFT_OUT).set({ cwd: event.cwd, line });
		try {
			// Reaches stderr where pi runs with no screen; at a screen pi shows
			// nothing said this early, so the session's start says it there.
			ctx.ui.notify(line, "warning");
		} catch {
			// The no is decided: a saying that fails this early can't hand
			// the folder back to pi's trust store.
		}
		return { trusted: "no" as const, remember: false };
	});

	pi.on("session_start", (_event, ctx) => {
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
