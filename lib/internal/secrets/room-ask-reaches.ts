/**
 * What a listed program's call would reach or read beyond what a
 * room's ask may (room-ask-programs.ts): an address that isn't an
 * https one of a host away from home, a redirect followed where it
 * leads, home's .netrc, an image from somewhere other than a registry,
 * a registry at home, and a file named in a way of the program's own.
 *
 * A program that fetches is asked only for an https address of a host
 * named with a dot and none at home, and follows no redirect but to
 * https (HBZALA's finding on #2758: a URL is a road too). Https and
 * not a list of home's names alone, because a name anyone can
 * register leads to home's loopback (`127.0.0.1.nip.io`), and over
 * https the far end has shown it is the host named, which nothing at
 * home can of a name that isn't its own.
 *
 * What this doesn't see, said plainly: a host away from home that
 * hands the call on to home by a road of its own, and what a program
 * reaches by Joel's own settings.
 */

import { type Call, type Options, said } from "./room-ask-options.ts";

/** What a listed program reaches by its words. */
export interface Reach {
	/**
	 * How its addresses are written, where it fetches: every word of
	 * curl's or wget's that is no option; the one word of httpie's or
	 * xh's that is its address.
	 */
	readonly fetches?: "every" | "one";
	/** Whether it takes an image from somewhere other than a registry by a word. */
	readonly images?: true;
	/**
	 * Whether its words name registries it reaches: an image tool's by
	 * any word that begins with a host, helm's by one written `oci://`.
	 */
	readonly registries?: "named" | "oci";
}

/**
 * The same for the value of an option that names files in ways of its
 * program's own: curl's `-F 'x=</etc/passwd'` and `-F 'x=@"/etc/x"'`,
 * its `-T '{/etc/x,y}'` and `-w '%output{>>/etc/x}'`, helm's
 * `--values=a,/etc/x` (the round on #2758, A). A path there may
 * follow `<`, `>`, a quote, a comma, a brace or a semicolon too.
 */
