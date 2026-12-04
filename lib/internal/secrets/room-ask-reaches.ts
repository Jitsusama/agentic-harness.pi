/**
 * What a listed program's call would reach or read beyond what a
 * room's ask may (room-ask-programs.ts): an address that isn't an
 * https one of a host away from home, a redirect followed where it
 * leads, home's .netrc, a server named for the program to speak to,
 * an image from somewhere other than a registry, a registry at home,
 * and a file named in a way of the program's own.
 *
 * A program that fetches is asked only for an https address of a host
 * named with a dot and none at home, and follows no redirect but to
 * https (HBZALA's finding on #2758: a URL is a road too). Https and
 * not a list of home's names alone, because a name anyone can
 * register leads to home's loopback (`127.0.0.1.nip.io`), and over
 * https the far end has shown it is the host named, which nothing at
 * home can of a name that isn't its own. Where a program doesn't hold
 * to https for a name that leads home, as docker's daemon doesn't,
 * only a name listed is let by.
 *
 * kubectl, helm and gh follow a redirect wherever it leads and can't
 * be told not to. Where what is answered there comes back to the room
 * the road is closed (HBZALA's ruling on the round on #2766, J): gh
 * speaks only to GitHub's own hosts, kubectl fetches a file only from
 * a host listed for it, and helm's values are given no address.
 *
 * What this doesn't see, said plainly: a host away from home that
 * hands the call on to home by a road of its own; a redirect, or a
 * repository's index, that leads helm to home for a chart, where what
 * comes back is a chart or an error that holds none of the answer; and
 * what a program reaches by Joel's own settings.
 */

import { madeFrom } from "./room-ask-built.ts";
import { ABOVE, flattened, unescaped } from "./room-ask-held.ts";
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
	 * any word that begins with a host, helm's by one written `oci://`,
	 * and docker's by a word that begins with a host `listed` for it.
	 */
	readonly registries?: "named" | "oci" | "listed";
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
 * An address by its number written inside a name (`127.0.0.1.nip.io`):
 * crane speaks in the clear to any name that holds `127.0.0.1`.
 */
const NUMBERED = /\d+\.\d+\.\d+\.\d+/;

/** Where an address written with its scheme begins, wherever in a word. */
const SCHEMED = /[a-z][a-z0-9+.-]*:\/\//gi;

/** An address of a registry's, as helm writes one. */
const OCI = /^oci:\/\//i;

/** A repository as gh names one on the host it is signed in to. */
const REPO = /^[\w.-]+\/[\w.-]+$/;

/**
 * The registries docker may be asked to reach. Its daemon looks a
 * registry's name up and speaks to it in the clear where the name
 * leads to this machine (`127.0.0.1.nip.io:8080`), so for docker a
 * name that reads as away from home is no promise, and only a listed
 * one is let by (the round on #2766, G). A name written `*.` stands
 * for every name under it. Another is a word added here.
 */
const DOCKER_REACHES: readonly string[] = [
	"docker.io",
	"ghcr.io",
	"gcr.io",
	"*.gcr.io",
	"*.pkg.dev",
	"quay.io",
	"registry.k8s.io",
	"public.ecr.aws",
	"*.amazonaws.com",
	"mcr.microsoft.com",
	"*.azurecr.io",
	"registry.gitlab.com",
];

/** Google's hosts for its cloud's own calls. */
const GOOGLE_APIS: readonly string[] = ["googleapis.com", "*.googleapis.com"];

/**
 * A host of Google's by the name its calls have: the same call is
 * answered behind `clients6.google.com` and behind a name that
 * begins `content-` (the round on #2804, part B).
 */
function apiOf(authority: string): string {
	return hostOf(authority)
		.replace(/(^|\.)clients6\.google\.com$/, "$1googleapis.com")
		.replace(/^content-/, "");
}

/**
 * The services among them whose every write is to what stands over
 * every project: the organization's groups, people and roles. A
 * service is the first part of its host's name, whichever of Google's
 * fronts the rest names (`cloudidentity.mtls.googleapis.com`), and
 * what follows a dash in it is an endpoint's own name (HBZALA's probe
 * of #2808).
 */
const ABOVE_WHOLE: readonly string[] = ["cloudidentity", "admin"];

/** Whether `host`, one of Google's, is a service's whose every write stands above. */
function isAboveWhole(host: string): boolean {
	const [service = ""] = host.split(".");
	return ABOVE_WHOLE.some(
		(name) => service === name || service.startsWith(`${name}-`),
	);
}

