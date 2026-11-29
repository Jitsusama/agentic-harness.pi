/** Control dispatch delegates session semantics to the engine, never pi replicas. */
import { withSession } from "../../lib/core/session/index.ts";
import { type ControlRequest, parseControl } from "./protocol.ts";

/** Engine boundary for validated operations; transport owns no AgentSession. */
export interface ControlBackend {
	readonly identity: NonNullable<ControlRequest["expectedHost"]>;
	execute(request: ControlRequest): Promise<unknown>;
}

/** A correlated reply, with no incoming payload or internal exception in errors. */
export type ControlReply =
	| { v: 1; id: string; ok: true; result: unknown }
	| {
			v: 1;
			id: string | null;
			ok: false;
			error: { code: string; message: string };
	  };

/** Marks an error whose message was written for the requester, by code. */
const SAID_TO_REQUESTER = Symbol("host refusal said to the requester");

/**
 * A refusal the host means its requester to read, such as the rollout
 * gate's, which names the pis to reload: its message is said as it
 * stands, under `code`. Anything else thrown stays in the journal, since
 * an exception can carry what no requester should see.
 */
export function hostRefusal(code: string, message: string): Error {
	const error = new Error(message);
	Object.defineProperty(error, SAID_TO_REQUESTER, { value: code });
	return error;
}

/** The code of a refusal meant for the requester, or nothing. */
function refusalCode(error: unknown): string | undefined {
	if (!(error instanceof Error)) return undefined;
	const code: unknown = Reflect.get(error, SAID_TO_REQUESTER);
	return typeof code === "string" ? code : undefined;
}

/**
 * Who sent a control request, as it named itself (`by`), for the journal.
 * Only this user's processes can reach the socket, and node reads no
 * peer's credentials, so the name is the caller's unchecked word: the
 * journal says so, and keeps it to one plain line: a control character,
 * a format character (a bidi override or isolate among them, which would
 * show the line's words in another order) or a line or paragraph
 * separator reads as a space.
 */
export function askedBy(by: string | undefined): string {
	return by === undefined
		? "a control request that didn't say who sent it"
		: `what named itself ${by.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ")} over the control socket`;
}

/** A host's identity, as a request names the one it expects. */
export type HostIdentity = ControlBackend["identity"];

/** Whether a request's expected host is this one, by key and owner. */
export function sameHost(
	expected: HostIdentity,
	actual: HostIdentity,
): boolean {
	return (
		expected.key === actual.key &&
		expected.owner.pid === actual.owner.pid &&
		expected.owner.startedAt === actual.owner.startedAt &&
		expected.owner.bootId === actual.owner.bootId &&
		expected.owner.startTicks === actual.owner.startTicks
	);
}

/** The reply to a request that expected another host, or this one before a restart. */
export function staleHost(id: string): ControlReply {
	return {
		v: 1,
		id,
		ok: false,
		error: {
			code: "stale_host",
			message: "Host identity changed; refresh discovery",
		},
	};
}

/** Validate before invoking the engine and bind targeted calls to their session. */
export async function dispatchControl(
	value: unknown,
	backend: ControlBackend,
	report?: (error: unknown) => void,
): Promise<ControlReply> {
	let request: ControlRequest;
	try {
		request = parseControl(value);
	} catch {
		return {
			v: 1,
			id: null,
			ok: false,
			error: {
				code: "invalid_request",
				message: "Invalid host control request",
			},
		};
	}
	if (
		request.expectedHost &&
		!sameHost(request.expectedHost, backend.identity)
	) {
		return staleHost(request.id);
	}
	try {
		const result =
			"sessionId" in request
				? await withSession(request.sessionId, () => backend.execute(request))
				: await backend.execute(request);
		// JSON drops an undefined field, and a reply without result is
		// invalid, so a backend that answers nothing still answers null.
		return { v: 1, id: request.id, ok: true, result: result ?? null };
	} catch (error) {
		return failedReply(request.id, error, report);
	}
}

/**
 * The reply to request `id` that failed with `error`: a refusal meant for
 * the requester as it stands, anything else as a failure to look up in
 * the journal, where `report` writes it.
 */
export function failedReply(
	id: string,
	error: unknown,
	report?: (error: unknown) => void,
): ControlReply {
	report?.(error);
	const code = refusalCode(error);
	if (code !== undefined && error instanceof Error)
		return { v: 1, id, ok: false, error: { code, message: error.message } };
	return {
		v: 1,
		id,
		ok: false,
		error: {
			code: "operation_failed",
			message: "Host operation failed; inspect the host journal",
		},
	};
}
