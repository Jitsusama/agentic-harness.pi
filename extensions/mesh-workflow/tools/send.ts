/**
 * mesh_send: where a message goes, what it may say, who hears it, and
 * what is refused, here or across into another realm.
 */

import { isRecord } from "../../../lib/internal/record.ts";
import { namedAtStart } from "../../../lib/mesh/address.ts";
import type { Crossed } from "../../../lib/mesh/flow.ts";
import {
	GONE_FOR_MS,
	type GoneElsewhere,
	goneSince,
} from "../../../lib/mesh/gone-elsewhere.ts";
import {
	ALL,
	groupNamed,
	groupsNamed,
	hears,
	homeOf,
	isJoinable,
	MACHINE,
	MOST_GROUP_CHARS,
	machineTakes,
	namesOrchestrator,
	needNamed,
	orchestratorNamed,
	personLeftOut,
	personNamed,
} from "../../../lib/mesh/group.ts";
import { lists, onQuestAbove } from "../../../lib/mesh/hub-from-use.ts";
import { isCurrent } from "../../../lib/mesh/lease.ts";
import type { Census } from "../../../lib/mesh/liveness.ts";
import {
	heading,
	type Message,
	reaches,
	senderIdentity,
	shortId,
} from "../../../lib/mesh/message.ts";
import type { Peer } from "../../../lib/mesh/peer.ts";
import { pivotTargets } from "../../../lib/mesh/pivot.ts";
import {
	MOST_GROUPS,
	type Presence,
	roomToJoin,
} from "../../../lib/mesh/presence.ts";
import { type Route, routeOf } from "../../../lib/mesh/routing.ts";
import { isAddress } from "../../../lib/mesh/steer-who.ts";
import { stoppedBy } from "../../../lib/mesh/stop.ts";
import {
	askedOf,
	askedWhole,
	idNamed,
	type Self,
	sentBy,
} from "../../../lib/mesh/thread.ts";
import { senderOf, stampedAt } from "../../../lib/mesh/transport.ts";
import { doneAlreadyRefusal } from "../../../lib/orchestration/done-acts.ts";
import {
	limitSaid,
	unaskedLimit,
} from "../../../lib/orchestration/unasked-limits.ts";
import { handsRefusal } from "../joels-hands.ts";
import { type Found, findAbove, orKept } from "./above.ts";
import { questionAsk } from "./ask.ts";
import {
	type Answer,
	answer,
	type Local,
	peers,
	peersAfresh,
} from "./local.ts";
import { needRead } from "./need.ts";
import { peersNamed, reach, unheardOf } from "./reach.ts";
import { capitalized, personRead } from "./said.ts";
import { stopsText } from "./stop.ts";

/** What mesh_send hands back beside its words. */
export interface SendDetails {
	readonly sent: boolean;
	/** The homes it was not written to, of peers that stopped this one. */
	readonly refused?: readonly string[];
	/** Where the mesh sent it, and why, when the sender named no group. */
	readonly routed?: Route;
	readonly message?: Message;
	/**
	 * The peers it goes to that name an address, by the first each names;
	 * one naming none is counted in the note, not here.
	 */
	readonly reached?: readonly string[];
	/** The peers it was addressed to whose sessions have ended. */
	readonly gone?: readonly string[];
	/** What crossed into another realm, as the node sent it. */
	readonly crossed?: Crossed;
	/** Why the node refused a crossing, as it said it. */
	readonly crossRefused?: { readonly code: string; readonly why: string };
}

/**
 * Why a question is not put to these groups, with the way out that
 * fits: the `peers` it named beside them alone, or one it names.
 */
function askedWholeText(
	groups: readonly string[],
	peers: readonly string[],
): string {
	const said = groups.join(", ");
	const out =
		peers.length > 0
			? `Leave ${said} out and it asks ${peers.join(", ")} alone.`
			: "Put it to the peer that must answer, by its address, or to `need` with `about` saying what it is about, which finds the one live cell that works on it.";
	return `a question starts a turn in every peer it reaches, and ${said} ${groups.length === 1 ? "is a group" : "are groups"}, so each member would spend one to learn whether it was theirs to answer. ${out} An fyi, a finding or a hold still goes to a group.`;
}

/**
 * The hold a send ends on the person's word, or why it ends none: only
 * another peer's hold can be, since this peer ends its own itself.
 */
function endedOnWord(
	at: Local,
	asked: boolean | undefined,
	re: string | undefined,
): { hold?: Message; why?: string } {
	if (!asked) return {};
	const hold = re ? at.transport.read(re) : undefined;
	if (hold?.intent !== "hold") {
		return {
			why: `${re ? `[${re.slice(re.lastIndexOf("-") + 1)}]` : "what it answers"} is no other peer's hold, so endsHold was left out`,
		};
	}
	// This peer's own hold is its to end, with no word to confirm.
	if (sentBy(hold, { addresses: at.peer.addresses, ...senderIdentity() })) {
		return {};
	}
	return { hold };
}

/** Why a note on this peer's own hold went answering nothing. */
function keptSaid(kept: Message): string {
	const id = shortId(kept);
	return `[${id}] is this peer's own hold, and answering it ends it for every peer it parked, so re was left out and it still holds: to end it, answer it with endsHold true; to change what it holds, replace [${id}] with supersedes`;
}

/**
 * This peer's own hold that a send answers without saying it ends it.
 * Answering its own hold ends it for every peer it parked, so that is
 * done only when the send says so with endsHold: on 12 November a
 * holder's note that a small push was fine during its hold answered it
 * with re, and ended it in the middle of the person's calls.
 */
function ownHoldKept(
	at: Local,
	named: string | undefined,
	ends: boolean | undefined,
	self: Self,
): Message | undefined {
	if (ends || named === undefined) return undefined;
	const answered = at.transport.read(named);
	return answered?.intent === "hold" && sentBy(answered, self)
		? answered
		: undefined;
}