/**
 * The same people and groups by their path, on whichever of Google's
 * hosts answers it, past the parts an upload or a batch is sent to
 * (HBZALA's probes of #2804), and who may join a group by its own,
 * the one path its host answers.
 */
const DIRECTORY = /^\/(?:(?:upload|batch)\/)*(?:admin|groups\/v1)(?:\/|$)/i;

/**
 * The one `admin/` that is a project's own: how its people sign in,
 * which names the project for the production check.
 */
const PROJECTS_OWN = /^\/admin\/v\d\w*\/projects\/[^/]/i;

/**
 * How a path ends where Google reads with a POST: who may reach a
 * thing, and what the caller may do to it.
 */
const READS_BY_POST = /:(?:getIamPolicy|testIamPermissions)$/;

/** A space or a control character, which no address Google reads holds: such a path is read as no read. */
const NO_ADDRESS = /[\s\p{Cc}]/u;

/**
 * Those of them that keep objects, whose names are whatever a person
 * called them (`b/x/o/folders/y`), and nothing over a project.
 */
const KEEPS_OBJECTS: readonly string[] = [
	"storage.googleapis.com",
	"*.storage.googleapis.com",
];

/**
 * How an address names what stands over every project, in its path or
 * in what follows it (`?parent=organizations/1`): an organization, a
 * folder or a billing account, and what gcloud's smaller groups keep
 * there (room-ask-gcloud.ts): a tag's key or value, a pool of people
 * from outside, an access policy.
 */
