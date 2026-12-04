/**
 * The room a round's reviewers run on, when the package config names
 * one: `sections.review.room`, `{ "machine": "<room>", "realm": "work" }`.
 * On a machine whose node reaches no room, `"through": "<machine>"`
 * beside them names one whose node does, asked by ssh.
 *
 * Only a change on one of the repositories a room keeps a checkout of
 * goes there, and only with its head commit known, since the room's
 * entry checks that commit out before its reviewer starts. A council
 * goes at its change's head; a stack round at its tip's, and only when
 * the tip's tree holds every member's head (`ask-stack.ts`), since that
 * one commit is all a room's reviewer reads. Either goes only with a
 * brief a room's start can carry. Anything else, and every round where
 * no room is named, runs here as before.
 * Read once a round, like the round's clocks.
 */

import type { ChangeRef } from "../../../lib/core/review/index.ts";
import { loadPackageConfig } from "../../../lib/internal/config/loader.ts";
import { packageRoot } from "../../../lib/internal/fence/installed-only.ts";
import { packageConfigPath } from "../../../lib/internal/paths.ts";
import { isRecord } from "../../../lib/internal/record.ts";
import {
	systemFolders,
	systemProgram,
} from "../../../lib/internal/sandbox/system-program.ts";
import { getSubagentDefaults } from "../../../lib/subagent/defaults.ts";
import type { RoomAsk } from "../../../lib/subagent/run-contract.ts";
import {
	MAX_ROOM_BRIEF_BYTES,
	ROOM_REPOS,
	THROUGH_HOST,
} from "../../../lib/subagent/runpi/room-launch.ts";
import { REVIEW_SLUG } from "../config.ts";
import { fencePacks } from "./ask-reviewer.ts";

/** Who keeps the repositories a room keeps a checkout of, on GitHub. */
const ROOM_OWNER = "github:Jitsusama/";

/** The realm a room is in, when the config names none. */
const DEFAULT_REALM = "work";

/** The node's own command, by name, as every other caller asks it. */
const MYCELIUM = "mycelium";

/**
 * The node's command, found only in the system's profile folders with
 * nothing on the way to it anyone's but root's, or nothing. The
 * supervisor runs it unfenced, as the person, and PATH holds folders a
 * fenced command may write, such as a tree's `.direnv/bin`, where one
 * could plant a `mycelium` of its own.
 */
export function myceliumAt(
	folders: readonly string[] = systemFolders(),
): string | undefined {
	return systemProgram(MYCELIUM, folders);
}

/** ssh, by name, where a room is asked through another machine. */
const SSH = "ssh";

/**
 * Where macOS keeps its own ssh, which only root writes; a Mac's
 * profiles hold one only where its configuration adds OpenSSH.
 */
const MAC_SYSTEM_FOLDER = "/usr/bin";

/**
 * ssh, found as the node's command is: only where nothing on the way
 * to it is anyone's but root's, since it too runs unfenced, as the
 * person.
 */
export function sshAt(
	folders: readonly string[] = [...systemFolders(), MAC_SYSTEM_FOLDER],
): string | undefined {
	return systemProgram(SSH, folders);
}

/**
 * Where this package's code lies, what the room's entry loads itself,
 * and what this session's reviewers load only here.
 */
export interface RoomHarness {
	readonly root: string;
	readonly entryLoads: readonly string[];
	readonly hereOnly?: readonly string[];
}

/**
 * This package's code, as a reviewer reading `folder` loads it: the
 * fence's extensions are the ones the room's entry loads itself, and
 * the session's registered defaults are this machine's, which a room
 * has no use for: outside packages register them for the model access
 * and credentials here, and the room's entry brings its own provider.
 */
export function roomHarness(folder: string): RoomHarness {
	const defaults = getSubagentDefaults();
	return {
		root: packageRoot(),
		entryLoads: fencePacks(folder),
		hereOnly: [...defaults.extensions, ...defaults.skills],
	};
}

/**
 * Whether a round's prompt fits the command line that starts a reviewer
 * on a room. One that doesn't keeps its round here, since a reviewer
 * asked on a room never runs here instead.
 */
export function briefFitsARoom(prompt: string): boolean {
	return Buffer.byteLength(prompt) <= MAX_ROOM_BRIEF_BYTES;
}

/** A room weighed for a round: the one it takes, or why it takes none. */
type RoomWeighed =
	| { readonly room: RoomAsk }
	| { readonly stays: string; readonly machine: string };

/**
 * The room this change's reviewers run on, and the code they read
 * there, or nothing when they run here.
 */
export async function roomFor(
	change: ChangeRef,
	head: string | undefined,
	harnessOf: () => RoomHarness,
	path: string = packageConfigPath(),
	mycelium: () => string | undefined = myceliumAt,
	ssh: () => string | undefined = sshAt,
): Promise<RoomAsk | undefined> {
	const weighed = await roomWeighed(
		{ change, head, harnessOf, fits: true },
		path,
		mycelium,
		ssh,
	);
	return weighed !== undefined && "room" in weighed ? weighed.room : undefined;
}