/**
 * The intent a send goes with, and why when it is not the one asked: a
 * hold that answers a hold goes as an fyi. Answering this peer's own
 * hold ends it, so sent as a hold the end would put everyone off again
 * for two hours; and an answer to another peer's hold is news for its
 * sender, where a hold would park everyone it reached. Twice on 7
 * November an end of 85PKB2's went as a hold, and sessions woken hours
 * later answered it as one to park on. A hold that replaces this peer's
 * own (supersedes) stays one, since that is how a hold changes its words.
 */
export function answeringIntent(
	asked: Message["intent"],
	answered: Message | undefined,
	self: { readonly addresses: readonly string[]; readonly pid: number },
	replacing: Message | undefined,
): { intent: Message["intent"]; why?: string } {
	if (asked !== "hold" || answered?.intent !== "hold" || replacing) {
		return { intent: asked };
	}
	const id = shortId(answered);
	return {
		intent: "fyi",
		why: sentBy(answered, self)
			? `it answers [${id}], this peer's own hold, so it went as an fyi rather than a new hold; to hold on in other words, replace [${id}] with supersedes`
			: `it answers [${id}], another peer's hold, so it went as an fyi: a hold would park everyone it reached; send a hold of this peer's own without re`,
	};
}

/**
 * Whether these groups reach the orchestrator above the sender's quest,
 * by any address its presence goes by, in any letters: a group named is
 * always upper case, and a presence may list its address otherwise. A
 * presence lists what addresses it likes, so every one that lists the
 * orchestrator's counts, not the first: a check that fails closed counts
 * a question to an impostor's other address too, where taking the first
 * would let an impostor that sorts early hide the real one's.
 */
function toOrchestrator(
	named: readonly string[],
	orchestratedBy: string | undefined,
	present: readonly Presence[],
): boolean {
	if (orchestratedBy === undefined) return false;
	const addresses = [
		orchestratedBy,
		...present
			.filter((one) => lists(one, orchestratedBy))
			.flatMap((one) => one.addresses),
	];
	return addresses.some((address) =>
		named.includes(homeOf(address.toUpperCase())),
	);
}

/**
 * Whether these groups reach this peer's hub from use by an address:
 * found afresh when the send named no `orchestrator` to find it by, so
 * a question for the person's hands is counted the same way whichever
 * it was sent by, kept hub or none. A find that can't be finished, with
 * no answer from the node, can't say the address isn't the hub's, so it
 * counts as reaching it and the check is made rather than skipped,
 * whether the send's own `orchestrator` asked for it or this did. A
 * send naming no address that a live cell on a quest above this peer's
 * holds can't reach its hub, which is only ever found there, so it
 * waits on no find: a question to a peer's owner by address, the
 * common case, then costs no second census and no wait on the node.
 */
async function toHubByAddress(
	at: Local,
	asked: Found | undefined,
	named: readonly string[],
	present: readonly Presence[],
): Promise<boolean> {
	const byAddress = named.some((group) => group.startsWith(homeOf("")));
	if (!byAddress || at.peer.orchestratedBy !== undefined) return false;
	if (asked !== undefined) return !asked.settled;
	const self = present.find((one) => one.session === at.peer.session);
	if (
		self !== undefined &&
		!present.some(
			(one) =>
				onQuestAbove(self, one) &&
				one.addresses.some((address) =>
					named.includes(homeOf(address.toUpperCase())),
				),
		)
	) {
		return false;
	}
	const found = await findAbove(at);
	if (!found.settled) return true;
	return (
		"address" in found.above &&
		toOrchestrator(named, found.above.address, present)
	);
}

/** Whether the mesh's own routing, not the sender, picked the groups. */
function routedWide(
	routed: Route | undefined,
	aimed: readonly string[] | undefined,
	chosen: readonly string[],
): boolean {
	return routed !== undefined && aimed === undefined && chosen.length === 0;
}

/** What mesh_send is asked. */
export interface SendParams {
	readonly to?: string;
	readonly intent: Message["intent"];
	readonly text: string;
	readonly re?: string;
	readonly supersedes?: string;
	readonly endsHold?: boolean;
	readonly realm?: string;
	/** What a need named in `to` is about; its text, when left out. */
	readonly about?: string;
}

/**
 * Why a send may not answer `re`, when it names a message that crossed
 * from another realm: nothing said here reaches back there, so an answer
 * would be written where nobody who asked could read it.
 */
function crossedAnswerRefused(
	at: Local,
	re: string | undefined,
): Answer | undefined {
	const asked = re ? at.transport.read(re) : undefined;
	if (!asked?.fromRealm) return undefined;
	return answer(
		`Not sent: [${shortId(asked)}] crossed from the ${asked.fromRealm} realm, and nothing said on the mesh reaches back there, so it can't be answered. If it needs an answer, tell the person in your reply.`,
		{ sent: false } satisfies SendDetails,
	);
}

/**
 * Send into another realm through the machine's node, which alone may
 * carry it, and only along a flow it was told of. Refused here when no
 * flow goes there, and otherwise refused by the node as it says, never
 * dropped without a word. Nothing is written into this realm's mesh.
 */
