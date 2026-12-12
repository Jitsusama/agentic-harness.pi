/**
 * What the agent fence keeps from every command, read from the
 * package's `data/fence-hidden.json`, so core's secret asks can hide the
 * same paths from a released command's bubblewrap from the one list
 * (5GLTPH and ISXEG8, 14 November).
 *
 * The home paths are private keys and tokens outside `~/.ssh`, emptied
 * inside: nix-offload's login to the lent builders, which ssh takes from
 * its file through the relay on this machine's loopback, so a command
 * holding it could run anything there, past the exemption's rules, and
 * its grant of a Mac run, a bearer key any run of the person's that holds
 * it may spend while it stands, at most two hours (80ECO2's
 * `mac-grant.sh`; ISXEG8's R-mac-grant-bearer-same-user, 1 December),
 * which is renamed into place, so, as with a history file below, only a
 * command started after a grant was written has it hidden, until the
 * grant moves into a folder of its own that nix-offload's home module
 * makes on every activation, hidden whole, which a rename inside can't
 * undo (80ECO2, by 1 December; the file's entry goes once it has); the
 * logins pi's own tools read in pi's process, outside the fence, which no
 * command needs (Google's, Slack's and Vault's, and Tuple's sign-in); the
 * person's own cloud login, which fenced gcloud never reads, since it is
 * pointed at an empty settings folder of its own and handed no token
 * (`NO_CLOUD_IN_THE_FENCE` in `../sandbox/sandbox.ts`); and the login keyring with what
 * systemd sealed for the person (its password, eero's session), which
 * Landlock already keeps from systemd's credential service, so no copy
 * leaves for an offline guess either (IDEGAT, 13 November); and a work
 * project's cells' state, where each basin's provider login lies, which
 * only the mycelium node's provider reads, outside every fence (ISXEG8
 * and S99IA2, 17 November); and the pi host's raw heap snapshots, each
 * holding every string its process held, its environment's secrets
 * among them, whose figures-only summaries beside that folder stay
 * readable for `scripts/host-memory.ts` (`host/service/heap-snapshot.ts`,
 * ISXEG8's R-host-heap-snapshot-readable, 28 November): named under
 * `~/.local/state`, since the list holds paths from the home folder and
 * nothing that reads it follows `XDG_STATE_HOME`, so a host whose state
 * lies elsewhere keeps them unhidden; and the default history files of the
 * person's shells (zsh's, the Mac Terminal's per-window sessions,
 * bash's and fish's) and of six consoles (Python, node, psql, mysql,
 * sqlite and irb), where a pasted token lingers and which no agent's
 * work reads (ISXEG8, 22 November); and what the person typed at his
 * portal's line and what he sought there, a file a realm in two
 * folders of the portal's state, hidden whole and made before a fence
 * (`foldersMadeFirst`), since the portal makes them at his first line,
 * outside every fence, and a folder made after a command began isn't
 * emptied in it. The rest of that state, where the portal was and its
 * buffers, holds nothing typed and stays to read (11 December). What
 * hiding them is for: a token pasted at that line is kept there as in
 * a shell's history, and nothing an agent does reads it; an honest
 * fenced command loses those two folders' reading and nothing else.
 * And the work a World tree held by hand, which the work package's
 * tree provider saves to files before the sweep frees the tree: a
 * tree's uncommitted work could be read where it lay while its tree
 * stood, and here it is gathered from every tree into one folder and
 * kept thirty days past its tree, a new file's pasted token with it,
 * so the folder is hidden whole and made before a fence as the
 * portal's two are (HBZALA's read, 11 December). The person and a run
 * outside the fence still read it, to bring that work back; a fenced
 * command finds the folder empty, and pi's read tool says what it is
 * (`readRoute` in `../sandbox/sandbox-files.ts`). The hide rests on
 * what that provider does, which nothing here checks: it names the
 * folder from the home folder whatever `XDG_STATE_HOME` says, writes
 * every byte of saved work inside it, with no staging beside it, and
 * never removes or renames the folder itself, since a folder made
 * again while a command runs is read in it. A session started before
 * this entry keeps reading the folder until it starts again. The
 * folder is made, empty, in every home with a `.local`, which that
 * provider and the disk's account read as nothing saved.
 * A history kept under another name
 * (a moved `HISTFILE`, `ZDOTDIR`, other consoles) is not hidden.
 * On both systems a history file missing as the command starts is not
 * hidden, though a Mac's rule could name it. A shell saving by copy
 * writes the whole history to a sibling file first (zsh's `.new`),
 * which no entry names. On Linux the hide binds `/dev/null` over the
 * file, which holds only while that file stays: once the person's
 * shell renames a new file over the old, as zsh, bash and fish can, a
 * fenced command still running reads the new one, and the census
 * calls it unfenced. Each is recorded with ISXEG8 (22 November), to
 * close by hiding history folders whole and naming missing paths.
 * A path ending in `/` is a folder, emptied
 * whole, and no fenced run may start inside it. In `~/.ssh` only what
 * names hosts and keys is kept: public keys, settings and known hosts.
 */

import { readFileSync } from "node:fs";

/** The list's file, at the package's root. */
export const FENCE_HIDDEN_FILE = new URL(
	"../../../data/fence-hidden.json",
	import.meta.url,
);

/** The one version of the file this code reads. */
const VERSION = 1;

/** What the file says. */
export interface FenceHidden {
	/** Paths from the home folder emptied inside; a trailing `/` is a folder. */
	readonly home: readonly string[];
	/** What in `~/.ssh` a command may read, every other file being emptied. */
	readonly sshKept: RegExp;
	/** npm's settings, from the home folder, read inside only as a copy. */
	readonly npmrc: string;
}

/**
 * The list, read and checked. A file this code can't read is a broken
 * install, so it throws rather than fencing with nothing hidden.
 */
export function readFenceHidden(text: string): FenceHidden {
	const said: unknown = JSON.parse(text);
	if (typeof said !== "object" || said === null) {
		throw new Error("fence-hidden.json holds no object");
	}
	const { version, home, sshKept, npmrc } = Object.fromEntries(
		Object.entries(said),
	);
	if (version !== VERSION) {
		throw new Error(
			`fence-hidden.json is version ${String(version)}, not ${VERSION}`,
		);
	}
	if (!isStrings(home) || !isStrings(sshKept) || typeof npmrc !== "string") {
		throw new Error("fence-hidden.json needs home, sshKept and npmrc");
	}
	return {
		home,
		sshKept: new RegExp(sshKept.map((source) => `(?:${source})`).join("|")),
		npmrc,
	};
}

function isStrings(value: unknown): value is string[] {
	return (
		Array.isArray(value) && value.every((entry) => typeof entry === "string")
	);
}

/** The list the fence keeps, from the package's file. */
export const FENCE_HIDDEN = readFenceHidden(
	readFileSync(FENCE_HIDDEN_FILE, "utf8"),
);