/**
 * What a round says when its config names a room and its reviewers run
 * here all the same, or nothing when it names none or they go there. A
 * round that stayed said nothing of it, so on 4 December nobody could
 * tell a round a room couldn't take from one never sent. `fits` is
 * whether its brief fits a room's start.
 */
export async function roomStays(
	change: ChangeRef,
	head: string | undefined,
	harnessOf: () => RoomHarness,
	fits: boolean,
	path: string = packageConfigPath(),
	mycelium: () => string | undefined = myceliumAt,
	ssh: () => string | undefined = sshAt,
): Promise<string | undefined> {
	const weighed = await roomWeighed(
		{ change, head, harnessOf, fits },
		path,
		mycelium,
		ssh,
	);
	if (weighed === undefined || "room" in weighed) return undefined;
	return `Its reviewers run here, not on ${weighed.machine}: ${weighed.stays}.`;
}

/** The room the config names, whether or not a round can take it. */
export async function roomNamedIn(
	path: string = packageConfigPath(),
): Promise<string | undefined> {
	return (await roomNamed(path))?.machine;
}

/** What a room is weighed for: the change, its head, its harness and brief. */
interface RoomRound {
	readonly change: ChangeRef;
	readonly head: string | undefined;
	readonly harnessOf: () => RoomHarness;
	readonly fits: boolean;
}

/** The room `round` takes, why it takes none, or nothing where none is named. */
async function roomWeighed(
	round: RoomRound,
	path: string,
	mycelium: () => string | undefined,
	ssh: () => string | undefined,
): Promise<RoomWeighed | undefined> {
	const named = await roomNamed(path);
	if (named === undefined) return undefined;
	const { machine } = named;
	const stays = (why: string): RoomWeighed => ({ stays: why, machine });
	const repo = roomRepo(round.change.repo.key);
	if (repo === undefined) {
		return stays(`a room keeps no checkout of ${round.change.repo.key}`);
	}
	if (round.head === undefined) return stays("its head commit isn't known");
	if (!round.fits) {
		return stays(
			`its brief is past the ${MAX_ROOM_BRIEF_BYTES} bytes a room's start carries`,
		);
	}
	const reach = reachOf(named.through, mycelium, ssh);
	if ("stays" in reach) return stays(reach.stays);
	const harness = harnessHere(round.harnessOf);
	if (harness === undefined) {
		return stays("the fence refuses this round's folder");
	}
	return {
		room: {
			place: {
				...reach,
				realm: named.realm,
				machine,
				harnessRoot: harness.root,
				entryLoads: harness.entryLoads,
				...(harness.hereOnly === undefined
					? {}
					: { hereOnly: harness.hereOnly }),
			},
			code: { repo, commit: round.head },
		},
	};
}

/**
 * How the room's node is asked: this machine's own mycelium, or, where
 * the config names a machine to ask through, ssh to it and that
 * machine's mycelium by name.
 */
function reachOf(
	through: unknown,
	mycelium: () => string | undefined,
	ssh: () => string | undefined,
): Pick<RoomAsk["place"], "mycelium" | "through"> | { stays: string } {
	if (through === undefined) {
		const command = mycelium();
		return command === undefined
			? { stays: "mycelium isn't in the system's own profile here" }
			: { mycelium: command };
	}
	if (typeof through !== "string" || !THROUGH_HOST.test(through)) {
		return { stays: 'its "through" names no host ssh can be given' };
	}
	const command = ssh();
	return command === undefined
		? {
				stays: `ssh isn't in the system's folders here, to ask through ${through}`,
			}
		: { mycelium: MYCELIUM, through: { ssh: command, host: through } };
}

/**
 * The harness a room's reviewers read, or nothing when the fence refuses
 * this round's folder, which the round itself then says as it starts.
 */
function harnessHere(harnessOf: () => RoomHarness): RoomHarness | undefined {
	try {
		return harnessOf();
	} catch {
		// The same refusal is thrown again where each reviewer starts.
		return undefined;
	}
}

/** The room's name for a repository it keeps, or nothing. */
function roomRepo(key: string): string | undefined {
	if (!key.startsWith(ROOM_OWNER)) return undefined;
	const name = key.slice(ROOM_OWNER.length);
	return ROOM_REPOS.has(name) ? name : undefined;
}

/** The room the config names, or nothing when it names none or misnames one. */
async function roomNamed(
	path: string,
): Promise<{ machine: string; realm: string; through?: unknown } | undefined> {
	const loaded = await loadPackageConfig(path);
	if (!loaded.ok) return undefined;
	const review = loaded.config.sections[REVIEW_SLUG];
	const room = isRecord(review) ? review.room : undefined;
	if (!isRecord(room)) return undefined;
	const { machine, realm } = room;
	if (typeof machine !== "string" || machine === "") return undefined;
	return {
		machine,
		realm: typeof realm === "string" && realm !== "" ? realm : DEFAULT_REALM,
		...(room.through === undefined ? {} : { through: room.through }),
	};
}