export async function sendAcross(
	at: Local,
	params: SendParams,
): Promise<Answer> {
	const realm = params.realm?.trim() ?? "";
	// Read before the flows, so `need` never crosses as a peer called
	// NEED: a need is found among this realm's cells alone.
	if (needNamed(params.to ?? "").asked) {
		return answer(
			"Not sent: a need is found among this realm's cells, so it can't cross into another. Name the peers there by address.",
			{ sent: false } satisfies SendDetails,
		);
	}
	const flows = (await at.flows?.()) ?? [];
	if (!flows.includes(realm) || !at.cross) {
		return answer(
			`Not sent: this realm's node has no flow to ${realm}, so nothing sent here reaches it. ${flowsText(flows)}`,
			{ sent: false, refused: [realm] } satisfies SendDetails,
		);
	}
	const to = groupsNamed(params.to ?? "");
	if (to.length === 0) {
		return answer(
			`Not sent: a message to the ${realm} realm goes to peers there by address, and the mesh can't pick them from here. Name them with to.`,
			{ sent: false } satisfies SendDetails,
		);
	}
	const re = params.re ? (messageNamed(at, params.re) ?? params.re) : undefined;
	const refused = crossedAnswerRefused(at, re);
	if (refused) return refused;
	const sent = await at.cross({
		realm,
		from: at.peer.signature,
		to,
		intent: params.intent,
		text: params.text,
		...(re ? { re } : {}),
	});
	if (!sent.ok) {
		return answer(`Not sent: the node refused it (${sent.code}): ${sent.why}`, {
			sent: false,
			crossRefused: { code: sent.code, why: sent.why },
		} satisfies SendDetails);
	}
	const { crossed } = sent;
	const left = [
		params.supersedes ? "supersedes" : "",
		params.endsHold ? "endsHold" : "",
	].filter(Boolean);
	const notes = [
		`It went to the ${realm} realm through this machine's node, and no copy is kept here.`,
		crossed.intent === "question"
			? "Nothing there can answer it on the mesh, so wait on no answer."
			: "",
		left.length > 0
			? `${left.join(" and ")} can't cross, so ${left.length === 1 ? "it was" : "they were"} left out.`
			: "",
	].filter(Boolean);
	return answer(
		`Sent to the ${realm} realm as ${crossed.from}: [${shortId(crossed)}] ${crossed.intent} to ${crossed.to.join(", ")}: ${crossed.text}\n${notes.join(" ")}`,
		{ sent: true, crossed } satisfies SendDetails,
	);
}

/** Which realms this one may send to, as a refusal says it. */
function flowsText(flows: readonly string[]): string {
	return flows.length === 0
		? "Its node lets it send to no other realm."
		: `Its node lets it send to ${flows.join(" and ")}: pass that as realm, with the peers there by address.`;
}

/**
 * The id a message was named by, as written: looked for among the last
 * hours' first, since that is where nearly every answer's question is,
 * and in the whole week only when not found there.
 */
function messageNamed(at: Local, written: string): string | undefined {
	return (
		idNamed(written, at.transport.recentIds()) ??
		idNamed(written, at.transport.ids())
	);
}

/**
 * The messages a send names that this machine's folder lacks and the
 * session's own log holds, each named whole or by its last part where
 * exactly one in the log is. A session carried here was asked on the
 * machine it left, whose folder stayed there: its answer named a
 * message nothing here held, so it answered nothing and the question
 * stayed open at its asker. The log is read only where the folder
 * lacks what was named.
 */
function heldElsewhere(at: Local, params: SendParams): Message[] {
	const lacking = [params.re, params.supersedes].filter(
		(written): written is string =>
			written !== undefined && messageNamed(at, written) === undefined,
	);
	if (lacking.length === 0) return [];
	const logged = at.logged?.() ?? [];
	// One handed over twice, as a glance and then in full, is one message.
	const ids = [...new Set(logged.map((one) => one.id))];
	return lacking.flatMap((written) => {
		const id = idNamed(written, ids);
		const one = logged.find((held) => held.id === id);
		return one ? [one] : [];
	});
}

/**
 * This peer's surroundings, reading `elsewhere` as though the folder
 * held them too, so a send judges such a message as it does one read
 * here: whose it is, whether it is a hold, and where its answer goes.
 * Only the send reads so. What follows it (`sent`) reads the folder
 * alone, so this peer takes no wait on a hold it answers from here.
 */
function alsoHolding(at: Local, elsewhere: readonly Message[]): Local {
	const { transport } = at;
	return {
		...at,
		transport: {
			...transport,
			recentIds: () => [
				...transport.recentIds(),
				...elsewhere.map((one) => one.id),
			],
			read: (id) =>
				transport.read(id) ?? elsewhere.find((one) => one.id === id),
		},
	};
}