const OUTSIDE_AMONG: readonly RegExp[] = [
	/(?:^|[=@<>,"'{;])\s*[/~]/,
	/(?:^|[/=@<>,"'{;:])\s*\.\.(?:\/|$)/,
];

/** Where an image tool keeps an image that is no registry: a folder, a file, a daemon. */
const NO_REGISTRY =
	/^(?:dir|oci|oci-archive|docker-archive|docker-daemon|containers-storage|ostree|sif|tarball):/i;

/** A word httpie and xh take for a call's method. */
const METHOD = /^(?:get|post|put|patch|delete|head|options)$/i;

/** A host a room's ask may reach: a name with a dot, its last part letters. */
const HOST = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;

/** How a host's name ends, or begins, where it is home's or its network's. */
const AT_HOME =
	/(?:^|\.)(?:localhost|local|internal|lan|localdomain|home\.arpa)$|^metadata\./;

/**
 * Whether `address` is one a room's ask may reach: https, written out
 * where `schemed`, to a host named with a dot that is none of home's.
 * Https alone, because a name says nothing of where it leads
 * (`127.0.0.1.nip.io` is home), and over https the far end has shown
 * it is the host named, which nothing at home can of a name that isn't
 * its own. An address by its number, in brackets or with a list or a
 * range in its host is none: what a program makes of those is its own
 * to say.
 */
function mayReach(address: string, schemed: boolean): boolean {
	const parts = /^(?:([a-z][a-z0-9+.-]*):\/\/)?([^/?#]*)/i.exec(address);
	if (!parts) return false;
	const scheme = parts[1]?.toLowerCase();
	if (scheme === undefined ? schemed : scheme !== "https") return false;
	return isAway(parts[2] ?? "");
}

/** Whether the host `authority` names, past any name before `@`, is none of home's. */
function isAway(authority: string): boolean {
	if (/[\s\\]/.test(authority)) return false;
	const host = authority
		.slice(authority.lastIndexOf("@") + 1)
		.replace(/:\d*$/, "")
		.replace(/\.$/, "")
		.toLowerCase();
	return HOST.test(host) && !AT_HOME.test(host);
}

/**
 * The registry `word` begins with, where it names one as an image's
 * name does: its first part, where another follows and it holds a dot
 * or a port or is `localhost`. Only a word written `oci://` is read
 * where `oci`, since helm's other words are charts and folders.
 */
function registryOf(word: string, oci: boolean): string | undefined {
	const written = /^(?:docker|oci):\/\//i.exec(word)?.[0] ?? "";
	if (oci && !/^oci/i.test(written)) return undefined;
	const [first = "", ...rest] = word.slice(written.length).split("/");
	const names =
		!first.startsWith(".") &&
		(/[.:]/.test(first) || first.toLowerCase() === "localhost");
	return rest.length > 0 && names ? first : undefined;
}

/** The words of a fetching program's call that are its addresses. */
function addressesOf(listed: Reach, call: Call): readonly string[] {
	if (listed.fetches === "every") {
		return [
			...call.words,
			...call.given.flatMap((one) =>
				one.name === "--url" && one.value !== undefined ? [one.value] : [],
			),
		];
	}
	// httpie and xh take a first word for the method where a second
	// follows it. Only a method known as one is read so: either takes
	// `localhost` for an address where it stands alone.
	const [first, second] = call.words;
	const address =
		second !== undefined && METHOD.test(first ?? "") ? second : first;
	return address === undefined ? [] : [address];
}

/** The addresses a program that fetches by the way reads among `call`'s words. */
function namedIn(options: Options, call: Call): readonly string[] {
	return [
		...(options.fetchesWords ? call.words : []),
		...call.given.flatMap((one) =>
			options.fetched?.includes(one.name) ? (one.value ?? "").split(",") : [],
		),
	].filter((word) => /^https?:\/\//i.test(word));
}

/** What a refusal says of an address a room's ask may not reach. */
const REACHES_ONLY =
	"a room's ask reaches only an https address of a host named with a dot, none of them at home";

/**
 * Why a fetching program's call would follow a redirect where it
 * leads, which may be home, or nothing. curl follows one only where
 * told to, and is kept to https by `--proto =https`; wget follows
 * every one and can't be kept to https, so it is told to follow none.
 * Each is read wherever it is written and however often: a program
 * takes the last of an option given twice.
 */
function follows(program: string, call: Call): string | undefined {
	const given = (name: string) =>
		call.given.flatMap((one) => (one.name === name ? [one.value ?? ""] : []));
	if (program === "curl") {
		const protos = given("--proto");
		const other = protos.find((proto) => proto !== "=https");
		if (other !== undefined) {
			return `its command gives curl --proto ${said(other)}, where only --proto =https may be written`;
		}
		const told = call.given.some(
			(one) => one.name === "--location" || one.name === "-L",
		);
		return told && protos.length === 0
			? `its command has curl follow a redirect wherever it leads, and ${REACHES_ONLY}; it is written with --proto =https beside -L`
			: undefined;
	}
	const most = given("--max-redirect");
	return program === "wget" &&
		!(most.length > 0 && most.every((n) => n === "0"))
		? `its command has wget follow a redirect wherever it leads, and ${REACHES_ONLY}; it is written with --max-redirect=0 (curl -L --proto =https follows one over https)`
		: undefined;
}

/**
 * Why a call of `program`'s, read by its options, reaches or reads
 * what a room's ask may not, or nothing.
 */
export function reaches(
	program: string,
	listed: Reach,
	options: Options,
	call: Call,
): string | undefined {
	// The program named https is the one whose address needs no scheme.
	const schemed = program !== "https";
	const beyond = (
		listed.fetches ? addressesOf(listed, call) : namedIn(options, call)
	).find((address) => !mayReach(address, schemed));
	if (beyond !== undefined) {
		return `its command has ${program} reach ${said(beyond)}, and ${REACHES_ONLY}${schemed ? ", written with its https://" : ""}`;
	}
	const led = listed.fetches ? follows(program, call) : undefined;
	if (led !== undefined) return led;
	if (
		listed.fetches === "one" &&
		!call.given.some((one) => one.name === "--ignore-netrc")
	) {
		return `its command has ${program} read home's .netrc for the host it calls, which would hand a credential of Joel's back to the room where its headers are shown; it is written with --ignore-netrc`;
	}
	if (listed.images) {
		const elsewhere = call.words.find((word) => NO_REGISTRY.test(word));
		if (elsewhere !== undefined) {
			return `its command has ${program} take an image from somewhere other than a registry (${said(elsewhere)}), and a room has no files at home`;
		}
	}
	if (listed.registries) {
		const home = call.words
			.map((word) => registryOf(word, listed.registries === "oci"))
			.find((registry) => registry !== undefined && !isAway(registry));
		if (home !== undefined) {
			return `its command has ${program} reach the registry ${said(home)}, and a room's ask reaches only a host named with a dot, none of them at home`;
		}
	}
	const among = call.given.find(
		(one) =>
			options.files?.includes(one.name) &&
			OUTSIDE_AMONG.some((outside) => outside.test(one.value ?? "")),
	);
	return among === undefined
		? undefined
		: `its command names a path outside its own folder (${among.name} ${said(among.value ?? "")}), and a room has no files at home`;
}
