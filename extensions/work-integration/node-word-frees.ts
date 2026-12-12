/**
 * Whether the node's word, as it was asked for, may free a tree.
 *
 * What the node says of a session only keeps a tree, wherever the word
 * comes from: the worst a false one does is leave a tree standing. A
 * word that lets a claimed tree go is held to more, since whatever
 * answers in the node's place could then have work taken.
 *
 * It must be said by the reader the system's own profile holds, every
 * step of the way to it root's alone to change
 * (lib/internal/sandbox/system-program.ts). One found on the search
 * path isn't enough, though it lie in the machine's store: a folder on
 * that path may be a session's to write, and anyone the store's daemon
 * serves can add a path to the store.
 *
 * And it must be asked at sockets nothing but a node serves. Where the
 * machine lays worker sockets, those are every one its folder lists
 * and no other socket: the folder its owner's alone to write, each a
 * socket and no link. Where it lays none, each socket asked must lie
 * in the folder of this session's realm's node's socket or of home's,
 * that folder its owner's alone to write and each a socket and no
 * link, and only on Linux, whose fence gives a command an empty
 * runtime folder; nothing here shows another system's fence keeps a
 * command from serving a socket in a node's place, so there the word
 * only keeps.
 *
 * Any socket of that folder, not those two alone: a machine in two
 * realms runs a node for each there and the sweep asks both, so held
 * to two names its word was never sound. The folder is the bound.
 * Whoever could bind a second name in it could as well unlink and
 * bind the first, so the names kept nobody out. Not every socket
 * there need be asked, nor this session's own: a node frees only
 * what it watched leave, whichever others answer beside it.
 *
 * Anything else frees nothing, and the sweep's line says which.
 */

import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import {
	SOCKET_DISK,
	type SocketDisk,
	WORKER_SOCKET_FOLDER,
} from "../../lib/internal/fence/fence-worker-socket.ts";
import { systemProgram } from "../../lib/internal/sandbox/system-program.ts";

/** A worker socket's name, as the machine's folder lists one. */
const WORKER_SOCKET = /-worker\.sock$/;

/** How a node's word was asked for. */
export interface WordAsked {
	/** The system's own reader, where it was the one run at every socket. */
	reader: string | undefined;
	/** The sockets it was run at. */
	sockets: readonly string[];
	/**
	 * The sockets of this session's realm's node and of home's: a
	 * socket asked must lie in the folder of one of them.
	 */
	own?: readonly string[];
	/** The folder a machine lays worker sockets in. */
	folder?: string;
	/** What is read of the disk. */
	disk?: SocketDisk;
	/** The names a folder lists, or nothing where it can't be listed. */
	listed?: (folder: string) => readonly string[] | undefined;
	/** The system this runs on. */
	platform?: NodeJS.Platform;
}

/**
 * A folder's names: none where it isn't there, as on a machine that
 * lays no worker socket, and nothing where it is there and can't be
 * listed, which says nothing of what it holds.
 */
export function namesIn(folder: string): string[] | undefined {
	try {
		return readdirSync(folder);
	} catch (error) {
		const missing =
			error instanceof Error && "code" in error && error.code === "ENOENT";
		return missing ? [] : undefined;
	}
}

/**
 * The node's reader the system's own profile holds, its links followed,
 * or nothing where it holds none this account may run.
 */
export function nodesReader(): string | undefined {
	return systemProgram("mycelium");
}

/** Why a socket asked at is none a node alone serves, or nothing. */
function unsound(socket: string, disk: SocketDisk): string | undefined {
	const folder = dirname(socket);
	if (!(disk.real(folder) === folder && disk.keptByItsOwner(folder))) {
		return `${folder} isn't its owner's alone to write`;
	}
	return disk.isSocket(socket) && disk.real(socket) === socket
		? undefined
		: `${socket} isn't a socket`;
}

/** Why a word asked for so frees no tree, or nothing where it may. */
export function freesNothingFor(asked: WordAsked): string | undefined {
	const folder = asked.folder ?? WORKER_SOCKET_FOLDER;
	const disk = asked.disk ?? SOCKET_DISK;
	if (asked.reader === undefined) {
		return "the node's reader wasn't the one the system's own profile holds";
	}
	const names = (asked.listed ?? namesIn)(folder);
	if (names === undefined) {
		return `${folder} couldn't be listed, so which worker sockets the machine lays isn't known`;
	}
	const laid = names
		.filter((name) => WORKER_SOCKET.test(name))
		.map((name) => join(folder, name));
	const unasked = laid.find((socket) => !asked.sockets.includes(socket));
	if (unasked !== undefined) return `the node serving ${unasked} wasn't asked`;
	if (laid.length > 0) {
		const other = asked.sockets.find((socket) => !laid.includes(socket));
		if (other !== undefined) {
			return `${other} was asked, and it is no worker socket the machine laid`;
		}
	} else {
		if ((asked.platform ?? process.platform) !== "linux") {
			return "this machine lays no worker socket, and nothing shows its fence keeps a command from serving a socket in a node's place";
		}
		const folders = new Set((asked.own ?? []).map((socket) => dirname(socket)));
		const other = asked.sockets.find((socket) => !folders.has(dirname(socket)));
		if (other !== undefined && folders.size === 0) {
			return `${other} was asked, and this session names no node's socket of its own for it to lie beside`;
		}
		if (other !== undefined) {
			return `${other} was asked, and it lies outside ${[...folders].join(" and ")}, where this session's realm's node's socket and home's lie`;
		}
	}
	for (const socket of asked.sockets) {
		const why = unsound(socket, disk);
		if (why !== undefined) return why;
	}
	return undefined;
}