export async function send(here: Local, params: SendParams): Promise<Answer> {
	const elsewhere = heldElsewhere(here, params);
	const at = elsewhere.length === 0 ? here : alsoHolding(here, elsewhere);
	const self = { addresses: at.peer.addresses, ...senderIdentity() };
	const reNamed = params.re ? messageNamed(at, params.re) : undefined;
	// Left without re, a holder's note about its own hold leaves it held.
	const kept = ownHoldKept(at, reNamed, params.endsHold, self);
	const answersNamed = kept ? undefined : reNamed;
	const crossedAnswer = crossedAnswerRefused(at, answersNamed);
	if (crossedAnswer) return crossedAnswer;

	const supersedes = params.supersedes
		? messageNamed(at, params.supersedes)
		: undefined;
	const replaced = supersedes ? at.transport.read(supersedes) : undefined;
	// A send is not refused for a field that doesn't hold: that is left
	// out and said, and the message goes on without it.
	const ownReplaced = replaced && sentBy(replaced, self) ? replaced : undefined;
	const intent = answeringIntent(
		params.intent,
		kept ?? (answersNamed ? at.transport.read(answersNamed) : undefined),
		self,
		ownReplaced,
	);
	// An orchestrator's order to its sessions, as a pivot or a question,
	// says whose limit it puts on a verdict (lib/orchestration/unasked-limits.ts).
	// An unsourced one is said to its sender and the order goes: refused
	// whole, a pivot carrying the person's own rule cost a turn he watched.
	const limits =
		at.peer.orchestrates !== undefined &&
		(params.intent === "pivot" || intent.intent === "question")
			? unaskedLimit(params.text)
			: undefined;
	const ended = endedOnWord(at, params.endsHold, answersNamed);
	const needed = await needRead(at, params);
	if ("refused" in needed) return needed.refused;
	// Only a send naming the word asks who is above, since a quest with
	// no mark finds its hub from use over the node. A send can wait for
	// the node, so it finds the hub afresh rather than reading the one
	// this peer keeps, which may be minutes old, unless the node gives it
	// no answer in time. `person` reaches the steward, or reads as
	// `orchestrator` while no steward is set, so it is read first. The
	// steward's own session tells the person in its reply, so the word
	// reaches nobody from it rather than its orchestrator.
	const steward = at.peer.stewardedBy;
	const stewarding = at.peer.stewards !== undefined;
	const rest = stewarding ? personLeftOut(needed.to) : needed.to;
	if (rest === undefined) {
		return answer(
			"Not sent: your quest is the person's steward, so `person` names nobody past you. Tell the person in your reply.",
			{ sent: false } satisfies SendDetails,
		);
	}
	const written = personNamed(rest, steward);
	const asksPerson = written !== rest;
	const fresh = namesOrchestrator(written) ? await findAbove(at) : undefined;
	if (fresh?.settled === true) at.nodeAnswered?.();
	const found = fresh === undefined ? undefined : orKept(fresh, at.keptHub);
	const above = found?.above;
	const orchestrator =
		above === undefined
			? at.peer.orchestratedBy
			: "address" in above
				? above.address
				: undefined;
	const named = groupsNamed(orchestratorNamed(written, orchestrator).to);
	const unnamed = named.filter((group) => groupNamed(group) === undefined);
	const nobody =
		above !== undefined && "none" in above ? above.none : undefined;
	// Meant for one recipient that is not there, with nothing that can be
	// a group beside it: routed by rule, it would land in a group that
	// may have nobody listening.
	if (nobody !== undefined && named.every((group) => unnamed.includes(group))) {
		return answer(
			`Not sent: ${nobody}. Tell the person in your reply, or name the peers it is for by address.`,
			{ sent: false } satisfies SendDetails,
		);
	}
	const said = [
		rest !== needed.to
			? "`person` was left out, since your quest is the person's steward: tell the person in your reply"
			: "",
		steward !== undefined && written !== rest
			? personRead(
					steward,
					intent.intent === "question" &&
						params.re === undefined &&
						params.supersedes === undefined,
					at.onARoom === true,
				)
			: "",
		nobody !== undefined
			? `${nobody}, so \`orchestrator\` reached nobody and was left out`
			: "",
		above !== undefined && "by" in above && above.by === "use"
			? found?.kept === true
				? `\`orchestrator\` was read as ${above.address}, the hub from use this peer last found: the node gave no answer it could use in time to find it afresh, and as only an address it grants nothing an orchestrator's mark does`
				: `\`orchestrator\` was read as ${above.address}, this peer's hub from use: its quest has no orchestrator, and of the live cells on the quests above it, it talks with that one most, and as only an address it grants nothing an orchestrator's mark does`
			: "",
		params.re && !answersNamed
			? `no message has the id ${params.re}, so it answers nothing`
			: "",
		params.supersedes && !replaced
			? `no message has the id ${params.supersedes}, so it replaces nothing`
			: "",
		replaced && !ownReplaced
			? `${params.supersedes} was sent by ${replaced.from}, and only a message's sender may replace it, so it replaces nothing`
			: "",
		...elsewhere
			.filter((one) => one.id === answersNamed || one === ownReplaced)
			.map(
				(one) =>
					`[${shortId(one)}] isn't held on this machine, so it went with that id for the machine that holds it to match`,
			),
		unnamed.length > 0
			? `${unnamed.join(", ")} cannot be a group, so it was left out`
			: "",
		ended.why ?? "",
		kept ? keptSaid(kept) : "",
		intent.why ?? "",
	].filter(Boolean);
	const notes: string[] = [
		...(limits === undefined ? [] : [`It ${limitSaid(limits, "sent")}`]),
		...(needed.note ? [needed.note] : []),
		...(said.length > 0
			? [
					`${capitalized(said.join("; "))}. mesh_read shows each message's id in brackets.`,
				]
			: []),
	];
	// An answer that names nowhere goes back to whoever asked: routed by
	// what it says, a live check's PONG went to #all on 2026-10-25 and
	// never reached the peer waiting on it.
	const asker = answersNamed ? at.transport.read(answersNamed) : undefined;
	// Read once, and afresh for an address it may be written to that
	// no presence names: everything below decides by this one list.
	const standing = await censusFor(at, [
		...named,
		...(ownReplaced?.to ?? []),
		...(ended.hold?.to ?? []),
		...(asker && named.length === 0 ? [homeOf(asker.from)] : []),
	]);
	const everyone = standing.present;
	let pivotTo: readonly string[] = [];
	if (params.intent === "pivot") {
		// Read the mark now: an orchestration undone since this session
		// last looked sends nothing.
		at.peer.refresh();
		const pivot = pivotTargets(
			at.peer.orchestrates,
			named.filter((group) => !unnamed.includes(group)),
			everyone,
		);
		if ("refused" in pivot) {
			return answer(`Not sent: ${pivot.refused}.`, {
				sent: false,
			} satisfies SendDetails);
		}
		pivotTo = pivot.to;
	}
	// A question for the person's hands, put to the orchestrator that
	// takes it to him, counts his acts first (joels-hands.ts). One sent
	// to the hub by its address rather than the word counts the same,
	// kept hub or none, so the hub is found for it.
	const forHisHands =
		intent.intent === "question" &&
		(toOrchestrator(named, orchestrator, everyone) ||
			toOrchestrator(named, steward, everyone) ||
			(await toHubByAddress(at, found, named, everyone)));
	const hands = forHisHands ? handsRefusal(params.text) : undefined;
	if (hands !== undefined) {
		return answer(`Not sent: ${hands}`, {
			sent: false,
		} satisfies SendDetails);
	}
	// And an act it asks of him that its record shows done already is
	// refused, as the 19:24 ask on 16 November should have been
	// (lib/orchestration/done-acts.ts). Only a record saying done refuses.
	const done =
		forHisHands && at.doneProbes
			? await doneAlreadyRefusal(params.text, at.doneProbes, Date.now())
			: undefined;
	if (done !== undefined) {
		return answer(`Not sent: ${done}`, {
			sent: false,
		} satisfies SendDetails);
	}
	// The person is asked to confirm a hold's end only once nothing else
	// refuses the send, so his yes is never spent on one that won't go.
	if (ended.hold) {
		const refused = at.confirmEnd
			? await at.confirmEnd(ended.hold, params.text)
			: "nobody here can confirm it is the person's word.";
		if (refused !== undefined) {
			return answer(`Not sent: ${refused}`, {
				sent: false,
			} satisfies SendDetails);
		}
	}
	// A replacement goes wherever what it replaces went, so it reaches
	// everyone who heard that, beside whoever it is now sent to.
	const chosen = [
		...new Set([
			...(ownReplaced?.to ?? []),
			// An end goes wherever the hold went, to everyone it parked.
			...(ended.hold?.to ?? []),
			...named.filter((group) => !unnamed.includes(group)),
			...pivotTo,
		]),
	];
	// A message that opens by naming peers is for them: sent to a group
	// they share, every other member would read it to learn it was not.
	// An answer is left where it was sent, since the group its question
	// went to sees by it that the question is answered, and a replacement
	// must reach everyone who heard what it replaces.
	// A pivot goes where it was checked to go, never narrowed to peers
	// named at its start, who may be outside the orchestration.
	const meant =
		params.re === undefined &&
		ownReplaced === undefined &&
		params.intent !== "pivot"
			? namedAtStart(params.text, at.peer.session, everyone).map(homeOf)
			: [];
	// Who asked what a proposal answered, when this reply goes to them too.
	let proposalAsker: string | undefined;
	if (
		chosen.length === 0 &&
		asker &&
		!sentBy(asker, self) &&
		named.length === 0
	) {
		chosen.push(homeOf(asker.from));
		// A reply under a proposal answers the question it was proposed for
		// when this peer was asked it, so it goes to that asker too, who
		// would otherwise never hear it; never across a realm, where an
		// answer is refused.
		const proposedFor =
			asker.proposes && asker.re ? at.transport.read(asker.re) : undefined;
		if (
			proposedFor?.intent === "question" &&
			proposedFor.fromRealm === undefined &&
			!sentBy(proposedFor, self) &&
			proposedFor.from !== asker.from &&
			askedOf(proposedFor, () => at.peer.addresses)
		) {
			proposalAsker = homeOf(proposedFor.from);
			chosen.push(proposalAsker);
		}
	}
	const aimed =
		meant.length > 0 && !sameGroups(chosen, meant) ? meant : undefined;
	if (aimed) {
		notes.push(
			`It opens by naming ${aimed.map((home) => home.slice(1)).join(", ")}, so it goes to ${aimed.length === 1 ? "that peer" : "those peers"} alone${chosen.length > 0 ? ` rather than ${chosen.join(", ")}` : ""}; open it another way to send it to a group.`,
		);
	}
	const routed =
		chosen.length > 0 || aimed
			? undefined
			: await routeOf(
					{ intent: intent.intent, text: params.text },
					at.peer,
					everyone,
					at.route,
				);
	if (routed) {
		notes.push(
			`It named no group, so it goes to ${routed.to.join(", ")}: ${routed.why}. Name the groups with to to send elsewhere.`,
		);
	}
	// A stop is absolute: a peer that stopped this one is not written to
	// at its home, however the send was meant. It is the one send the
	// mesh refuses, since it is the receiver's to make.
	const stops = stoppedBy(at.peer, everyone);
	const stoppedAt = (group: string) =>
		stops.filter(({ stopper }) =>
			stopper.addresses.map(homeOf).includes(group),
		);
	const meantFor = aimed ?? routed?.to ?? chosen;
	// The machine's group takes only holds and the answers that end them
	// (group.ts). What routing sent there goes to this peer's own work's
	// groups instead; what the sender named there is left out, and with
	// nowhere else to go is refused with where to send it.
	const machineRefused =
		meantFor.includes(ALL) && !machineTakes(intent.intent, asker);
	const ownWork = at.peer.scopes;
	const wanted = !machineRefused
		? meantFor
		: routed && !aimed && chosen.length === 0
			? [...ownWork]
			: meantFor.filter((group) => group !== ALL);
	const instead =
		ownWork.length > 0
			? `this peer's work's ${ownWork.length === 1 ? "group" : "groups"}, ${ownWork.join(", ")}, or to the peers it is for by address`
			: "the peers it is for by address, or a group they share";
	const machineText = `${MACHINE} takes only holds and the answers that end them, since every session on the machine hears it, those on other work too. Send it to ${instead}.`;
	if (machineRefused && wanted.length === 0) {
		// Without re a holder's note is no end, so say why it went.
		const why = kept ? `${capitalized(keptSaid(kept))}. ` : "";
		return answer(`Not sent: ${why}${machineText}`, {
			sent: false,
			refused: [ALL],
		} satisfies SendDetails);
	}
	if (machineRefused) {
		notes.push(
			routedWide(routed, aimed, chosen)
				? `Routing judged it for ${MACHINE}, but ${MACHINE} takes only holds and the answers that end them, so it goes to ${wanted.join(", ")}.`
				: `Not written to ${MACHINE}: ${machineText}`,
		);
	}
	// A question starts a turn in each peer it asks, and a member of a
	// named group is asked whoever else it names: put to a group of
	// seven on 11 December, one woke each of them to say it was not
	// theirs. The refusal's worth is those turns; the way out is said,
	// with what the send had found by then. A question under a hold
	// goes where the hold went, and one put right where it went.
	const held = kept ?? asker;
	const whole = askedWhole(intent.intent, wanted, [
		...(held?.intent === "hold" ? held.to : []),
		...(ownReplaced?.intent === "question" ? ownReplaced.to : []),
	]);
	if (whole.length > 0) {
		const peers = wanted
			.filter((group) => group.startsWith("@"))
			.map((home) => home.slice(1));
		return answer(
			[`Not sent: ${askedWholeText(whole, peers)}`, ...notes].join(" "),
			{ sent: false, refused: [...whole] } satisfies SendDetails,
		);
	}
	const barred = wanted.filter((group) => stoppedAt(group).length > 0);
	const unbarred = wanted.filter((group) => !barred.includes(group));
	const barredText = () =>
		stopsText(
			stops.filter(({ stopper }) =>
				barred.some((group) => stopper.addresses.map(homeOf).includes(group)),
			),
			" Only it can lift that; until it does, leave it be.",
		);
	if (unbarred.length === 0) {
		return answer(`Not sent: ${barredText()}`, {
			sent: false,
			refused: barred,
		} satisfies SendDetails);
	}
	if (barred.length > 0) {
		notes.push(`Not written to ${barred.join(", ")}: ${barredText()}`);
	}
	// Written to an address nobody here goes by, a message is read by
	// nobody: on 2026-11-01 a methuselah session's findings for sessions
	// in the work realm sat unread while it waited on them.
	// Whoever wrote what this answers goes by its address here, presence
	// or none, as the machine's crossing holds do.
	// An asker that lived on a linked machine and has gone leaves no
	// presence behind, so it isn't known by its asking: what is written
	// to it is read by nobody (KP0L6A, 3 December).
	const askerGone = asker ? goneAsker(at, asker, unbarred, standing) : [];
	// An answer read by nobody doesn't count as the question handed, so its
	// last asking is still to come once its asker is back (round 000002 on
	// #2790, A).
	if (asker && askerGone.length > 0) at.refused?.(asker.id);
	const known = [
		...(asker && askerGone.length === 0 ? [homeOf(asker.from)] : []),
		...(proposalAsker ? [proposalAsker] : []),
	];
	if (askerGone.length > 0 && askerGone.length === unbarred.length) {
		return answer(`Not sent: ${goneText(askerGone)}`, {
			sent: false,
			refused: askerGone.map(({ to }) => to),
		} satisfies SendDetails);
	}
	if (askerGone.length > 0) {
		notes.push(
			`Not written to ${askerGone.map(({ to }) => to).join(", ")}: ${goneText(askerGone)}`,
		);
	}
	const nowhere = unheardOf(
		unbarred.filter((group) => !askerGone.some(({ to }) => to === group)),
		standing,
		known,
	);
	// An address with no presence at this instant that this mesh heard
	// from lately is written to.
	const lately = knownLately(at, nowhere, Date.now());
	const unheard = nowhere.filter((group) => !lately.includes(group));
	// No peer can join a group longer than one may run, nor any part of
	// it, so what is written there would be read by nobody, ever.
	const tooLong = unbarred.filter(
		(group) => group.startsWith("#") && group !== ALL && !isJoinable(group),
	);
	const tooLongText = `${tooLong.join(", ")} ${tooLong.length === 1 ? "runs" : "each run"} longer than the ${MOST_GROUP_CHARS} characters a group may, so no peer can join it to read what is said there. Name a shorter group.`;
	if (tooLong.length > 0 && tooLong.length === unbarred.length) {
		return answer(`Not sent: ${tooLongText}`, {
			sent: false,
			refused: tooLong,
		} satisfies SendDetails);
	}
	if (tooLong.length > 0) {
		notes.push(`Not written to ${tooLong.join(", ")}: ${tooLongText}`);
	}
	const to = unbarred.filter(
		(group) =>
			!unheard.includes(group) &&
			!tooLong.includes(group) &&
			!askerGone.some(({ to: gone }) => gone === group),
	);
	const flows = unheard.length > 0 ? ((await at.flows?.()) ?? []) : [];
	if (to.length === 0) {
		const why = [
			...(unheard.length > 0 ? [unheardText(unheard, flows)] : []),
			...(tooLong.length > 0 ? [tooLongText] : []),
			...(askerGone.length > 0 ? [goneText(askerGone)] : []),
		];
		return answer(`Not sent: ${why.join(" And ")}`, {
			sent: false,
			refused: [...unheard, ...tooLong, ...askerGone.map(({ to }) => to)],
		} satisfies SendDetails);
	}
	if (unheard.length > 0) {
		notes.push(
			`Not written to ${unheard.join(", ")}: ${unheardText(unheard, flows)}`,
		);
	}
	// Only peers still there count as in a group: one whose every other
	// member has ended is one nobody hears this in until someone joins.
	const empty = to.filter(
		(group) =>
			group.startsWith("#") &&
			group !== ALL &&
			!anyoneElseIn(group, everyone, at.peer),
	);
	if (empty.length > 0) {
		notes.push(
			`Nobody else is in ${empty.join(", ")} yet; mesh_read shows it to whoever joins within the week it is kept.`,
		);
	}
	// Only news answers by default: a question of its own asks, and a
	// hold puts off, so neither is taken for the answer it was not.
	const asked =
		params.re === undefined &&
		supersedes === undefined &&
		(intent.intent === "fyi" || intent.intent === "finding")
			? questionTaken(at, to)
			: undefined;
	// What the sender named, not what was left of it: news named for two
	// seats is told to two, though one was stopped, gone or refused.
	const toldToSeveral = (aimed ?? chosen).length > 1;
	const taken = toldToSeveral ? undefined : asked;
	const re = answersNamed ?? taken?.id;
	if (taken) {
		notes.push(
			`It answers [${shortId(taken)}], the question this peer took up; name re to say it answers another.`,
		);
	} else if (asked) {
		notes.push(
			`It answers no question, since it was named for more than one place; send it with re [${shortId(asked)}] if it answers the question this peer took up.`,
		);
	}
	// A question to the person opens an ask, whose record rides on the
	// message for every face that shows what waits on the person. One
	// that answers or replaces another message opens none, and neither
	// does one whose carrier to the person was left out of where it
	// goes: the word alone asks nobody (#2891's round, F21).
	const carrier = steward ?? orchestrator;
	const asking =
		asksPerson &&
		carrier !== undefined &&
		to.includes(homeOf(carrier)) &&
		intent.intent === "question" &&
		re === undefined &&
		supersedes === undefined
			? questionAsk(at, params.text)
			: undefined;
	if (asking !== undefined && "unfit" in asking) {
		notes.push(
			`It carries no record of the ask, since ${asking.unfit}; its words go as they are.`,
		);
	}
	const message = at.transport.send({
		from: at.peer.signature,
		to,
		intent: intent.intent,
		text: params.text,
		...senderIdentity(),
		...(asking !== undefined && "omni" in asking ? { omni: asking.omni } : {}),
		...(re ? { re } : {}),
		...(supersedes ? { supersedes } : {}),
		...(ended.hold && re === ended.hold.id ? { endsHold: true as const } : {}),
	});
	at.sent(message);
	// A peer reads what it writes to: overnight Skynet listened to one
	// channel while it spoke in others, so an objection there went unheard.
	const notHeard = to.filter(
		(group) =>
			group.startsWith("#") && group !== ALL && !hears(at.peer.groups, group),
	);
	const reading = notHeard.filter((group) => at.peer.join(group));
	// A part joined for one recipient lets this peer hear another (a
	// send to #a/b and #a), so whether it hears is asked again after.
	const unread = notHeard.filter(
		(group) => !reading.includes(group) && !hears(at.peer.groups, group),
	);
	const {
		notes: reachNotes,
		reached,
		gone,
	} = reach(
		message,
		standing,
		at.peer,
		at.transport.read,
		at.presences.refusal,
		known,
		lately,
	);
	notes.unshift(...reachNotes);
	const glancing = stops.filter(({ stopper }) => reaches(message, stopper, -1));
	if (glancing.length > 0) {
		// A stopper says its addresses as it likes, and this opens a line.
		const who = peersNamed(
			glancing.map(({ stopper }) => stopper.addresses.find(isAddress)),
		);
		notes.push(
			`${who} stopped this peer, so it sees this as one line and no more.`,
		);
	}
	if (reading.length > 0) {
		notes.push(
			`This peer is in ${reading.join(", ")} now, so it hears the answers.`,
		);
	}
	if (unread.length > 0) {
		notes.push(unreadNote(unread, at.peer.setAside));
	}
	if (message.intent === "hold") {
		notes.push(
			`It holds for two hours at most: answer [${shortId(message)}] with endsHold, or replace it, when it is over, so whoever waits on it carries on.`,
		);
	}
	const answered = re ? at.transport.read(re) : undefined;
	if (message.endsHold && answered) {
		notes.push(
			`It ends [${shortId(answered)}] on the person's word, and every peer waiting on it gets a turn to carry on.`,
		);
	} else if (
		params.endsHold &&
		answered?.intent === "hold" &&
		sentBy(answered, self)
	) {
		notes.push(
			`It ends [${shortId(answered)}], this peer's own hold, and every peer waiting on it gets a turn to carry on.`,
		);
	} else if (
		answered?.intent === "hold" &&
		!elsewhere.includes(answered) &&
		!sentBy(answered, { addresses: at.peer.addresses, ...senderIdentity() })
	) {
		notes.push(
			`This peer waits on [${shortId(answered)}] now, and gets a turn to carry on when it ends.`,
		);
	}
	return answer(
		`Sent as ${message.from}: ${heading(message)}.\n${notes.join(" ")}`,
		{
			sent: true,
			message,
			reached,
			gone,
			...(routed ? { routed } : {}),
			...(barred.length > 0 ? { refused: barred } : {}),
		} satisfies SendDetails,
	);
}

