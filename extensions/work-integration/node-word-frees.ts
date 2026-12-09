/**
 * Whether the node's word, as it was asked for, may free a tree.
 *
 * What the node says of a session only keeps a tree, wherever the word
 * comes from: the worst a false one does is leave a tree standing. A
 * word that lets a claimed tree go is held to more, since whatever
 * answers in the node's place could then have work taken. It must be
 * said by a reader the machine's store holds, which no session's
 * account writes, and asked at sockets the machine laid: every worker
 * socket the machine's folder for them lists, that folder its owner's
 * alone to write, or, for a realm with none, the node's own socket.
 * Anything else frees nothing, and the sweep's line says which.
 */

import { readdirSync, realpathSync, statSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import {
	SOCKET_DISK,
	type SocketDisk,
	WORKER_SOCKET_FOLDER,
} from "../../lib/internal/fence/fence-worker-socket.ts";

/** Where the machine's store keeps what it built, which nothing rewrites. */
const STORE = "/nix/store/";

/** A worker socket's name, as the machine's folder lists one. */
const WORKER_SOCKET = /-worker\.sock$/;

/** How a node's word was asked for. */
export interface WordAsked {
	/** The reader that was run, its links followed, where one was found. */
	reader: string | undefined;
	/** The sockets it was run at. */
	sockets: readonly string[];
	/** The folder a machine lays worker sockets in. */
	folder?: string;
	/** What is read of the disk. */
	disk?: SocketDisk;
	/** The names a folder lists, none where it can't be listed. */
	listed?: (folder: string) => readonly string[];
}

/** A folder's names, or none where it isn't there or can't be listed. */
function namesIn(folder: string): string[] {
	try {
		return readdirSync(folder);
	} catch {
		// A machine that lays no such folder lays no worker socket.
		return [];
	}
}

/**
 * The node's reader as this process would find it, its links followed,
 * or nothing where no folder it searches holds one.
 */
export function nodesReader(
	env: NodeJS.ProcessEnv = process.env,
): string | undefined {
	for (const folder of (env.PATH ?? "").split(delimiter)) {
		if (folder === "") continue;
		try {
			const real = realpathSync(join(folder, "mycelium"));
			if (statSync(real).isFile()) return real;
		} catch {
			// Not in this folder: the next is searched, as a shell does.
		}
	}
	return undefined;
}

/** Why a word asked for so frees no tree, or nothing where it may. */
export function freesNothingFor(asked: WordAsked): string | undefined {
	const folder = asked.folder ?? WORKER_SOCKET_FOLDER;
	const disk = asked.disk ?? SOCKET_DISK;
	if (asked.reader === undefined || !asked.reader.startsWith(STORE)) {
		return "the node's reader isn't a program the machine's store holds";
	}
	const unasked = (asked.listed ?? namesIn)(folder)
		.filter((name) => WORKER_SOCKET.test(name))
		.find((name) => !asked.sockets.includes(join(folder, name)));
	if (unasked !== undefined) {
		return `the node serving ${join(folder, unasked)} wasn't asked`;
	}
	for (const socket of asked.sockets) {
		const laid = dirname(socket) === folder;
		if (
			laid &&
			!(disk.real(folder) === folder && disk.keptByItsOwner(folder))
		) {
			return `${folder} isn't its owner's alone to write`;
		}
		if (!disk.isSocket(socket) || (laid && disk.real(socket) !== socket)) {
			return `${socket} isn't a socket`;
		}
	}
	return undefined;
}
