/**
 * Asking before writing.
 *
 * Every tool that changes something on someone else's change
 * pauses here first. This is what lets the authoring flows
 * eventually stop depending on shell guardians: the gate lives
 * where the action is, rather than downstream of a command line
 * that has to be parsed back into intent.
 *
 * Each gate belongs to a guard (review-offer, review-say,
 * review-publish) and asks only when that guard blocks. In report
 * mode it approves and puts what the panel would have shown in the
 * transcript; off, it approves and says nothing.
 *
 * Without a UI the gate approves, matching how the pr-workflow
 * gates behave headless. A tool run with no terminal has nobody
 * to ask, and refusing would make the substrate unusable from a
 * subagent.
 *
 * A gate can also be argued with. `Shift+Escape` redirects and
 * `Shift+r` annotates a rejection, and both hand back a sentence
 * saying what to do instead. The decision type is the one the
 * Google Workspace confirmation already returns, because a person
 * moving between the two should not have to learn a second answer
 * to the same question.
 */

import type { ExtensionContext, Theme } from "@earendil-works/pi-coding-agent";
import {
	type Approval,
	approvalUnder,
	askedUnguarded,
	fenced,
	unattendedRefusal,
} from "../../lib/guardian/apply.ts";
import type { AskInTime } from "../../lib/guardian/unanswered.ts";
import { promptSingle, promptTabbed } from "../../lib/ui/panel.ts";
import { formatRedirectReason } from "../../lib/ui/redirect.ts";
import { wordWrap } from "../../lib/ui/text-layout.ts";
import type { ContentRenderer, PromptResult } from "../../lib/ui/types.ts";
import { type GatePanel, gateLines, gateText } from "./render.ts";

/** Narrower than this and wrapping does more harm than the overflow. */
const MIN_WRAP = 20;

/**
 * How wide the panel is assumed to have been when quoting it back.
 *
 * The real width belongs to a terminal that has already gone by the time a
 * redirect is being written up, and the quote is read by a model rather
 * than laid out on screen, so a settled width beats a remembered one.
 */
export const REDIRECT_QUOTE_WIDTH = 72;
const REJECT_KEY = "r";

/** What both prompts report for a plain Enter. Their sentinel, not ours. */
const SUBMIT_KEY = "__enter__";
const REJECT = [{ key: REJECT_KEY, label: "Reject" }];

/**
 * What a person decided at a write gate.
 *
 * On a refusal, `redirect` is what to hand back to the model: from
 * `confirmWrite` it is already wrapped in its instruction, since
 * the gate holds the context that makes a note make sense.
 */
export type GateDecision = GateApproval | GateRefusal;

/** A go-ahead, carrying anything said while giving it. */
export interface GateApproval {
	approved: true;
	note?: string;
}

/** A no, carrying what to do instead when somebody said. */
export interface GateRefusal {
	approved: false;
	redirect?: string;
}

/**
 * Read a panel result as a decision about the write behind it.
 *
 * A redirect is a refusal that says what to do instead, and so is a
 * rejection somebody bothered to annotate: both hand their note back
 * for the model to read as an instruction. Only a submit approves,
 * and it carries its own note through to the transcript.
 *
 * The note comes back as it was said. Wrapping it in context is
 * `confirmWrite`'s job, since the context is the panel it showed.
 */
export function decisionOf(result: PromptResult | null): GateDecision {
	// Escape cancels, which counts as a refusal.
	if (!result) return { approved: false };

	const note = said("note" in result ? result.note : undefined);

	if (result.type === "redirect") return { approved: false, redirect: note };
	if (result.type === "action" && result.key === REJECT_KEY) {
		return { approved: false, redirect: note };
	}
	return note ? { approved: true, note } : { approved: true };
}

/**
 * What a person decided about a batch, item by item.
 *
 * Three states, and the difference between two of them is why this is not
 * a list of booleans. A tab is approved when Enter was pressed on it,
 * rejected when `r` was, and untouched when neither happened. Untouched
 * means send: the items were composed in one breath and shown in one
 * panel, so submitting early sends the rest as they stand. That diverges
 * from the Slack gate, which treats an early submit as a cancel so that
 * nothing unseen goes out. The difference is deliberate: this panel has
 * already shown everything, and six Enters is the tax being removed.
 */