/**
 * The question a message answers when its sender did not say: the one
 * question this peer took up in a turn that was asked by a peer it
 * goes to, or in a group it goes to. An answer that names nothing
 * reads to the asker as news, and to every other peer as no answer at
 * all, so each of them goes on to answer it too.
 *
 * Its caller takes it only for a message its sender named for one place
 * at most. News sent to seven seats, the asker of an unrelated question
 * among them, was taken for that question's answer, and the question
 * read as answered when it wasn't (Z3U3FS, 495708c0, 6 December): what
 * is named for several is told to them, and answers a question only
 * where `re` names it.
 *
 * A peer the question was also put to is not its group: news to that
 * peer alone never reaches the asker, so it answers nothing.
 */
function questionTaken(at: Local, to: readonly string[]): Message | undefined {
	const now = Date.now();
	const meant = (at.board.of(at.peer.session)?.leases ?? [])
		.filter((lease) => lease.kind === "answer" && isCurrent(lease, now))
		.map((lease) => at.transport.read(lease.subject))
		.filter(
			(asked): asked is Message =>
				asked !== undefined &&
				(to.includes(homeOf(asked.from)) ||
					asked.to.some(
						(group) => group.startsWith("#") && to.includes(group),
					)),
		);
	return meant.length === 1 ? meant[0] : undefined;
}

