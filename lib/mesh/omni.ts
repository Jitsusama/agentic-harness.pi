/**
 * What a harness says beside a message's own fields: its `omni`.
 *
 * A mycelium node carries one field of a harness's own on a message, an
 * object named `omni`, and reads nothing in it: a name there that the
 * mesh reads at a message's top (`intent`, `re`, `endsHold`,
 * `proposes`) steers, answers and ends nothing. A worker machine's
 * node refuses a message whole whose `omni` isn't an object, takes
 * more than 8 KiB as the node writes it, or nests more than eight
 * deep, itself counted (mycelium's `src/mesh.rs`, `omni`, read at its
 * main 6d7ed695). The main machine judges no bound and a file there
 * keeps every field, so a record that passed from home would be
 * refused whole from a room (KP0L6A, da609449).
 *
 * So the bounds are held here on every machine, before a message is
 * sent: what is refused is the `omni`, with why, never the message
 * sent short of what its text counts on. The key is never written
 * empty or null.
 *
 * The bytes are counted as `JSON.stringify` writes the value in
 * UTF-8, which is how the node's own writer counts it for text,
 * whole numbers, true, false and null. A number with a fraction or an
 * exponent may be written a byte or two apart by the node, so a
 * record at the very bound could still be refused there: what rides
 * here is text and whole numbers.
 */

import { isRecord } from "../internal/record.ts";

/** The most bytes an `omni` takes, as a worker's node holds it to. */
export const OMNI_MOST_BYTES = 8 * 1024;

/** The deepest an `omni` nests, objects and lists, itself counted. */
export const OMNI_DEEPEST = 8;

/** A message's `omni`: the harness's own, an object of its own names. */
export type Omni = Readonly<Record<string, unknown>>;

/**
 * How many objects and lists deep `value` nests, itself counted where
 * it is one; past `most` it stops counting, so a value nested without
 * end is never walked to its end.
 */
function depthOf(value: unknown, most: number): number {
	if (typeof value !== "object" || value === null) return 0;
	if (most <= 0) return 1;
	const within = Array.isArray(value) ? value : Object.values(value);
	let deepest = 0;
	for (const one of within) {
		deepest = Math.max(deepest, depthOf(one, most - 1));
	}
	return 1 + deepest;
}

/**
 * Why `value` may not ride as a message's `omni`, or nothing when it
 * may: an object with a name in it, within both bounds, that
 * `JSON.stringify` writes. It is judged as it is written, which is
 * what a node is handed: a name whose value JSON leaves out is not a
 * name in it, and a value that writes itself as another is that one.
 */
export function omniRefusal(value: unknown): string | undefined {
	if (!isRecord(value)) return "its omni isn't an object";
	// Walked before it is written, so one nested without end is said
	// as nested, not as a writer's failure.
	const nests = `its omni nests past ${OMNI_DEEPEST} deep, the most a node carries`;
	if (depthOf(value, OMNI_DEEPEST) > OMNI_DEEPEST) return nests;
	let written: string | undefined;
	try {
		written = JSON.stringify(value);
	} catch {
		written = undefined;
	}
	if (written === undefined) return "its omni can't be written as JSON";
	const said: unknown = JSON.parse(written);
	if (!isRecord(said)) return "its omni isn't an object";
	if (Object.keys(said).length === 0) return "its omni holds nothing";
	if (depthOf(said, OMNI_DEEPEST) > OMNI_DEEPEST) return nests;
	const bytes = Buffer.byteLength(written, "utf8");
	return bytes > OMNI_MOST_BYTES
		? `its omni is ${bytes} bytes, and a node carries at most ${OMNI_MOST_BYTES}`
		: undefined;
}

/**
 * The `omni` a message read from outside carries: the object as it was
 * said, where it is one within the bounds; nothing otherwise, so a
 * reader never takes for a record what no node would have carried.
 */
export function omniFrom(value: unknown): Omni | undefined {
	return isRecord(value) && omniRefusal(value) === undefined
		? value
		: undefined;
}