export interface BatchDecision {
	/** False when the panel was cancelled or redirected. Nothing sends. */
	proceed: boolean;
	/**
	 * Positions to send: approved plus untouched, in the order given.
	 *
	 * Positions rather than labels, because a label names a tab for a
	 * person and two tabs are allowed to read alike. They do: a label is
	 * a glyph for the kind, so every reply in a batch carries the same
	 * one. Matching a decision by label quietly rejected every tab that
	 * shared a name with the one rejected.
	 */
	accepted: number[];
	/** Positions explicitly rejected. Dropped, never sent. */
	rejected: number[];
	/** A redirect note, or a note left on a rejection. */
	redirect?: string;
}

/**
 * One way of looking at a gate item.
 *
 * A `PromptItem` view may render asynchronously, and this cannot: a batch
 * of one is asked as a plain panel, and a plain panel's content renderer
 * is synchronous. Everything here is drawn from data already in hand, so
 * the narrower type costs nothing and keeps the fall-through honest.
 */
export interface GateView {
	/** Number key, per the keybinding guide: "1", "2". */
	key: string;
	/** Footer label: "Remark", "Anchor", "Thread". */
	label: string;
	content: ContentRenderer;
	/** True for code, which must not wrap. */
	allowHScroll?: boolean;
}

/** One thing a gate is about. */
export interface GateItem {
	/** Tab label: a glyph for the kind, which several tabs may share. */
	label: string;
	/**
	 * This tab as plain text, for a redirect to quote back.
	 *
	 * A steer is only actionable next to the thing being steered away
	 * from: "say it plainer" with no record of what was said is not an
	 * instruction. The views cannot supply it, since they render for a
	 * terminal and a model reading escape codes learns nothing, so the
	 * caller hands over the same panel rendered plainly.
	 */
	plain?: string;
	/** First view is the default. */
	views: GateView[];
	allowHScroll?: boolean;
}

/**
 * Ask about several writes at once, a tab each.
 *
 * One item is asked as a single panel rather than a one-tab batch, so the
 * simple case gains no ceremony, and it answers in the same shape so no
 * caller has to branch on the count.
 */
/**
 * Open every tab by saying where it sits in the batch.
 *
 * The tab strip shows the labels, but not which one you are on once the
 * strip is wider than the eye takes in at once, and a batch is exactly
 * when that happens. Slack's gate has said this since it was written; the
 * review gates went out without it and read as a stack of panels rather
 * than one decision with parts.
 *
 * Said on every view rather than every tab, because one view is what is
 * on screen at a time: the publish gate's verdict tab carries a view per
 * remark, and a person three remarks deep has the same question.
 *
 * A single item is left alone. It is not a batch, and "1 of 1" is noise
 * on a panel whose whole job is to be read.
 */
export function withPosition(items: GateItem[]): GateItem[] {
	if (items.length < 2) return items;
	return items.map((item, at) => ({
		...item,
		views: item.views.map((view) => ({
			...view,
			content: (theme: Theme, width: number) => [
				theme.fg("muted", ` ${at + 1} of ${items.length}`),
				...view.content(theme, width),
			],
		})),
	}));
}

export async function confirmBatch(
	ctx: ExtensionContext,
	title: string,
	items: GateItem[],
	guard?: string,
): Promise<BatchDecision> {
	const every = items.map((_, at) => at);
	const all: BatchDecision = { proceed: true, accepted: every, rejected: [] };
	const approval = approvalOf(guard, title, () => batchText(items));
	if (approval.kind === "go") return all;
	if (approval.kind === "held")
		return { ...abandoned(), rejected: every, redirect: approval.reason };
	// A remark or a review goes out in the person's name to whoever reads
	// the change, so with no screen to ask on it is refused, never sent.
	if (!ctx.hasUI) {
		return {
			...abandoned(),
			rejected: every,
			redirect: unattendedRefusal(title),
		};
	}

	if (items.length === 1)
		return await single(ctx, title, items[0], approval.asked);

	const asked = await approval.asked((closer) =>
		promptTabbed(ctx, {
			title,
			items: withPosition(items),
			actions: REJECT,
			closer,
		}),
	);
	if ("takenBack" in asked)
		return { ...abandoned(), rejected: every, redirect: asked.takenBack };
	const answer = asked.answer;
	if (!answer) return abandoned();

	const accepted: number[] = [];
	const rejected: number[] = [];
	let note: string | undefined;

	for (const at of every) {
		const said = answer.items.get(at);
		const decision = decisionOf(said ?? untouched());
		// One steer abandons the batch: the items were composed together, so
		// changing one of them means composing them again.
		if (said?.type === "redirect") {
			return {
				...abandoned(),
				redirect: steer(said.note, items[at]?.plain, title),
			};
		}
		if (decision.approved) {
			accepted.push(at);
		} else {
			rejected.push(at);
			if (decision.redirect) note = decision.redirect;
		}
	}
	return { proceed: true, accepted, rejected, redirect: note };
}

