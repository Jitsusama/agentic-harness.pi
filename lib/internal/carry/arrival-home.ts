/**
 * How a session's arrival on a worker ended, on its way home by its
 * node's outbox, and as home reads it. Not built yet: the cases of
 * `tests/lib/internal/carry/arrival-home.test.ts` say what it does.
 */

import { join } from "node:path";
import type { ArrivalLeft, ArrivalRecord } from "./arrival-record.ts";

/** How an arrival ended, as it goes home. */
export type ArrivalHome =
	| { readonly session: string; readonly at: string; readonly whole: true }
	| ArrivalLeft;

/** Where a worker puts how `session`'s arrival ended, to go home. */
export function arrivalHomeOf(scratch: string, session: string): string {
	return join(scratch, "handover", "outbox", `${session}.arrival.json`);
}

/** Puts how `session`'s arrival ended in its quest's outbox. */
export function sayArrivalHome(
	_scratch: string,
	_session: string,
	_arrival: Pick<ArrivalRecord, "at" | "whole" | "said">,
	_lacking: readonly string[],
): void {}

/** What a worker said home of an arrival, as this machine says it on. */
export type ArrivalSaid =
	| { readonly whole: true }
	| {
			readonly whole: false;
			readonly why: string;
			readonly lacking: readonly string[];
	  };

/** What looking for a worker's word of an arrival needs. */
export interface ArrivalAsked {
	readonly workspaces: string;
	readonly session: string;
	readonly to: string;
	readonly here: string;
	readonly now: number;
}

/** What the worker `to` said home of `session`'s arrival. */
export function arrivalSaidHome(_asked: ArrivalAsked): ArrivalSaid | undefined {
	return undefined;
}
