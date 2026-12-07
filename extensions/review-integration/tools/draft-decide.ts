/**
 * `review_draft decide`: settling the findings a round raised into the
 * review, onto the fix queue, or out of it, one or many in a call.
 *
 * Apart from `draft.ts` because it changes with what a finding becomes
 * once somebody has judged it, which is a matter for the findings and
 * the decision ledger rather than for composing a draft.
 *
 * A call takes one finding, or a list of them, each entry with its own
 * verdict and words. On 7 December a cell with some 250 findings it had
 * already cured marked each with a call of its own, three minutes
 * apiece. A list is settled in its order; an entry that can't be says
 * why on its own line and the rest still are. A `fix` given the commit
 * that fixed it is queued and recorded against that commit in one
 * step, which is what marking a cured finding is.
 */

import {
	type BoundTarget,
	type ChangeRef,
	createDecisionLedger,
	createFindingStore,
	createFixQueue,
	type Finding,
	type ReviewDraft,
} from "../../../lib/core/review/index.ts";
import { count } from "../../../lib/ui/count.ts";
import { decisionDir, findingDir, fixDir } from "../engine.ts";
import { anchorLabel, GLYPH } from "../render.ts";
import { DECIDES_MOST } from "./draft-tool.ts";
import { type Answer, refuse, reviewedChange, say } from "./shared.ts";

/** One finding to decide, as a call or an entry of its list names it. */
export interface Deciding {
	finding?: number;
	settle?: "promote" | "dismiss" | "fix";
	body?: string;
	/** With `fix`: the commit that already fixed it. */
	commit?: string;
}

/** What became of one finding. */
type Settled =
	| { how: "dismissed"; finding: Finding }
	| { how: "queued"; finding: Finding }
	| { how: "fixed"; finding: Finding; commit: string }
	| { how: "promoted"; finding: Finding; item: string; own: boolean }
	| {
			how: "refused";
			id: number | undefined;
			/** Why, as a clause after "not decided:". */
			why: string;
			/** Why, as a sentence of its own, where it differs. */
			whole?: string;
	  };

/**
 * Settle one produced finding into the review, or drop it; or each of
 * a list of them.
 *
 * This is the seam between what something raised and what you are
 * willing to say. A finding is nobody's business until it is
 * promoted, which is why promoting copies it into the draft as a
 * remark rather than the conversation reading findings directly.
 *
 * Promoting takes the finding's own words unless you supply
 * better ones, because the common case is agreeing with a finding
 * and the uncommon case is agreeing with a qualification.
 */
export async function decideFinding(
	bound: BoundTarget | undefined,
	draft: ReviewDraft,
	params: Deciding & { findings?: readonly Deciding[] },
): Promise<Answer> {
	const many = params.findings;
	if (
		many !== undefined &&
		(params.finding !== undefined || params.settle !== undefined)
	) {
		return refuse(
			"Deciding takes one finding, by finding and settle, or a list of them in findings, each entry with its own. This call gave both, so nothing was decided.",
		);
	}
	if (
		many === undefined &&
		(params.finding === undefined || params.settle === undefined)
	) {
		return refuse(
			"Deciding needs the finding's number and what to do with it: promote it into the draft, dismiss it, or queue it to fix. To decide many in one call, pass findings, a list of them.",
		);
	}
	if (many !== undefined && many.length === 0) {
		return refuse("The list of findings to decide is empty.");
	}
	if (many !== undefined && many.length > DECIDES_MOST) {
		return refuse(
			`One call decides at most ${DECIDES_MOST} findings, and this one names ${many.length}. Send them in two calls.`,
		);
	}
	if (!bound) {
		return refuse(
			"This draft's change could not be found again, so its findings cannot be read. Name the change on this call.",
		);
	}
	const change = reviewedChange(bound);
	if (!change) {
		return refuse(
			`A ${bound.target.kind} in ${bound.repo.key} holds no findings, since there is no change to hold them on.`,
		);
	}
	const findings = await createFindingStore(findingDir()).list(change);
	if (many === undefined) {
		return saidOfOne(
			change,
			draft,
			await settle(change, draft, findings, params),
		);
	}

	const settled: Settled[] = [];
	const named = new Set<number>();
	for (const entry of many) {
		if (entry.finding !== undefined && named.has(entry.finding)) {
			settled.push({
				how: "refused",
				id: entry.finding,
				why: "it is named earlier in this list",
			});
			continue;
		}
		if (entry.finding !== undefined) named.add(entry.finding);
		settled.push(await settle(change, draft, findings, entry));
	}
	return saidOfMany(change, draft, settled);
}