/**
 * Why a sender isn't in the groups it sent to and couldn't join, so it
 * knows it won't hear the answers there: it is in the most groups a peer
 * may be in. A group too long to join is never written to (see send).
 */
function unreadNote(unread: readonly string[], setAside: readonly string[]) {
	return `This peer couldn't join every group it sent to, so it won't hear the answers there (${unread.join(", ")}: this peer is in ${MOST_GROUPS} groups, the most a peer may be in, so ${roomToJoin(setAside)}).`;
}

/** How long ago an address may last have spoken and still be written to with no presence. */
const SPOKE_LATELY_MS = 60 * 60 * 1000;

/**
 * How far ahead of this machine's clock a message may be stamped and
 * still count as speech: one stamped further ahead, by a clock gone
 * wrong or on purpose, would speak for its address for as long as it
 * was ahead.
 */
const SPOKE_AHEAD_MS = 60 * 1000;

/**
 * How many more times a send reads the presence folder for an address
 * no presence names, where a node keeps the folder: with the wait
 * before each (`blinkWait`), a little over a second of waiting in all.
 */
const BLINK_LOOKS = 4;

/**
 * Every peer, for a send that may be written to `addressed`. A node
 * that keeps the presence folder takes a file away and makes it again
 * while its session lives (7 December: seats on a loaded room were
 * refused sends to hubs listed in the same minute), so there the
 * folder is read again, afresh, while one of them is named by no
 * presence and has said nothing here lately. Where the folder is the
 * sessions' own it is read once.
 */