const NAMES_ABOVE =
	/(?:^|[/=:,])(?:organizations|folders|billingAccounts|tagKeys|tagValues|tagBindings|tagHolds|workforcePools|accessPolicies)(?:[/:?#&,]|$)/i;

/**
 * The rules compute keeps for an organization or a folder, which its
 * address names by a number alone (HBZALA's probe of #2804); a
 * project's own are under `projects/`.
 */
const RULES_ABOVE =
	/(?:^|\/)locations\/global\/(?:firewallPolicies|securityPolicies)(?:[/:?#]|$)/i;

/** Where a path goes on to name one project, and what follows is that project's. */
const IN_A_PROJECT = /\/projects\/[^/?#]/i;

/** A method that reads. */
const READS = /^(?:get|head)$/i;

/** The options by which curl and wget name a call's method. */
const METHOD_BY: readonly string[] = ["--request", "-X", "--method"];

/** The options by which curl and wget give a header. */
const HEADER_BY: readonly string[] = ["--header", "-H"];

/** A header by which Google's calls take another method than the one sent. */
const OVERRIDES = /^\s*x-(?:http-)?method(?:-override)?\s*[:;]/i;

/** What curl reads from a file: a header, or data. */
const FROM_A_FILE = /^\s*@/;

/** A header that names the server asked, whatever the address says. */
const NAMES_A_HOST = /^\s*host\s*[:;]/i;

/**
 * The same method asked for in what `--get` puts in the address: at
 * the start of the data or past an `&`, before the `=` or the `@`
 * that reads its value from a file.
 */
const OVERRIDES_IN_DATA =
	/(?:^|[&?])(?:\$?httpMethod|x-http-method(?:-override)?|_method)[=@]/i;

/** The same asked for in the address, by the names Google's calls have taken for it. */
const OVERRIDES_IN_ADDRESS =
	/[?&](?:\$?httpMethod|x-http-method(?:-override)?|_method)=/i;

/** The options by which curl sends what `--get` puts in the address instead. */
const DATA: readonly string[] = [
	"--data",
	"-d",
	"--data-raw",
	"--data-binary",
	"--data-urlencode",
	"--data-ascii",
];

/** The options by which curl sends more than a read, however else the call is written. */
const CURL_SENDS: readonly string[] = [
	"--json",
	"--form",
	"-F",
	"--form-string",
	"--upload-file",
	"-T",
];

/**
 * Those by which wget does. Its own short options are other words
 * than curl's: `-T` is how long it waits (the round on #2804, F17).
 */
const WGET_SENDS: readonly string[] = [
	"--post-data",
	"--post-file",
	"--body-data",
	"--body-file",
];

/** An option's value, past the `=` a short one may be written with (`-R=o/r`). */
function valueGiven(one: { name: string; value?: string }): string {
	const value = one.value ?? "";
	return one.name.startsWith("--") ? value : value.replace(/^=/, "");
}

/** Whether `data`, which `--get` puts in the address, may ask there for another method: by its words, or from a file. */
function asksInData(data: string): boolean {
	return FROM_A_FILE.test(data) || OVERRIDES_IN_DATA.test(unescaped(data));
}

/**
 * Why a fetching program's headers leave unsaid which server is
 * asked, or by what method, or nothing: Google's front goes by a Host
 * header whatever host the address names (HBZALA's probe of #2808), and
 * a header curl reads from a file may be that one or one that asks for
 * another method.
 */
function headerUnread(
	listed: Reach,
	call: Call,
	addresses: readonly string[],
): string | undefined {
	if (listed.fetches === "one") {
		const named = call.words.find(
			(word) => !addresses.includes(word) && NAMES_A_HOST.test(word),
		);
		return named === undefined ? undefined : hostNamed(named);
	}
	const headers = call.given
		.filter((one) => HEADER_BY.includes(one.name))
		.map(valueGiven);
	const named = headers.find((header) => NAMES_A_HOST.test(header));
	if (named !== undefined) return hostNamed(named);
	const filed = headers.find((header) => FROM_A_FILE.test(header));
	return filed === undefined
		? undefined
		: `a header read from a file (${said(filed)}), which may name another server than its address or ask for another method`;
}

/** What is said of a Host header. */
function hostNamed(header: string): string {
	return `a Host header (${said(header)}), so its address doesn't say which server is asked`;
}

/**
 * Whether a fetching program's call is more than a read: a method
 * other than GET or HEAD, by its option or by a header that has
 * Google take another, or a body. curl's `--get` puts its data in the
 * address, which is a read. httpie and xh choose POST by themselves
 * where anything is sent, a piped input among it, so for them only a
 * call that writes GET or HEAD before its address reads.
 */
function writes(program: string, listed: Reach, call: Call): boolean {
	if (listed.fetches === "one") {
		const [first, second] = call.words;
		return (
			!(second !== undefined && READS.test(first ?? "")) ||
			call.words.some((word) => OVERRIDES.test(word))
		);
	}
	const wget = program === "wget";
	const inAddress = call.given.some(
		(one) => one.name === "--get" || one.name === "-G",
	);
	return call.given.some(
		(one) =>
			(wget ? WGET_SENDS : CURL_SENDS).includes(one.name) ||
			(!inAddress && DATA.includes(one.name)) ||
			(METHOD_BY.includes(one.name) && !READS.test(valueGiven(one))) ||
			(inAddress && DATA.includes(one.name) && asksInData(valueGiven(one))) ||
			(HEADER_BY.includes(one.name) && OVERRIDES.test(valueGiven(one))),
	);
}

/**
 * Whether `address` is one of Google's that names what stands over
 * every project, in any address curl would make of its lists and
 * ranges; one that makes more than are read is taken as naming it. A
 * name is read as the server reads it, each `%XX` as its letter, and
 * only before the path names a project: `projects/x/locations/y/folders/z`
 * is that project's.
 */
function namesAbove(address: string): boolean {
	const made = madeFrom(address);
	if (made === undefined) return true;
	return made.some((one) => {
		// Whatever follows the host, a line's end among it: curl sends
		// an address that holds one.
		const parts = /^(?:[a-z][a-z0-9+.-]*:\/\/)?([^/?#]*)(.*)$/is.exec(one);
		const host = apiOf(parts?.[1] ?? "");
		if (!isAmong(host, GOOGLE_APIS) || isAmong(host, KEEPS_OBJECTS)) {
			return false;
		}
		const named = unescaped(parts?.[2] ?? "");
		const path = named.replace(/[?#].*$/s, "");
		if (READS_BY_POST.test(path) && !NO_ADDRESS.test(path)) return false;
		if (isAboveWhole(host)) return true;
		const flat = flattened(path);
		if (DIRECTORY.test(flat) && !PROJECTS_OWN.test(flat)) return true;
		const within = IN_A_PROJECT.exec(named);
		if (NAMES_ABOVE.test(within ? named.slice(0, within.index) : named)) {
			return true;
		}
		const inside = IN_A_PROJECT.exec(flat);
		return RULES_ABOVE.test(inside ? flat.slice(0, inside.index) : flat);
	});
}

/** The host `authority` names: past any name before `@`, with no port, in small letters. */
function hostOf(authority: string): string {
	return authority
		.slice(authority.lastIndexOf("@") + 1)
		.replace(/:\d*$/, "")
		.replace(/\.$/, "")
		.toLowerCase();
}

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
	const host = hostOf(authority);
	return HOST.test(host) && !AT_HOME.test(host) && !NUMBERED.test(host);
}

/** Whether the host `authority` names is among `names`, one written `*.` standing for every name under it. */
function isAmong(authority: string, names: readonly string[]): boolean {
	const host = hostOf(authority);
	return names.some((name) =>
		name.startsWith("*.") ? host.endsWith(name.slice(1)) : host === name,
	);
}

/** The host and port an address written with its scheme names. */
function authorityOf(address: string): string {
	return /^[a-z][a-z0-9+.-]*:\/\/([^/?#]*)/i.exec(address)?.[1] ?? "";
}

/**
 * The registry `word` begins with, where it names one as an image's
 * name does: its first part, where another follows and it holds a dot
 * or a port or is `localhost`; and the first part of any word written
 * `oci://`, which is a registry whatever follows.
 */
function registryOf(word: string): string | undefined {
	const written = /^(?:docker|oci):\/\//i.exec(word)?.[0] ?? "";
	const [first = "", ...rest] = word.slice(written.length).split("/");
	if (OCI.test(written)) return first;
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

/**
 * The addresses a program that fetches by the way finds among
 * `call`'s words: each from where its scheme begins, wherever in a
 * word or a value that is. A program reads `-f=http://x` and helm's
 * `--set-file k=http://x` as the address after the `=` (the round on
 * #2766, C and E), so one is sought past a word's start, and every one
 * a word holds is held to the same rule, whichever the program takes.
 */
function addressedIn(options: Options, call: Call): readonly string[] {
	return [
		...(options.fetchesWords ? call.words : []),
		...call.given.flatMap((one) =>
			options.fetched?.includes(one.name) ? (one.value ?? "").split(",") : [],
		),
	].flatMap((word) =>
		[...word.matchAll(SCHEMED)].map((found) => word.slice(found.index)),
	);
}

/** What a refusal says of an address a room's ask may not reach. */
const REACHES_ONLY =
	"a room's ask reaches only an https address of a host named with a dot, none of them at home";

/** What a refusal says of a host a room's ask may not reach. */
const HOSTS_ONLY =
	"a room's ask reaches only a host named with a dot, none of them at home";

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
 * The option that keeps `program` from home's .netrc, where it reads
 * one unasked: httpie, xh and wget each sign a call with what the
 * file holds for its host, or for any host by a `default` line (the
 * round on #2766, B). curl reads one only where told to, by options
 * that aren't listed.
 */
function keepsFromNetrc(program: string, listed: Reach): string | undefined {
	if (listed.fetches === "one") return "--ignore-netrc";
	return program === "wget" ? "--no-netrc" : undefined;
}

/**
 * Whether the server `value` names for its program to speak to is
 * none of home's, and among `hosts` where the program is held to
 * some: a host whole; or a repository of gh's, which names no host, or
 * one before its owner, or is an address.
 */
function speaksAway(
	value: string,
	as: "host" | "repo",
	hosts: readonly string[] | undefined,
): boolean {
	const may = (authority: string) =>
		isAway(authority) && (hosts === undefined || isAmong(authority, hosts));
	if (as === "host") return may(value);
	if (value.includes("://")) {
		return mayReach(value, true) && may(authorityOf(value));
	}
	const parts = value.split("/");
	return parts.length === 2
		? REPO.test(value)
		: parts.length === 3 && may(parts[0] ?? "");
}

/** Why the registries `call`'s words name aren't ones `program` may reach, or nothing. */
function registriesBeyond(
	program: string,
	listed: Reach,
	options: Options,
	call: Call,
): string | undefined {
	const named =
		listed.registries === "oci"
			? addressedIn(options, call).filter((address) => OCI.test(address))
			: call.words;
	const registries = [
		...named.flatMap((word) => registryOf(word) ?? []),
		// crane's `catalog` takes a registry alone for its word.
		...(call.words[0] === "catalog" ? call.words.slice(1) : []),
	];
	const home = registries.find((registry) => !isAway(registry));
	if (home !== undefined) {
		return `its command has ${program} reach the registry ${said(home)}, and ${HOSTS_ONLY}`;
	}
	const unlisted =
		listed.registries === "listed"
			? registries.find((registry) => !isAmong(registry, DOCKER_REACHES))
			: undefined;
	return unlisted === undefined
		? undefined
		: `its command has ${program} reach the registry ${said(unlisted)}, which isn't among those a room may ask ${program} for (${DOCKER_REACHES.join(", ")}): its daemon speaks in the clear to a name that leads to this machine; one is added by a word in lib/internal/secrets/room-ask-reaches.ts`;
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
	const oci = listed.registries === "oci";
	const handed = call.given.find(
		(one) =>
			options.unfetched?.includes(one.name) &&
			// helm takes the letter after a backslash as it stands, so
			// `https\://x` is an address to it (the round on #2771, B).
			(one.value ?? "").replaceAll("\\", "").search(SCHEMED) !== -1,
	);
	if (handed !== undefined) {
		return `its command has ${program} fetch what ${handed.name} names from an address (${said(handed.value ?? "")}), and what is answered there comes back to the room, home's own answer where a redirect leads to it; it is written in the ask itself (helm's values with --set, --set-string or --set-json)`;
	}
	const addresses = listed.fetches
		? addressesOf(listed, call)
		: addressedIn(options, call).filter(
				(address) => !(oci && OCI.test(address)),
			);
	const beyond = addresses.find((address) => !mayReach(address, schemed));
	if (beyond !== undefined) {
		return `its command has ${program} reach ${said(beyond)}, and ${REACHES_ONLY}${schemed ? ", written with its https://" : ""}`;
	}
	const header = listed.fetches
		? headerUnread(listed, call, addresses)
		: undefined;
	if (header !== undefined) {
		return `its command gives ${program} ${header}; a room's ask names its server in the address and its headers in the command`;
	}
	// A write to Google's own call for an organization, a folder or a
	// billing account holds every project and names none (HBZALA's
	// ruling on the round on #2801, F): the grant gcloud is refused,
	// made by its address. What a body names is not read: a call that
	// makes a project under an organization names it there.
	const sends = listed.fetches && writes(program, listed, call);
	const above = listed.fetches
		? addresses.find(
				(address) =>
					namesAbove(address) &&
					(sends || OVERRIDES_IN_ADDRESS.test(unescaped(address))),
			)
		: undefined;
	if (above !== undefined) {
		return `its command has ${program} send more than a read to ${said(above)}, and a write there ${ABOVE}; it is read with ${listed.fetches === "one" ? "GET or HEAD written before its address" : "no method but GET or HEAD and nothing sent"}`;
	}
	const { hosts } = options;
	const only =
		hosts === undefined
			? undefined
			: `a room's ask has ${program} reach only ${hosts.join(", ")}: it follows a redirect wherever it leads, which may be home, and hands back what is answered there; another host is added by a word in lib/internal/secrets/room-ask-options.ts`;
	const redirecting =
		hosts === undefined
			? undefined
			: addresses.find((address) => !isAmong(authorityOf(address), hosts));
	if (redirecting !== undefined) {
		return `its command has ${program} reach ${said(redirecting)}, and ${only}`;
	}
	const led = listed.fetches ? follows(program, call) : undefined;
	if (led !== undefined) return led;
	const kept = keepsFromNetrc(program, listed);
	if (kept !== undefined && !call.given.some((one) => one.name === kept)) {
		return `its command has ${program} read home's .netrc for the host it calls, which would hand a credential of Joel's back to the room where that host or its headers show it; it is written with ${kept}${listed.fetches === "one" ? " as its last word" : ""}`;
	}
	const server = call.given.find((one) => {
		const as = options.speaksTo?.[one.name];
		return as !== undefined && !speaksAway(valueGiven(one), as, hosts);
	});
	if (server !== undefined) {
		return `its command names the server ${program} speaks to (${server.name} ${said(server.value ?? "")}), and ${only ?? HOSTS_ONLY}`;
	}
	if (listed.images) {
		const elsewhere = call.words.find((word) => NO_REGISTRY.test(word));
		if (elsewhere !== undefined) {
			return `its command has ${program} take an image from somewhere other than a registry (${said(elsewhere)}), and a room has no files at home`;
		}
	}
	const registry = listed.registries
		? registriesBeyond(program, listed, options, call)
		: undefined;
	if (registry !== undefined) return registry;
	const among = call.given.find(
		(one) =>
			options.files?.includes(one.name) &&
			OUTSIDE_AMONG.some((outside) => outside.test(one.value ?? "")),
	);
	return among === undefined
		? undefined
		: `its command names a path outside its own folder (${among.name} ${said(among.value ?? "")}), and a room has no files at home`;
}