/** One item, asked as a plain panel. */
async function single(
	ctx: ExtensionContext,
	title: string,
	item: GateItem | undefined,
	inTime: AskInTime,
): Promise<BatchDecision> {
	const asked = await inTime((closer) =>
		promptSingle(ctx, {
			title,
			content: (theme, width) => item?.views[0]?.content(theme, width) ?? [],
			actions: REJECT,
			closer,
		}),
	);
	if ("takenBack" in asked)
		return { ...abandoned(), rejected: [0], redirect: asked.takenBack };
	const decision = decisionOf(asked.answer);
	return decision.approved
		? { proceed: true, accepted: [0], rejected: [] }
		: {
				proceed: false,
				accepted: [],
				rejected: [0],
				redirect: decision.redirect
					? steer(decision.redirect, item?.plain, title)
					: undefined,
			};
}

/**
 * A steer, said back with what it was steering away from.
 *
 * Without the panel this is a note with no subject, which is how the
 * batch path shipped: the model was told to say it plainer and had no
 * record of what it had said. A caller that offers no panel text still
 * gets the instruction, since losing that too would be worse.
 */
function steer(note: string, plain: string | undefined, title: string): string {
	return plain ? formatRedirectReason(note, `${title}\n\n${plain}`) : note;
}

/** Nothing sends. */
function abandoned(): BatchDecision {
	return { proceed: false, accepted: [], rejected: [] };
}

/** A tab nobody pressed anything on, which reads as approval here. */
function untouched(): PromptResult {
	return { type: "action", key: SUBMIT_KEY };
}

/** A note with words in it, or nothing. Whitespace is not an instruction. */
function said(note: string | undefined): string | undefined {
	const trimmed = note?.trim();
	return trimmed ? trimmed : undefined;
}

/**
 * Ask the user to approve one write. Enter approves.
 *
 * A panel is the shape to reach for: it draws the four parts every gate
 * has and the redirect quotes it back. A bare string is the older shape,
 * kept for the gates in `review_offer`, which are about a change rather than
 * about something somebody said and have nothing to quote.
 */
export async function confirmWrite(
	ctx: ExtensionContext,
	title: string,
	body: string | GatePanel,
	guard?: string,
): Promise<GateDecision> {
	const plain = () =>
		typeof body === "string" ? body : gateText(body, REDIRECT_QUOTE_WIDTH);
	const approval = approvalOf(guard, title, plain);
	if (approval.kind === "go") return { approved: true };
	if (approval.kind === "held")
		return { approved: false, redirect: approval.reason };
	if (!ctx.hasUI) return { approved: true };
	const asked = await approval.asked((closer) =>
		promptSingle(ctx, {
			title,
			content: (theme, width) =>
				typeof body === "string"
					? wordWrap(body, Math.max(MIN_WRAP, width))
					: gateLines(body, theme, width),
			actions: REJECT,
			closer,
		}),
	);
	if ("takenBack" in asked)
		return { approved: false, redirect: asked.takenBack };
	const decision = decisionOf(asked.answer);
	if (decision.approved || !decision.redirect) return decision;
	return {
		approved: false,
		redirect: formatRedirectReason(decision.redirect, `${title}\n\n${plain()}`),
	};
}

/**
 * Whether the guard wants a person asked. When it does not, a guard in
 * report mode puts the panel's plain text in the transcript first, so
 * what went out can still be read; while the person is away a blocking
 * guard holds the write for their return. A gate that names no guard
 * asks whenever the person is here, and is refused while they are away.
 */
function approvalOf(
	guard: string | undefined,
	title: string,
	plain: () => string,
): Approval {
	if (!guard) return { kind: "ask", asked: askedUnguarded(title) };
	return approvalUnder(guard, title, () => fenced(plain()));
}

/** A batch as plain text, every item in order. */
function batchText(items: readonly GateItem[]): string {
	return items
		.map((item, at) => `${at + 1}. ${item.plain ?? item.label}`)
		.join("\n\n");
}
