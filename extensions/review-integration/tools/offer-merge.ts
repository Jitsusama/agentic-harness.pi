/**
 * `review_offer merge`: landing a change behind its head guard and the
 * repo's own gate, saying enqueued apart from merged, and letting go of
 * a change once it has landed.
 *
 * Apart from `offer.ts` because merging changes with the guards a merge
 * must pass and what landing means for the session, which no other
 * action shares.
 */

import type { EventBus, ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { BoundTarget, Change } from "../../../lib/core/review/index.ts";
import {
	type BranchEnding,
	endMergedBranch,
	type MergedChange,
} from "../../../lib/core/work/merged-ending.ts";
import { loadPackageConfig } from "../../../lib/internal/config/loader.ts";
import { coAuthorTrailer } from "../../../lib/internal/guardian/commit-trailer.ts";
import { stateDir } from "../../../lib/internal/paths.ts";
import { areasOf } from "../../../lib/internal/session/changed-areas.ts";
import { sayDid } from "../../../lib/internal/session/events.ts";
import { sayLanded } from "../../../lib/internal/session/landings.ts";
import {
	ownChangesBeside,
	proposedOnThisMachine,
} from "../../../lib/mesh/looks/own-changes.ts";
import { changedPaths } from "../changed-paths.ts";
import { branchEndExec } from "../commands.ts";
import { REVIEW_SLUG } from "../config.ts";
import { attachments } from "../engine.ts";
import {
	baseTip,
	type Gate,
	gateFor,
	gateMethodRefusal,
	gateRefusal,
	missingCheckout,
	type RunGate,
} from "../merge-gate.ts";
import { noteQueued } from "../queued.ts";
import { GLYPH } from "../render.ts";
import { cautioned, confirmWrite } from "./offer-gates.ts";
import type { OfferParams } from "./offer-request.ts";
import {
	type Answer,
	declined,
	type hostedChange,
	messageOf,
	refuse,
	say,
} from "./shared.ts";

/** The shortest prefix of a head taken as an expectation, as git abbreviates. */
const SHORTEST_HEAD_PREFIX = 7;

/**
 * The head to hand the backend as the merge guard, or why this merge
 * should not happen.
 *
 * A refusal says both heads, because the useful fact is which one the
 * change is at and that is what the backend's own refusal leaves out. A
 * prefix is accepted, so the short form a commit prints is a valid
 * expectation rather than a guaranteed mismatch, but it has to be a prefix
 * of the real head and not merely look like one, and the full head it
 * matched is what travels on.
 *
 * The head is undefined when nothing was expected, and the expectation as
 * given when the provider does not report where the head is, in which case
 * the guard still travels to the backend and this adds nothing.
 */
async function headGuard(
	bound: BoundTarget,
	label: string,
	expected: string | undefined,
): Promise<{ refusal: string } | { head: string | undefined }> {
	if (!expected) return { head: undefined };
	if (expected.length < SHORTEST_HEAD_PREFIX) {
		return {
			refusal: `expectedHead ${expected} is too short to guard anything: give at least ${SHORTEST_HEAD_PREFIX} characters of the head, or all of it.`,
		};
	}
	const at = (await bound.proposal())?.headCommit;
	// A prefix is how people read a commit, so one that matches is taken,
	// and the head it matched is what goes to the backend: GitHub refuses
	// anything but the whole sha, and 23 merges failed on that alone.
	if (!at) return { head: expected };
	if (at === expected || at.startsWith(expected)) return { head: at };
	return {
		refusal: [
			`${label} is at ${at}, not ${expected}, so it was not merged.`,
			"That is the head guard doing its job, and it does not mean somebody pushed:",
			"an expectation typed from memory or completed from a short prefix fails the",
			"same way. Read the head, then merge with what it says.",
		].join("\n"),
	};
}

/**
 * Say on the bus that a change landed, so the mesh keeps it in this
 * session's presence for an orchestrator to read rather than be told
 * (lib/internal/session/landings.ts). Named as `repo#number`, without
 * the owner, as people write it, so its web page goes beside it for the
 * launcher to open; `person` is the line the merge was asked to carry,
 * and `commit` the one it landed as, on the branch `onto`, by which the
 * launcher tells when a switch has brought it to the machine. The read
 * back runs once, straight after the merge: a host that answers it late
 * or not at all leaves the landing without the commit it would have
 * offered, and the launcher draws no line for it. `areas` are the
 * areas its diff touched, by which the mesh says what its quest works
 * on, read beside the read back and waited on for a bounded time
 * (changed-paths.ts): a diff that can't be read in that time leaves the
 * landing without them rather than holding up the merge's answer.
 */
async function sayMerged(
	bus: EventBus,
	bound: BoundTarget,
	change: NonNullable<ReturnType<typeof hostedChange>>,
	person: string | undefined,
	commit: string | undefined,
	readBack: Promise<Change | null>,
): Promise<void> {
	const pathsRead = changedPaths(bound);
	const read = await readBack;
	const areas = areasOf(await pathsRead);
	const ref = change.label.slice(change.label.lastIndexOf("/") + 1);
	// The merge's own answer first; a host that didn't give one may say
	// it on the change read back.
	const landedAs = commit?.trim() || read?.mergeCommit;
	sayDid(bus, {
		kind: "merge",
		where: change.repo.key,
		title: read?.title ?? change.label,
	});
	sayLanded(bus, {
		ref,
		what: read?.title ?? `${change.label} merged`,
		...(read?.url ? { url: read.url } : {}),
		...(person ? { person } : {}),
		...(landedAs ? { commit: landedAs } : {}),
		...(read?.base ? { onto: read.base } : {}),
		...(areas.length > 0 ? { areas } : {}),
	});
}

/**
 * The merged change read back once, for the landing said of it and for
 * the ending of its branch: nothing where it can't be read now, since
 * it landed all the same.
 */
async function readAgain(bound: BoundTarget): Promise<Change | null> {
	try {
		return await bound.proposal();
	} catch {
		// A change that can't be read now still landed; it is named alone.
		return null;
	}
}

/**
 * End the branch the merged change proposed, on origin and in
 * `checkout` (lib/core/work/merged-ending.ts), or nothing where its
 * provider doesn't say a merged branch is the merge's to end, or the
 * change couldn't be read back to name it. It goes only for a change
 * this machine's record says a tool here proposed, with no open change
 * based on it or proposing it too, asked of the forge both ways; a
 * forge that can't be asked leaves it. The record is the one kept as a
 * change is proposed (lib/mesh/looks/own-changes.ts), so a session
 * with nothing keeping it ends no branch, and says so.
 */
async function endBranchOf(
	bound: BoundTarget,
	change: NonNullable<ReturnType<typeof hostedChange>>,
	read: Change | null,
	checkout: string | undefined,
): Promise<BranchEnding | undefined> {
	if (bound.capabilities.authoring?.endsMergedBranch !== true) return undefined;
	if (!read?.head) {
		// Not silence, which is for a host that ends no branch: this one
		// stays, and the line is what sends its reader back for it.
		return {
			remote: false,
			local: false,
			said: "Its branch stays, since the change couldn't be read again to name it.",
		};
	}
	return await endMergedBranch(
		branchEndExec,
		checkout,
		endedChange(bound, change, read),
	);
}

/**
 * A change whose work has ended, merged or closed, as the act that
 * ended it knows it, read back as `read`: its branch, the head it
 * ended at, and what its forge is asked of what still stands on the
 * branch and of whether it is kept beyond this change.
 */
export function endedChange(
	bound: BoundTarget,
	change: NonNullable<ReturnType<typeof hostedChange>>,
	read: Change,
): MergedChange {
	const branch = read.head;
	const changes = bound.provider.changes;
	return {
		branch,
		head: read.headCommit,
		base: read.base,
		repo: change.repo.key.slice(change.repo.key.indexOf(":") + 1),
		proposedHere:
			!!read.url &&
			proposedOnThisMachine(ownChangesBeside(stateDir("looks")), read.url),
		holding: async () => {
			if (!changes?.list) return undefined;
			try {
				const [based, proposing] = await Promise.all([
					changes.list(change.repo, { state: "open", base: branch }),
					changes.list(change.repo, { state: "open", head: branch }),
				]);
				return based.length + proposing.length;
			} catch {
				// Unread, so the branch stays: a change may stand on it.
				return undefined;
			}
		},
		kept: async () => {
			if (!changes?.list) return undefined;
			try {
				// One based on it is enough; of two proposing it, one is this.
				const [based, proposed] = await Promise.all([
					changes.list(change.repo, {
						state: "merged",
						base: branch,
						limit: 1,
					}),
					changes.list(change.repo, {
						state: "merged",
						head: branch,
						limit: 2,
					}),
				]);
				return (
					based.length > 0 || proposed.some((other) => other.url !== read.url)
				);
			} catch {
				// Unread, so the branch stays: it may be one that is kept.
				return undefined;
			}
		},
	};
}

/**
 * The package config's `review` section, or why the config couldn't be
 * read: a file that doesn't parse is not one naming no gate, or a stray
 * comma would turn every repo's gate off without a word. Nor is one
 * that holds the section at its root, beside `sections` rather than in
 * it, where the loader drops it: a gate written there would never run.
 * With the section comes the file it was read from, for a refusal of
 * its shape to name.
 */
export async function reviewSection(): Promise<{
	review?: unknown;
	path?: string;
	unread?: string;
}> {
	const loaded = await loadPackageConfig();
	if (!loaded.ok) return { unread: loaded.error };
	if (loaded.strays?.includes(REVIEW_SLUG)) {
		return {
			unread: `The package config at ${loaded.path} holds "${REVIEW_SLUG}" at its root, where nothing reads it: a section is read from under "sections".`,
		};
	}
	return { review: loaded.config.sections[REVIEW_SLUG], path: loaded.path };
}

/**
 * What a merge asks of the repo's own gate: its config, or why that
 * couldn't be read, and where and how to run it.
 */
export interface MergeGating {
	readonly review?: unknown;
	/** The file `review` was read from, named where its shape is refused. */
	readonly path?: string;
	readonly unread?: string;
	readonly cwd: string;
	readonly run: RunGate;
}

/**
 * Why the repo's gate refuses this merge, or the head it let through;
 * or, when the repo names no gate (merge-gate.ts), that none is named,
 * so the merge can say no gate read it. The gate is handed
 * the head as the backend reports it, always the full sha, and a backend
 * that reports none can't be gated. Once it passes, the head and where
 * the base is on origin are read again, so a push or another merge
 * landing while the gate ran is refused here whether or not the backend
 * keeps the guard. A push during the confirmation that follows is left to
 * the backend's guard, which the head is handed to; the base, which no
 * backend guards, is handed back to be read once more after it. A gate
 * whose base is queued has its head read again alone, as `queuedGate`
 * says, and hands back no base.
 */
async function gated(
	gating: MergeGating | undefined,
	bound: BoundTarget,
	change: NonNullable<ReturnType<typeof hostedChange>>,
	expectedHead: string | undefined,
	method: string | undefined,
): Promise<
	| { refused: string }
	| { passed?: string; base?: { name: string; at: string }; unnamed?: true }
> {
	if (!gating) return {};
	if (gating.unread !== undefined) {
		return {
			refused: `${gating.unread.replace(/\.$/, "")}. So whether ${change.repo.key} names a merge gate can't be known, and nothing was merged; mend the file, then merge again.`,
		};
	}
	const gate = gateFor(gating.review, change.repo.key);
	if (gate.kind === "none") return { unnamed: true };
	if (gate.kind === "malformed") {
		// A refusal with no file named leaves a session nobody watches
		// with nothing to mend, and every merge on the machine stopped.
		const where =
			gating.path === undefined
				? ""
				: ` It is read from sections.${REVIEW_SLUG} in ${gating.path}: mend it there, then merge again.`;
		return { refused: `${gate.problem}${where} Not merged.` };
	}
	const unreadable = gateMethodRefusal(method, change.repo.key);
	if (unreadable !== undefined) return { refused: unreadable };
	// Read here whether or not an expectation was given: one the backend
	// couldn't check is a typed prefix, and a head nothing can read again
	// after the gate would refuse only once the gate had spent its time.
	const read = await bound.proposal();
	const head = read?.headCommit;
	const base = read?.base ?? "";
	if (!head) {
		return {
			refused: `${change.repo.key} has a merge gate, \`${gate.command}\`, but ${bound.provider.id} doesn't report the head of ${change.label}, so no gate can be held to one. Not merged.`,
		};
	}
	if (expectedHead !== undefined && !head.startsWith(expectedHead)) {
		return {
			refused: `${change.label} moved to ${head.slice(0, 12)} before its merge gate ran, not ${expectedHead.slice(0, 12)}. Not merged; read the head, then merge with what it says.`,
		};
	}
	const missing = await missingCheckout(gate, gating.cwd);
	if (missing !== undefined) return { refused: missing };
	if (gate.queued) {
		return await queuedGate(gate, head, base, bound, change, gating, method);
	}
	const before = await baseTip(base, gating.cwd, gating.run);
	if ("unread" in before) {
		return {
			refused: `Where ${change.label}'s base is on origin couldn't be read in ${gating.cwd} (${before.unread}), so a merge landing while the gate ran couldn't be told. Not merged; ${before.fix}.`,
		};
	}
	const refused = await gateRefusal(gate, head, gating.cwd, gating.run, method);
	if (refused !== undefined) return { refused };
	const moved = await headMovedWhileGated(head, bound, change);
	if (moved !== undefined) return { refused: moved };
	const passed = `The merge gate passed ${head.slice(0, 12)}`;
	const after = await baseTip(base, gating.cwd, gating.run);
	if ("unread" in after) {
		return {
			refused: `${passed}, but where ${change.label}'s base is on origin couldn't be read again (${after.unread}), so a merge landing while it ran couldn't be ruled out. Not merged; ${after.fix}.`,
		};
	}
	if (after.at !== before.at) {
		return {
			refused: `${base} moved on origin from ${before.at.slice(0, 12)} to ${after.at.slice(0, 12)} while the merge gate read ${head.slice(0, 12)}, so what would merge onto it is a pair nothing built. Not merged; rebase onto it and merge again.`,
		};
	}
	return { passed: head, base: { name: base, at: after.at } };
}

/**
 * A gate on a forge whose queue lands the change on main's newest tip:
 * the head is held to what the gate read, as every gate's is, but the
 * base is neither read nor handed on to be read after approval, since
 * the queue, not this merge, chooses what the change lands on. A change
 * that names no base is still refused, as an unqueued gate refuses it.
 */
async function queuedGate(
	gate: Gate,
	head: string,
	base: string,
	bound: BoundTarget,
	change: NonNullable<ReturnType<typeof hostedChange>>,
	gating: MergeGating,
	method: string | undefined,
): Promise<{ refused: string } | { passed: string }> {
	if (base === "") {
		return {
			refused: `${change.label} names no base, so the queue it would join can't be told. Not merged; a gated merge needs the base it lands on.`,
		};
	}
	const refused = await gateRefusal(gate, head, gating.cwd, gating.run, method);
	if (refused !== undefined) return { refused };
	const moved = await headMovedWhileGated(head, bound, change);
	return moved === undefined ? { passed: head } : { refused: moved };
}

/**
 * Why the change's head, read again once its gate passed, is not the
 * one the gate read, or nothing when it still is.
 */
async function headMovedWhileGated(
	head: string,
	bound: BoundTarget,
	change: NonNullable<ReturnType<typeof hostedChange>>,
): Promise<string | undefined> {
	const passed = `The merge gate passed ${head.slice(0, 12)}`;
	let now: string | undefined;
	try {
		now = (await bound.proposal())?.headCommit;
	} catch (error) {
		return `${passed}, but reading the head of ${change.label} again failed: ${error instanceof Error ? error.message : String(error)}. Not merged; merge again once it can be read.`;
	}
	if (!now) {
		return `${passed}, but the head of ${change.label} couldn't be read again afterwards to show nothing landed while it ran. Not merged.`;
	}
	if (now !== head) {
		return `${change.label} moved to ${now.slice(0, 12)} while its merge gate read ${head.slice(0, 12)}, so what would merge is not what the gate passed. Not merged; merge again to gate the new head.`;
	}
	return undefined;
}

/**
 * Why a merge the person approved is refused now, or nothing: the base
 * is read once more, since a merge landing while they were asked would
 * put a pair nothing built onto it, and no backend guards the base.
 */
async function baseMovedWhileAsked(
	gating: MergeGating | undefined,
	base: { name: string; at: string } | undefined,
	change: NonNullable<ReturnType<typeof hostedChange>>,
): Promise<string | undefined> {
	if (!gating || !base) return undefined;
	const now = await baseTip(base.name, gating.cwd, gating.run);
	if ("unread" in now) {
		return `Where ${change.label}'s base is on origin couldn't be read again after the merge was approved (${now.unread}), so a merge landing meanwhile couldn't be ruled out. Not merged; ${now.fix}.`;
	}
	if (now.at === base.at) return undefined;
	return `${base.name} moved on origin from ${base.at.slice(0, 12)} to ${now.at.slice(0, 12)} while the merge was being approved, so what would merge onto it is a pair nothing built. Not merged; rebase onto it and merge again.`;
}

/** Land the change. */
export async function merge(
	ctx: Parameters<Parameters<ExtensionAPI["registerTool"]>[0]["execute"]>[4],
	bound: BoundTarget,
	change: NonNullable<ReturnType<typeof hostedChange>>,
	authoring: NonNullable<BoundTarget["provider"]["authoring"]>,
	params: OfferParams,
	bus?: EventBus,
	gating?: MergeGating,
): Promise<Answer> {
	// Checked here, before the gate, rather than left to the backend. Two
	// reasons. The backend that has this guard answers "Head branch was
	// modified", which names a cause that is false whenever the expectation
	// was stale or mistyped rather than the branch having moved, and it sends
	// the reader hunting a push nobody made. And not every backend enforces
	// it at all, so a guard the caller asked for would otherwise be silently
	// optional. The head this change is at is already in hand.
	const guard = await headGuard(bound, change.label, params.expectedHead);
	if ("refusal" in guard) return refuse(guard.refusal);
	// A blank method asks for none, the same to the gate, the person and
	// the backend, rather than reading as asked to one and not the other.
	const method = params.method?.trim() || undefined;
	// The repo's own say comes before the person is asked, so a head its
	// gate refuses never reaches a confirmation.
	const said = await gated(gating, bound, change, guard.head, method);
	if ("refused" in said) return refuse(said.refused);
	const expectedHead = guard.head ?? said.passed;
	// A machine whose config names no gate for the repo merged it with a
	// gated merge's own words, so one laid without the entry let every
	// merge through unread and said nothing of it. It is said on top of
	// what the person is asked, who can still stop it, and in the answer,
	// which is all a session with nobody watching reads.
	const noGate = said.unnamed
		? `No merge gate is named for ${change.repo.key} on this machine, so none ran.`
		: undefined;
	const noGateSaid = noGate ? ` ${noGate}` : "";
	const ungated = noGate ? { mergeGate: "none" } : {};

	const decision = await confirmWrite(
		ctx,
		`Merge ${change.label}`,
		cautioned(
			[
				`${GLYPH.target} ${change.label}`,
				method ? `   ${method}` : "   the repo's own merge policy",
				expectedHead
					? `   only if the head is still ${expectedHead}`
					: `   ${GLYPH.refused} unguarded: this merges whatever the head is now, including work pushed since you last looked`,
			].join("\n"),
			noGate,
		),
	);
	if (!decision.approved) return declined(decision, "Not merged.");
	const moved = await baseMovedWhileAsked(
		gating,
		"base" in said ? said.base : undefined,
		change,
	);
	if (moved !== undefined) return refuse(moved);

	// Every commit an agent writes names the model and pi, the merge's
	// own included (Joel, 2 December).
	const outcome = await authoring.merge(change, {
		...(method === undefined ? {} : { method }),
		...(expectedHead === undefined ? {} : { expectedHead }),
		trailer: coAuthorTrailer(ctx.model?.id ?? null),
	});

	// This used to say `merged` whatever came back, which is true on a backend
	// that merges when asked and a lie on one fronted by a queue, where the
	// change has been accepted for a batch that may still fail CI. The reader
	// of that sentence goes on to prune the branch and call the work done.
	if (outcome.kind === "enqueued") {
		// It lands when the queue reaches it, which is when it is said
		// landed. The queue has it either way, so a note that can't be
		// written is said after that, never in place of it.
		let unnoted = "";
		try {
			noteQueued(change, params.person);
		} catch (error) {
			unnoted = ` It couldn't be noted as queued here (${messageOf(error)}), so nothing here says when it lands: read the change to see.`;
		}
		return say(
			`${GLYPH.queued} ${change.label} enqueued${outcome.detail ? `: ${outcome.detail}` : ""}.${noGateSaid} It lands when the queue reaches it, and not at all if its checks fail, so do not prune the branch on the strength of this.${unnoted}`,
			{
				ok: true,
				merged: false,
				enqueued: true,
				...(unnoted === "" ? {} : { noted: false }),
				...ungated,
			},
		);
	}
	// Landing is the moment a change stops being in play, and nothing
	// used to say so, so the attachment outlived the change it named
	// and every later call still preferred it. A session that had
	// shipped eight changes carried eight of them, and each one
	// hijacked the calls whose subject is a repo rather than a change:
	// naming a checkout was answered with "the change in play is on
	// ...", once per pop, eight times over.
	//
	// Only here, and not for a change the queue has merely accepted.
	// That one lands when the queue reaches it and not at all if its
	// checks fail, which is exactly the state in which it is still
	// yours to watch.
	//
	// The change has merged by now, whatever the attachment's folder
	// allows: one that can't be let go is said after that, with what
	// to do, so the answer never reads as a merge that failed.
	let letGo = false;
	let stillAttached = "";
	try {
		letGo = await attachments().detach(change.label);
	} catch (error) {
		stillAttached = ` It is still attached here, since letting go of it failed (${messageOf(error)}): detach it, or later calls take it for the change in play.`;
	}
	const readBack = readAgain(bound);
	if (bus) {
		await sayMerged(
			bus,
			bound,
			change,
			params.person,
			outcome.commit,
			readBack,
		);
	}
	// The tool that ends a branch's work takes the branch away as it
	// does, rather than leave it for a sweep that reads no remote. After
	// the landing is said, so a slow remote holds only this answer.
	const ended = await endBranchOf(bound, change, await readBack, gating?.cwd);
	const endedSaid = ended ? ` ${ended.said}` : "";
	return say(
		`${GLYPH.lands} ${change.label} merged${outcome.commit ? ` at ${outcome.commit.slice(0, 12)}` : ""}.${noGateSaid}${endedSaid}${letGo ? " Detached, since it is no longer what you are working on." : ""}${stillAttached}`,
		{
			ok: true,
			merged: true,
			detached: letGo,
			...(stillAttached === "" ? {} : { stillAttached: true }),
			...(outcome.commit === undefined ? {} : { commit: outcome.commit }),
			...(ended === undefined
				? {}
				: { branchEnded: { remote: ended.remote, local: ended.local } }),
			...ungated,
		},
	);
}
