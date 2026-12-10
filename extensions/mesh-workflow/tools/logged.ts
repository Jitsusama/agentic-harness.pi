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

import { isRecord } from "../../../lib/internal/record.ts";
import { type Message, messageFrom } from "../../../lib/mesh/message.ts";
import { GLANCE, NOTED } from "../delivery.ts";

/** The tool whose answer records the message it sent. */
export const SEND_TOOL = "mesh_send";

/** What one entry holds: a delivery's messages, a glance or a send. */
function heldBy(entry: unknown): unknown[] {
	if (!isRecord(entry)) return [];
	if (entry.type === "custom_message" && entry.customType === NOTED) {
		const messages = isRecord(entry.details) ? entry.details.messages : [];
		return Array.isArray(messages) ? messages : [];
	}
	if (entry.type === "custom" && entry.customType === GLANCE) {
		return isRecord(entry.data) ? [entry.data.message] : [];
	}
	const answer = entry.type === "message" ? entry.message : undefined;
	if (
		!isRecord(answer) ||
		answer.role !== "toolResult" ||
		answer.toolName !== SEND_TOOL
	) {
		return [];
	}
	return isRecord(answer.details) ? [answer.details.message] : [];
}

/** Every message these entries hold, as each was logged. */
export function loggedIn(entries: readonly unknown[]): Message[] {
	return entries
		.flatMap(heldBy)
		.map(messageFrom)
		.filter((one): one is Message => one !== undefined);
}
