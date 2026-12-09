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

import type { SocketDisk } from "../../lib/internal/fence/fence-worker-socket.ts";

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

/** A stub: no reader is found. */
export function nodesReader(
	_env: NodeJS.ProcessEnv = process.env,
): string | undefined {
	return undefined;
}

/** A stub: every word asked for may free. */
export function freesNothingFor(_asked: WordAsked): string | undefined {
	return undefined;
}