export async function censusFor(
	at: Pick<
		Local,
		"presences" | "heldAsk" | "transport" | "goneElsewhere" | "blinkWait"
	>,
	addressed: readonly string[],
): Promise<Census> {
	let standing = await peers(at);
	const wait = at.blinkWait;
	if (wait === undefined) return standing;
	const blinked = (census: Census): boolean => {
		const nowhere = unheardOf(addressed, census);
		const lately = knownLately(at, nowhere, Date.now());
		return nowhere.some((home) => !lately.includes(home));
	};
	for (let look = 0; look < BLINK_LOOKS && blinked(standing); look++) {
		await wait();
		standing = await peersAfresh(at);
	}
	return standing;
}

/**
 * `answered` as the tool's error where it says nothing was sent: read
 * as a plain answer, a seat went on as though its line had gone.
 */
export function unsentIsAnError(answered: Answer): Answer {
	const details: unknown = answered.details;
	return isRecord(details) && details.sent === false
		? { ...answered, isError: true }
		: answered;
}

/** How many of an address's latest messages are read to find one of its own. */
const MOST_READ_FOR_SPEECH = 8;

/**
 * The homes among `unnamed`, which no presence names now, that are
 * known here all the same: an address that sent one of the latest
 * messages this mesh holds within the hour, unless the node has kept
 * its session as gone since then for {@link GONE_FOR_MS}. One that
 * never spoke, or spoke longer ago, is left to the refusal: a quest
 * above this peer's whose session is gone for good is better said as
 * nobody than waited on.
 *
 * Only a message said in this realm by that address counts: one that
 * crossed in from another realm lies here under its sender's address,
 * and what is written to it here is read by nobody, which is what the
 * refusal is for (2026-11-01). So the few messages whose ids name such
 * an address are read, newest first, and one that doesn't read, names
 * another sender or crossed in is passed over.
 *
 * The node's record that a session went is read with the grace a
 * hearer gives it: a node told that a presence ended keeps it as gone
 * from that moment, and a presence that blinks is told so each time.
 *
 * A presence file can be missing for a moment while its session lives.
 * On 7 December a room's node removed a hub's file and made it again
 * every few seconds (43 of 2,442 reads, 10 ms apart, found none), and
 * each send its seats made in a gap was refused as to an address nobody
 * goes by, the hub's own messages lying beside them. What is written to
 * such an address is read once its peer shows again, as an answer to a
 * sender with no presence is.
 */
