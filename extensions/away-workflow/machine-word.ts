/**
 * What one conversation says of the absence to the rest of the machine,
 * and how it follows what they say (`lib/internal/away/machine.ts`).
 *
 * Leaving and saying they are back are the person's word to the whole
 * machine. A line typed in one window, or a run stopped there, brings
 * back that conversation alone: the person may be answering it from
 * bed, and a stop once taken for Escape (a compaction's) ended every
 * session's absence at once.
 *
 * Each leave is a fresh absence, so a session the person came back to
 * alone goes away again when they next leave, from whichever window.
 * The void, which the person talks to from bed, follows no absence.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { hosted, sessionKeyOf } from "../../lib/core/session/index.ts";
import {
	agree,
	isTheVoid,
	type MachineWord,
	machineAwayPath,
	publishMachineWord,
	readMachineWord,
} from "../../lib/internal/away/machine.ts";
import {
	backHereAlone,
	goAway,
	hereAloneFrom,
	isAway,
	snapshot,
} from "../../lib/internal/away/state.ts";
import type { ReturnHow } from "./messages.ts";

/** End this conversation's absence, saying how the person came back. */
type EndAway = (ctx: ExtensionContext, how?: ReturnHow) => void;

/** The machine's word, as one conversation speaks and follows it. */
export interface MachineVoice {
	/**
	 * Tell every session on the machine the person left just now, with
	 * `goal` or this session's own.
	 */
	readonly publishAway: (
		ctx: ExtensionContext,
		goal?: string,
		since?: string,
	) => void;
	/** The person is back in this conversation alone, having `done` so. */
	readonly backHere: (ctx: ExtensionContext, done: string) => void;
	/**
	 * The person said they are back: end the absence on every session.
	 * False when this session can't tell the others, having no window.
	 */
	readonly backEverywhere: (ctx: ExtensionContext, why: string) => boolean;
	/** Do what this session must to agree with the machine's word. */
	readonly follow: (
		ctx: ExtensionContext,
		word: MachineWord | undefined,
	) => void;
}

/** The machine's word for a conversation that ends its absence by `endAway`. */
export function machineVoice(endAway: EndAway): MachineVoice {
	const publishAway = (
		ctx: ExtensionContext,
		goal?: string,
		since: string = new Date().toISOString(),
	) => {
		if (!ctx.hasUI && !hosted()) return;
		const said = goal ?? snapshot().goal;
		publishMachineWord({
			since,
			...(!hosted() && said !== undefined ? { goal: said } : {}),
		});
	};

	// Unless the machine already says so: that word needs no rewrite, and
	// every rewrite wakes every watching session. No word at all is written
	// over too, since sessions can be away from before the word was shared,
	// and they come back only on hearing it.
	const publishHere = (ctx: ExtensionContext, why: string): boolean => {
		if (!ctx.hasUI && !hosted()) return false;
		const word = readMachineWord();
		if (!word || word.away) {
			publishMachineWord(
				undefined,
				new Date(),
				machineAwayPath(),
				`${why} in session ${sessionKeyOf(ctx)} at ${ctx.cwd}`,
			);
		}
		return true;
	};

	const backHere = (ctx: ExtensionContext, done: string) => {
		// The machine's absence, not this session's own: they differ when
		// this one went away before the word was shared.
		backHereAlone(readMachineWord()?.away?.since);
		endAway(ctx, "alone");
		ctx.ui.notify(
			`Away mode ended in this session: you ${done}. The others stay away until /away off.`,
			"info",
		);
	};

	const backEverywhere = (ctx: ExtensionContext, why: string) => {
		if (isAway()) endAway(ctx);
		return publishHere(ctx, why);
	};

	const follow = (ctx: ExtensionContext, word: MachineWord | undefined) => {
		if (isTheVoid(ctx.cwd)) return;
		const agreement = agree(
			word,
			{ ...snapshot(), hereFrom: hereAloneFrom() },
			hosted() ? "session" : "machine",
		);
		if (agreement.kind === "go-away") {
			goAway(agreement.goal, new Date(agreement.since));
		} else if (agreement.kind === "come-back") {
			endAway(ctx, "elsewhere");
			ctx.ui.notify("Away mode ended: you are back at the machine.", "info");
		}
	};

	return { publishAway, backHere, backEverywhere, follow };
}