/** Settle one finding as `entry` says, or say why it can't be. */
async function settle(
	change: ChangeRef,
	draft: ReviewDraft,
	findings: readonly Finding[],
	entry: Deciding,
): Promise<Settled> {
	const id = entry.finding;
	if (id === undefined || entry.settle === undefined) {
		return {
			how: "refused",
			id,
			why: "an entry needs the finding's number and what to do with it",
		};
	}
	const finding = findings.find((held) => held.id === id);
	if (!finding) {
		return {
			how: "refused",
			id,
			why: `there is no F${id} on ${change.label}`,
			whole:
				findings.length === 0
					? `Nothing has been raised on ${change.label}, so there is no F${id} to decide.`
					: `There is no F${id} on ${change.label}. Read review_see findings; the listing numbers them.`,
		};
	}
	const commit = entry.commit?.trim();
	if (entry.commit !== undefined && entry.settle !== "fix") {
		return {
			how: "refused",
			id,
			why: "a commit goes only with fix, which records the finding as fixed in it",
		};
	}
	if (commit === "") {
		return { how: "refused", id, why: "the commit it names is empty" };
	}
	const ledger = createDecisionLedger(decisionDir());

	if (entry.settle === "dismiss") {
		// Recorded, or the findings listing reads the same before and
		// after: a dismissal leaves no other trace anywhere.
		await ledger.record(change, finding.id, "dismiss", entry.body);
		return { how: "dismissed", finding };
	}

	if (entry.settle === "fix") {
		// Not into the draft. A finding you agree with on your own change
		// is work rather than a remark, and posting it would be telling
		// yourself something you already know.
		const queue = createFixQueue(fixDir());
		const held = (await queue.list(change)).find(
			(one) => one.findingId === finding.id,
		);
		if (held?.outcome !== undefined) {
			return {
				how: "refused",
				id,
				why: `it was already recorded as ${held.outcome.kind}`,
			};
		}
		if (held !== undefined && commit === undefined) {
			return {
				how: "refused",
				id,
				why: "it is already queued to fix; name its commit to record it fixed",
			};
		}
		if (held === undefined) {
			await queue.queue(
				change,
				finding,
				...(entry.body === undefined ? [] : [entry.body]),
			);
		}
		await ledger.record(change, finding.id, "fix", entry.body);
		if (commit === undefined) return { how: "queued", finding };
		// Already fixed: the commit is the evidence, as fix-done asks.
		await queue.record(change, finding.id, { kind: "committed", commit });
		return { how: "fixed", finding, commit };
	}

	const body = entry.body ?? `${finding.subject}\n\n${finding.discussion}`;
	const item = await draft.addFinding({ anchor: finding.anchor, body });
	await ledger.record(change, finding.id, "promote", entry.body);
	return { how: "promoted", finding, item, own: entry.body !== undefined };
}

/** The answer for one finding, as it has always read. */
async function saidOfOne(
	change: ChangeRef,
	draft: ReviewDraft,
	settled: Settled,
): Promise<Answer> {
	if (settled.how === "refused") {
		return refuse(
			settled.whole ?? `F${settled.id} was not decided: ${settled.why}.`,
		);
	}
	const { finding } = settled;
	if (settled.how === "dismissed") {
		return say(
			`${GLYPH.refused} F${finding.id} dismissed, and left out of the draft.\n   ${finding.subject}`,
			{ ok: true, finding: finding.id, settled: "dismiss" },
		);
	}
	if (settled.how === "promoted") {
		return say(
			`${GLYPH.finding} F${finding.id} promoted into draft ${draft.id} as #${settled.item}, at ${anchorLabel(finding.anchor)}${settled.own ? "\n   in your words rather than the finding's" : ""}`,
			{ ok: true, finding: finding.id, item: settled.item, settled: "promote" },
		);
	}
	const tally = await createFixQueue(fixDir()).tally(change);
	if (settled.how === "fixed") {
		return say(
			`${GLYPH.lands} F${finding.id} fixed in ${settled.commit}. ${tally.pending} left.`,
			{
				ok: true,
				finding: finding.id,
				settled: "fix",
				commit: settled.commit,
				...tally,
			},
		);
	}
	return say(
		[
			`${GLYPH.finding} F${finding.id} queued to fix, not to say.`,
			`   ${finding.subject}`,
			`   ${tally.pending} waiting. review_draft fix-next takes the first.`,
		].join("\n"),
		{ ok: true, finding: finding.id, settled: "fix", pending: tally.pending },
	);
}

/** One finding's line in a list's answer. */
function lineOf(settled: Settled, draft: ReviewDraft): string {
	if (settled.how === "refused") {
		const what = settled.id === undefined ? "An entry" : `F${settled.id}`;
		return `   ${what} not decided: ${settled.why}`;
	}
	const { finding } = settled;
	const how =
		settled.how === "dismissed"
			? "dismissed"
			: settled.how === "queued"
				? "queued to fix"
				: settled.how === "fixed"
					? `fixed in ${settled.commit}`
					: `promoted into draft ${draft.id} as #${settled.item}`;
	return `   F${finding.id} ${how}: ${finding.subject}`;
}

/** The answer for a list: what became of how many, then a line each. */
async function saidOfMany(
	change: ChangeRef,
	draft: ReviewDraft,
	settled: readonly Settled[],
): Promise<Answer> {
	const of = (how: Settled["how"]) =>
		settled.filter((one) => one.how === how).length;
	const tally = {
		queued: of("queued"),
		fixed: of("fixed"),
		dismissed: of("dismissed"),
		promoted: of("promoted"),
	};
	const refused = of("refused");
	const decided = settled.length - refused;
	const lines = settled.map((one) => lineOf(one, draft));
	if (decided === 0) {
		return refuse(
			[
				`None of the ${count(settled.length, "finding")} named could be decided on ${change.label}:`,
				...lines,
			].join("\n"),
		);
	}
	const parts = [
		tally.queued > 0 ? `${tally.queued} queued to fix` : "",
		tally.fixed > 0 ? `${tally.fixed} fixed` : "",
		tally.dismissed > 0 ? `${tally.dismissed} dismissed` : "",
		tally.promoted > 0 ? `${tally.promoted} promoted` : "",
	].filter((part) => part !== "");
	const left =
		refused === 0
			? ""
			: ` ${refused} ${refused === 1 ? "was" : "were"} not decided.`;
	const { pending } = await createFixQueue(fixDir()).tally(change);
	return say(
		[
			`Decided ${count(decided, "finding")} on ${change.label}: ${parts.join(", ")}.${left}`,
			...lines,
			...(tally.queued > 0
				? [
						`   ${pending} waiting to fix. review_draft fix-next takes the first.`,
					]
				: []),
		].join("\n"),
		{ ok: true, decided, refused, ...tally, pending },
	);
}