function knownLately(
	at: Pick<Local, "transport" | "goneElsewhere">,
	unnamed: readonly string[],
	now: number,
): string[] {
	if (unnamed.length === 0) return [];
	// The ids that name each of them as sender within the hour.
	const named = new Map<string, [number, string][]>();
	for (const id of at.transport.recentIds()) {
		const from = senderOf(id);
		const when = stampedAt(id);
		if (from === undefined || when === undefined) continue;
		if (when > now + SPOKE_AHEAD_MS || now - when > SPOKE_LATELY_MS) continue;
		const home = homeOf(from);
		if (!unnamed.includes(home)) continue;
		named.set(home, [...(named.get(home) ?? []), [when, id]]);
	}
	return unnamed.filter((home) => {
		const when = (named.get(home) ?? [])
			.sort(([a], [b]) => b - a)
			.slice(0, MOST_READ_FOR_SPEECH)
			.find(([, id]) => {
				const said = at.transport.read(id);
				return (
					said !== undefined &&
					homeOf(said.from) === home &&
					said.fromRealm === undefined
				);
			})?.[0];
		if (when === undefined) return false;
		const gone = at.goneElsewhere?.(home.slice(1));
		return gone === undefined || gone.at <= when || now - gone.at < GONE_FOR_MS;
	});
}

/** An asker's address a send names, and the session there that has gone. */
interface AskerGone {
	readonly to: string;
	readonly gone: GoneElsewhere;
}

/**
 * The asker's address, when the send names it and it went by a session
 * on a linked machine that has gone: no presence here holds it, live or
 * ended, and the node let it go after the asker spoke and has kept it
 * gone for two minutes. An asker that spoke since is another session on
 * the address, its presence not yet here, so it is answered as before,
 * as one whose time can't be read is. So is one the node was told went
 * a moment ago: a presence that blinks is told gone each time, and a
 * plain send to it is written in that very gap (our own council on the
 * send, 7 December). And so is one that spoke in this realm since the
 * node let it go: an answer goes wherever a plain send to the same
 * address goes.
 */
function goneAsker(
	at: Local,
	asker: Message,
	unbarred: readonly string[],
	standing: Census,
): AskerGone[] {
	const to = homeOf(asker.from);
	if (!unbarred.includes(to)) return [];
	if (unheardOf([to], standing).length === 0) return [];
	const gone = at.goneElsewhere?.(asker.from);
	if (!gone || !goneSince(gone, asker.at)) return [];
	return knownLately(at, [to], Date.now()).length > 0 ? [] : [{ to, gone }];
}

/** Why a send leaves out an asker that has gone from a linked machine. */
function goneText(gone: readonly AskerGone[]): string {
	return gone
		.map(
			({ to, gone: { machine } }) =>
				`no session answers to ${to.slice(1)} now: it was told from ${machine}, which no longer tells of it, so what is written to it is read by nobody. Send what matters to a live peer.`,
		)
		.join(" ");
}

/** Why a send leaves out the addresses no session here goes by. */
function unheardText(
	unheard: readonly string[],
	flows: readonly string[] = [],
): string {
	const names = unheard.map((group) => group.slice(1)).join(" or ");
	const elsewhere =
		flows.length > 0
			? `. This realm's node lets it send to ${flows.join(" and ")}: if it is meant for a session there, send it again with realm set to that realm.`
			: "; tell the person in your reply what it was for if it is meant for another realm.";
	return `no session in this realm goes by ${names}, there or ended. Realms are kept apart, so a session in another realm can't be reached from here, and a mistyped address reaches nobody. mesh_groups lists who is here${elsewhere}`;
}

function anyoneElseIn(
	group: string,
	everyone: readonly Presence[],
	peer: Peer,
): boolean {
	return everyone.some(
		(one) => one.session !== peer.session && hears(one.groups, group),
	);
}

/** Whether two lists name the same groups, in any order. */
function sameGroups(one: readonly string[], other: readonly string[]): boolean {
	return (
		one.length === other.length && one.every((group) => other.includes(group))
	);
}
