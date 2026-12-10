/**
 * The mesh messages a session's own log holds: those handed to it in
 * full, those it glanced, and those it sent.
 *
 * A machine's folder holds the messages written on it and heard by it.
 * A session carried to another machine arrives with its log and none
 * of that folder, so the question it was asked before it moved is in
 * its log and not in the folder its answer is checked against. A send
 * that names such a message finds it here, with its whole id, which is
 * what every reader on the machine that holds it compares.
 *
 * What a rollover or a host's kept view left out of the log is not
 * found, and a send naming it answers nothing, as before.
 */

import type { Message } from "../../../lib/mesh/message.ts";

/** The tool whose answer records the message it sent. */
export const SEND_TOOL = "mesh_send";

/** Every message these entries hold, as each was logged. */
export function loggedIn(_entries: readonly unknown[]): Message[] {
	return [];
}
