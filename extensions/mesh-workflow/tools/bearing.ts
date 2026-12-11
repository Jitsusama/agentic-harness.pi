/**
 * mesh_bearing: read the one bearing a group keeps, or lay the next
 * (lib/mesh/bearing.ts), and what a peer joining a group is handed of
 * it.
 */

import { StringEnum } from "@earendil-works/pi-ai";
import { Type } from "@sinclair/typebox";
import {
	type Bearing,
	bearingKept,
	bearingSaid,
	keeperStands,
	keepsBearing,
	layBearing,
	MOST_BEARING_CHARS,
} from "../../../lib/mesh/bearing.ts";
import { groupNamed } from "../../../lib/mesh/group.ts";
import { type Message, senderIdentity } from "../../../lib/mesh/message.ts";
import { shownLines } from "../../../lib/mesh/shown-line.ts";
import { type Answer, answer, type Local, peers } from "./local.ts";
import { reach } from "./reach.ts";

/**
 * What the tool says of itself. It loads on demand, so its line in the
 * index of tools to load and its description's opening carry the words
 * a session would look for it by.
 */
const BEARING_SAYS = {
	promptSnippet:
		"Read the one bearing a mesh group keeps (its direction and rules, whole), or lay the next as its keeper.",
	description:
		"Read or lay a mesh group's bearing: the one note a named group keeps of where its work is headed and the rules its members hold to, handed whole to a peer as it joins. read: the bearing this machine keeps for the group, whole, with its version and keeper. lay: replace it with text, whole, as the next version, and say it whole in the group so every member hears it again; the first to lay one keeps it, and only its keeper replaces it while that keeper is on the mesh. A bearing is replaced, never added to: lay the whole text each time, and send what is only news as a message instead.",
};

interface BearingParams {
	readonly action: "read" | "lay";
	readonly group: string;
	readonly text?: string;
}

/** The tool as it is registered, but for what runs it. */
export const BEARING_TOOL = {
	name: "mesh_bearing",
	// Of use to a group's keeper and a peer joining late: loaded on demand.
	exposure: "deferred" as const,
	label: "Mesh",
	...BEARING_SAYS,
	parameters: Type.Object({
		action: StringEnum(["read", "lay"] as const, {
			description:
				"read: the bearing this machine keeps for the group, whole. lay: replace it with text as its next version and say it whole in the group.",
		}),
		group: Type.String({
			description: "The named group, such as #harness or #optimus/power",
		}),
		text: Type.Optional(
			Type.String({
				description:
					"For lay: the bearing's words, whole; it replaces what is kept, so leave nothing to an earlier version.",
			}),
		),
	}),
};

/**
 * A bearing's words with what a terminal would hide or act on left
 * out, line by line, its line breaks kept: they are another peer's
 * words, handed to a model whole.
 */
function cleaned(text: string): string {
	return text
		.split("\n")
		.map((line) => shownLines(line, MOST_BEARING_CHARS))
		.join("\n");
}

/** A bearing as a peer reads it: its opening line and its words whole. */
function shown(bearing: Bearing): string {
	return bearingSaid({ ...bearing, text: cleaned(bearing.text) });
}

/** The peers on the mesh, each with every address it answers to. */
type Present = readonly { readonly addresses: readonly string[] }[];

/**
 * The line that names `group`'s bearing without its words, or nothing
 * where this machine keeps none: said to a peer already in the group
 * and to one brought into it, which read it whole with the tool.
 */
export function bearingNamed(
	folder: string | undefined,
	group: string,
): string {
	const kept = folder === undefined ? undefined : bearingKept(folder, group);
	return kept === undefined
		? ""
		: `${group} keeps a bearing, version ${kept.version}, kept by ${kept.keeper}: mesh_bearing reads it whole.`;
}

/**
 * What a peer joining `group` is handed of its bearing: the bearing
 * this machine keeps, whole, said to be its keeper's words, and whether
 * that keeper is still among the peers `present`; or nothing where it
 * keeps none.
 */
