/**
 * How a request to Google reads, for the door's judge of one
 * (cloud-request.ts): which services its host names, its query's keys
 * and values, and its path as segments. A stranger writes the target,
 * so whatever the door and Google could read differently is read both
 * ways, or not at all.
 */

/** The words of a host's label that say it is storage's. */
const STORES = new Set(["storage", "commondatastorage"]);

/** Services that hold buckets, named after a `b` in the path. */
const BUCKET_SERVICES = ["storage", "commondatastorage", "firebasestorage"];

/** A segment that is one name: no empty or dot one, nothing unseen. */
const UNPLAIN = /^\.{0,2}$|[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\\]|%[0-9a-f]{2}/iu;

/** A path's segments, decoded. */
export type Segments = readonly string[];

/** Where a request goes: its services, and how its path is read. */
export interface Place {
	/**
	 * Each word of the host's name, and of the path's start at a host
	 * that names its service there (`www`, `content`).
	 */
	readonly services: ReadonlySet<string>;
	/** Whether it is for storage's older API. */
	readonly older: boolean;
	/** Whether a `b` in its path is followed by a bucket. */
	readonly buckets: boolean;
}

/**
 * Where `host` and `raw`, a path as sent, go. One service answers at
 * a regional, an mtls and a `content-` name too, so each word of the
 * host counts; the oldest hosts name the service in the path, whose
 * first two segments count with an escaped slash read as a slash too.
 * A label before the one that says storage is a bucket's name, at
 * whatever name storage answers.
 */
export function placeOf(host: string, raw: string): Place {
	const start = raw
		.split("/")
		.slice(1, 3)
		.flatMap((segment) => (decodeSegment(segment) ?? segment).split("/"));
	const labels = host.slice(0, -".googleapis.com".length).split(".");
	const words = labels.flatMap((label) => label.split("-"));
	const routed = words.includes("www") || words.includes("content");
	const services = new Set(routed ? [...words, ...start] : words);
	const storage = (label: string) =>
		label.split("-").some((word) => STORES.has(word));
	if (labels.map(storage).lastIndexOf(true) > 0) {
		return { services: new Set(["storage"]), older: true, buckets: false };
	}
	const stores = services.has("storage") || services.has("commondatastorage");
	const newer = /^\/(((upload|download)\/)?storage\/v1|batch)(\/|$)/.test(raw);
	return {
		services,
		older: stores && !newer,
		buckets: BUCKET_SERVICES.some((service) => services.has(service)),
	};
}

/** `query`'s keys and values, decoded, or nothing where one can't be. */
export function queryOf(query: string): [string, string][] | undefined {
	const pairs: [string, string][] = [];
	for (const pair of query.split("&")) {
		if (pair === "") continue;
		const cut = pair.indexOf("=");
		const key = decoded(cut < 0 ? pair : pair.slice(0, cut));
		const value = decoded(cut < 0 ? "" : pair.slice(cut + 1));
		if (key === undefined || value === undefined) return undefined;
		pairs.push([key, value]);
	}
	return pairs;
}

function decoded(text: string): string | undefined {
	try {
		return decodeURIComponent(text.replaceAll("+", " "));
	} catch {
		return undefined;
	}
}

/**
 * The ways `raw`, a path as sent, reads as segments once decoded: as
 * sent, and with each escaped slash a slash too where there is one,
 * since the door can't know which Google takes. Nothing where a
 * segment is empty, a dot one, holds what can't be seen or is still
 * escaped. An object's name, after a bucket's `o`, is one segment
 * whatever it holds.
 */
export function readingsOf(
	raw: string,
	buckets: boolean,
): Segments[] | undefined {
	const sent = raw === "/" ? [] : raw.slice(1).split("/");
	const kept: string[] = [];
	const split: string[] = [];
	for (const [at, segment] of sent.entries()) {
		const read = decodeSegment(segment);
		if (read === undefined) return undefined;
		const object = buckets && isObject(sent, at);
		const pieces = object ? [read] : read.split("/");
		if (!object && pieces.some((one) => UNPLAIN.test(one))) {
			return undefined;
		}
		kept.push(read);
		split.push(...pieces);
	}
	return split.length === kept.length ? [kept] : [kept, split];
}

/**
 * Whether the segment at `at` is an object's name: after a bucket's
 * `o`, or after the `o` a move names its destination by.
 */
export function isObject(segments: Segments, at: number): boolean {
	if (segments[at - 1] !== "o") return false;
	if (segments[at - 3] === "b") return true;
	return segments[at - 2] === "moveTo" && isObject(segments, at - 3);
}

/** A path's segment decoded: a plus is a plus there, not a space. */
function decodeSegment(segment: string): string | undefined {
	try {
		return decodeURIComponent(segment);
	} catch {
		return undefined;
	}
}

/** The name and the verb of a path's last segment, cut at its colon. */
export function lastOf(segments: Segments): { name: string; verb?: string } {
	const last = segments.at(-1) ?? "";
	const colon = last.lastIndexOf(":");
	const verb = last.slice(colon + 1);
	return colon < 0 || !/^[A-Za-z]+$/.test(verb)
		? { name: last }
		: { name: last.slice(0, colon), verb };
}

/** Whether `segments` is a call by its RPC name, not a REST path. */
export function isRpc(segments: Segments): boolean {
	const [first = "", second = ""] = segments;
	return (
		first === "$rpc" ||
		(segments.length === 2 && first.includes(".") && /^[A-Z]/.test(second))
	);
}