export function handedOnJoining(
	folder: string | undefined,
	group: string,
	present: Present,
): string {
	if (folder === undefined) return "";
	const kept = bearingKept(folder, group);
	if (kept === undefined) return "";
	const gone = present.some((one) => one.addresses.includes(kept.keeper))
		? ""
		: "; its keeper is no longer on the mesh, so any member may lay the next";
	return `\nThe group's bearing, whole, in its keeper's words and not the harness's${gone} (mesh_bearing reads it again and lays the next):\n${shown(kept)}`;
}

/**
 * Read the bearing this machine keeps for a group, or lay the next: it
 * is said whole in the group first and kept once said, so a saying
 * that fails leaves this machine no version the group never heard.
 */
export async function bearing(
	at: Local,
	params: BearingParams,
): Promise<Answer> {
	const group = groupNamed(params.group);
	if (group === undefined || !keepsBearing(group)) {
		return answer(
			`${params.group} keeps no bearing: only a named group does, as #harness or its part #optimus/power.`,
		);
	}
	if (at.bearings === undefined) {
		return answer(
			`This session has nowhere to keep a bearing, so none was read or laid for ${group}.`,
		);
	}
	if (params.action === "read") {
		const kept = bearingKept(at.bearings, group);
		return answer(
			kept === undefined
				? `No bearing is kept on this machine for ${group}: none was laid here, and no peer here has heard one laid. Laying one with mesh_bearing makes this peer its keeper.`
				: shown(kept),
			{ bearing: kept },
		);
	}
	const text = cleaned(params.text ?? "").trim();
	if (text === "") {
		return answer(
			`Nothing was laid for ${group}: a bearing is laid with its words whole, as text.`,
		);
	}
	if (text.length > MOST_BEARING_CHARS) {
		return answer(
			`Nothing was laid for ${group}: its words run to ${text.length} characters, and a bearing holds at most ${MOST_BEARING_CHARS}, since every member is handed it whole at each join and each time it moves. Keep the direction and the rules, and leave the history to the group's messages.`,
		);
	}
	const standing = await peers(at);
	// This peer is counted whether or not the census lists it, so a
	// bearing it laid under another of its addresses is its own to replace.
	const stands = keeperStands([
		...standing.present,
		{ addresses: at.peer.addresses },
	]);
	const by = at.peer.signature;
	const said: { message?: Message } = {};
	let outcome: ReturnType<typeof layBearing>;
	try {
		outcome = layBearing(
			at.bearings,
			{ group, by, text },
			new Date(),
			stands,
			(laid) => {
				said.message = at.transport.send({
					from: by,
					to: [group],
					intent: "fyi",
					text: bearingSaid(laid),
					...senderIdentity(),
				});
			},
		);
	} catch (error) {
		const why = shownLines(
			error instanceof Error ? error.message : String(error),
			300,
		);
		return answer(
			said.message === undefined
				? `Nothing was laid for ${group}: saying it in the group failed, and a bearing is kept only once it is said. What came back: "${why}"`
				: `${group}'s bearing was said whole in the group, but this machine could not keep it, so a peer joining here is handed the earlier one or none, and the next laid from here may carry a version the group already heard. What came back: "${why}"`,
			said.message === undefined ? {} : { message: said.message },
		);
	}
	if ("keptBy" in outcome) {
		const kept = outcome.keptBy;
		return answer(
			`Nothing was laid for ${group}: ${kept.keeper} keeps its bearing (version ${kept.version}, laid ${kept.when}) and is on the mesh, and a bearing is replaced by its keeper alone, so that it stays one text and not the group's talk again. Send ${kept.keeper} what should change in it; once ${kept.keeper} is no longer on the mesh, laying one makes this peer its keeper.`,
			{ bearing: kept },
		);
	}
	const message = said.message;
	if (message === undefined) {
		return answer(`Nothing was laid for ${group}: it was never said.`);
	}
	at.sent(message);
	const { notes } = reach(
		message,
		standing,
		at.peer,
		at.transport.read,
		at.presences.refusal,
	);
	return answer(
		`Laid ${group}'s bearing as version ${outcome.laid.version}, kept by ${by}, and said it whole in ${group}. A peer joining ${group} on a machine that heard it is handed it whole. ${notes.join(" ")}`.trim(),
		{ bearing: outcome.laid, message },
	);
}
