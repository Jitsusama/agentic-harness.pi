/**
 * Whether a cloud call that is no read changes what stands over every
 * project: an organization, a folder, a billing account, or the
 * groups, people, tags and rules kept there. Such a call names no
 * project, so the production cloud gate, which judges a call by the
 * projects it names, took it for none of production's; it is judged
 * here as reaching every production project. Apart from
 * `production-cloud-gate.ts`, which reads what a call does: this
 * reads only where it stands.
 */

import {
	curlAddresses,
	curlFilled,
	curlOverSpread,
	curlSplits,
	hostWritten,
	unescaped,
} from "./cloud-http.ts";

/**
 * gcloud's groups whose every change is over a project: the words
 * past any release track that a call's own begin with.
 */
const GCLOUD_GROUPS_ABOVE: readonly (readonly string[])[] = [
	["organizations"],
	["resource-manager", "folders"],
	["access-context-manager"],
	["billing", "accounts"],
	["billing", "budgets"],
	["identity"],
	["iam", "workforce-pools"],
	["compute", "firewall-policies"],
	["compute", "org-security-policies"],
];

/** How a call says a tag it changes is one project's own. */
const PARENT_IS_A_PROJECT = /^--parent=(?:.*\/)?projects\/[^/]/;

/**
 * Those whose change is over a project unless the call says the
 * project it is kept in, and how it says so: Security Command
 * Center's by `--project` or a `--parent` that names one, a tag's
 * by such a `--parent` alone, since `--project` there only says
 * whose quota the call counts against.
 */
const GCLOUD_GROUPS_EITHER: readonly (readonly [readonly string[], RegExp])[] =
	[
		[["scc"], /^--project=.|^--parent=(?:.*\/)?projects\/[^/]/],
		[["resource-manager", "tags"], PARENT_IS_A_PROJECT],
	];

/**
 * gcloud's groups that name an organization, a folder or a billing
 * account only to say where a project goes, which changes that
 * project alone: `projects create --folder`, `billing projects link
 * --billing-account`.
 */
const GCLOUD_GROUPS_OWN: readonly (readonly string[])[] = [
	["projects"],
	["billing", "projects"],
];

/**
 * gcloud's reads of what stands over a project that the gate's verbs
 * don't take for reads: a group, and the words of it that only read.
 * A read here changes nothing either. The room's door keeps a list
 * of its own (`room-ask-gcloud.ts`), the stricter of the two, which
 * holds some of these and not others.
 */
const GCLOUD_READS_ABOVE: readonly (readonly [
	readonly string[],
	readonly string[],
])[] = [
	[
		["identity", "groups"],
		["search", "preview"],
	],
	[["identity", "groups", "memberships"], ["check-transitive-membership"]],
	[["scc", "findings"], ["group"]],
	[["scc", "assets"], ["group"]],
	[["iam", "workforce-pools", "providers", "keys", "operations"], ["describe"]],
	[["policy-intelligence"], ["query-activity"]],
	[["policy-troubleshoot"], ["iam"]],
	[["asset"], ["query"]],
	[["essential-contacts"], ["compute"]],
	[["pam", "entitlements"], ["search"]],
	[["pam", "grants"], ["search"]],
	[
		["scc", "custom-modules", "sha"],
		["simulate", "validate"],
	],
	[["scc", "custom-modules", "etd"], ["validate"]],
	[
		["scc", "manage", "custom-modules", "sha"],
		["simulate", "validate", "describe-effective"],
	],
	[
		["scc", "manage", "custom-modules", "etd"],
		["validate", "describe-effective"],
	],
];

/** The options by which a gcloud call says what over a project it changes. */
const GCLOUD_FLAG_ABOVE = /^--(?:organization|folder|billing-account)$/;

/**
 * How a word of gcloud's names what stands over every project: an
 * organization, a folder or a billing account at the start of a
 * thing's name, bare or as an address (`//host/organizations/1`). An
 * organization and a folder are named by a number, so a folder of the
 * machine's own called `folders/app` is none; one further in
 * (`gs://bucket/folders/1`, `projects/x/locations/y/folders/1`) is a
 * name someone gave a thing of a project's.
 */
const NAMED_ABOVE =
	/^(?:\/\/[A-Za-z0-9.-]+\/)?(?:(?:organizations|folders)\/\d+|billingAccounts\/[^/]+)(?:\/|$)/i;

/**
 * A role an organization made for itself. Granted on one project
 * with `--role`, it changes that project alone.
 */
const ORGANIZATION_ROLE = /^organizations\/[^/]+\/roles\/[^/]+$/i;

/** Whether `verbs` begin with one of `groups`. */
function within(
	verbs: readonly string[],
	groups: readonly (readonly string[])[],
): boolean {
	return groups.some((group) => group.every((word, at) => verbs[at] === word));
}

/** An option that has a read write its answer over a table: `asset query --bigquery-table`. */
const WRITES_ITS_ANSWER = /^--(?:bigquery-table|write-disposition)(?:=|$)/;

/** Whether `verbs` are a read of what stands over a project. */
function readsAbove(verbs: readonly string[]): boolean {
	return GCLOUD_READS_ABOVE.some(
		([group, reads]) =>
			within(verbs, [group]) && reads.includes(verbs[group.length] ?? ""),
	);
}

/**
 * Whether a gcloud call that is no read stands over every project,
 * by its words as written and `verbs`, its own words past any release
 * track with no option or option's value among them.
 */
export function isGcloudAbove(
	words: readonly string[],
	verbs: readonly string[],
	starts: boolean,
): boolean {
	if (readsAbove(verbs) && !words.some((word) => WRITES_ITS_ANSWER.test(word)))
		return false;
	// A call that asks for its own help does nothing else: one that
	// starts its command, since the words of one found among another
	// program's may be that program's (`find -exec gcloud … \; -name -h`).
	const end = words.indexOf("--");
	const options = end < 0 ? words : words.slice(0, end);
	if (starts && options.some((word) => word === "--help" || word === "-h"))
		return false;
	if (within(verbs, GCLOUD_GROUPS_ABOVE)) return true;
	const either = GCLOUD_GROUPS_EITHER.find(([group]) => within(verbs, [group]));
	if (either !== undefined) {
		const [, inOneProject] = either;
		const own = words.some(
			(word, at) =>
				inOneProject.test(word) ||
				(/^--(?:project|parent)$/.test(word) &&
					inOneProject.test(`${word}=${words[at + 1] ?? ""}`)),
		);
		if (!own) return true;
	}
	const places = within(verbs, GCLOUD_GROUPS_OWN);
	return words.some((word, at) => {
		const option = word.startsWith("-");
		const [flag = "", ...rest] = option ? word.split("=") : [];
		const held = rest.join("=");
		if (GCLOUD_FLAG_ABOVE.test(flag)) {
			const value = rest.length > 0 ? held : (words[at + 1] ?? "");
			return !places && value !== "" && !value.startsWith("-");
		}
		const name = option ? held : word;
		const before = words[at - 1] ?? "";
		if (!option && GCLOUD_FLAG_ABOVE.test(before)) return false;
		const granted = option ? flag === "--role" : before === "--role";
		if (granted && ORGANIZATION_ROLE.test(name)) return false;
		return name.split(",").some((one) => NAMED_ABOVE.test(one));
	});
}

/**
 * A word that may be an address: an optional scheme, a host, and
 * what follows it. A host may hold a `%XX`, which curl reads as
 * its character before it looks the host up, and a colon may end
 * it with no port after, which curl takes for the usual one. The
 * host stands past the last `@`, as curl has it.
 */
const ADDRESS =
	/^(?:[a-z][a-z0-9+.-]*:\/{1,3})?(?:[^\s/?#]*@)?([a-z0-9.%-]+)(?::\d*)?([/?#].*)?$/is;

/**
 * A header that names the host a call is for, whatever its address
 * says: a word of its own, or held by the option that says it
 * (`-HHost:…`, `--header=Host: …`, `--expand-header=Host: …`),
 * whatever letters, digits or `#` of curl's are run together
 * before the `H`. No `:` is among them: curl drops what a run
 * holds past one. Any long option that opens with `h` is taken
 * for the header's: a curl before 8.23 took a name cut short, and
 * wget 1.25 does (`--hea=Host: …` sent that host, measured).
 */
const HOST_HEADER =
	/^(?:-[a-z0-9#]*H|--(?:expand-)?h[\w.-]*=)?\s*host\s*:\s*([a-z0-9.-]+)/i;

/** Google's hosts whose every write is over a project: the organization's groups, people and roles. */
const HOSTS_ABOVE = /^(?:cloudidentity|admin)\.googleapis\.com$/;

/** Google's hosts that keep objects, whose names are whatever a person called them. */
const KEEPS_OBJECTS = /(?:^|\.)storage\.googleapis\.com$/;

/** The same people and groups by their path, on whichever of Google's hosts answers it. */
const DIRECTORY = /^\/(?:(?:upload|batch)\/)*(?:admin|groups\/v1)(?:\/|$)/i;

/** The one `admin/` that is a project's own: how its people sign in. */
const PROJECTS_OWN = /^\/admin\/v\d\w*\/projects\/[^/]/i;

/**
 * How an address names what stands over every project, in its path
 * or in what follows it (`?parent=organizations/1`).
 */
const NAMES_ABOVE =
	/(?:^|[/=:,])(?:organizations|folders|billingAccounts|tagKeys|tagValues|tagBindings|workforcePools|accessPolicies)(?:[/:?#&,]|$)/i;

/**
 * The rules compute keeps for an organization or a folder, which its
 * address names by a number alone; a project's own are under
 * `projects/`.
 */
const RULES_ABOVE =
	/(?:^|\/)locations\/global\/(?:firewallPolicies|securityPolicies)(?:[/:?#]|$)/i;

/** Where a path goes on to name one project, and what follows is that project's. */
const IN_A_PROJECT = /\/projects\/[^/?#]/i;

/**
 * A host of Google's by the name its calls have: in small letters,
 * the same call being answered behind `clients6.google.com`, behind a
 * name that begins `content-` and behind one with `mtls` in it.
 */
function apiOf(host: string): string {
	return host
		.toLowerCase()
		.replace(/\.$/, "")
		.replace(/(^|\.)clients6\.google\.com$/, "$1googleapis.com")
		.replace(/^content-/, "")
		.replace(/\.mtls\.googleapis\.com$/, ".googleapis.com");
}

/** A path as a server walks it: no empty part, no `.`, and each `..` taking the part before it. */
function flattened(path: string): string {
	const parts: string[] = [];
	for (const part of path.split("/")) {
		if (part === "" || part === ".") continue;
		if (part === "..") parts.pop();
		else parts.push(part);
	}
	return `/${parts.join("/")}`;
}

/**
 * A path as curl sends it (measured against curl 8.23 on 6 December):
 * each `.` part dropped and each `..` taking the part before it, an
 * empty one too, a dot written as itself or as `%2e`. No other
 * `%XX` is read, so `%2F` parts nothing.
 */
function sentByCurl(path: string): string {
	const parts: string[] = [];
	for (const part of path.split("/").slice(1)) {
		const dots = part.replace(/%2e/gi, ".");
		if (dots === ".") continue;
		if (dots === "..") parts.pop();
		else parts.push(part);
	}
	return `/${parts.join("/")}`;
}

/**
 * What `namesAbove` asks of a host of Google's, and nothing else of
 * it: whether it keeps objects, whether its every write is over a
 * project, or neither. A rule for another host goes here alone, so
 * the hosts a call's headers say are still told apart by it.
 */
type HostKind = "objects" | "above" | "other";

/** The kind of a host of Google's, by the name its calls have. */
function kindOf(host: string): HostKind {
	if (KEEPS_OBJECTS.test(host)) return "objects";
	if (HOSTS_ABOVE.test(host)) return "above";
	return "other";
}

/** Whether what follows a Google host of this kind in an address names what stands over every project. */
function namesAbove(kind: HostKind, rest: string): boolean {
	if (kind === "objects") return false;
	if (kind === "above") return true;
	// The braces and brackets of curl's lists and ranges, which name
	// each address the call makes, are read as nothing.
	const written = rest.replace(/[{}[\]]/g, "");
	const named = unescaped(written);
	// A path's `..` takes back what came before it, a project's name
	// too: as a server walks it once each `%XX` is read, as curl
	// walks it before it is sent, and as a server then walks that.
	const sent = unescaped(sentByCurl(written.replace(/[?#].*$/s, "")));
	const walks = [
		flattened(named.replace(/[?#].*$/s, "")),
		sent,
		flattened(sent),
	];
	if (walks.some((flat) => DIRECTORY.test(flat) && !PROJECTS_OWN.test(flat)))
		return true;
	const own = IN_A_PROJECT.exec(named);
	if (NAMES_ABOVE.test(own ? named.slice(0, own.index) : named)) return true;
	return walks.some((flat) => {
		const inside = IN_A_PROJECT.exec(flat);
		const walked = inside ? flat.slice(0, inside.index) : flat;
		return NAMES_ABOVE.test(walked) || RULES_ABOVE.test(walked);
	});
}

/**
 * The kinds of the hosts of Google's among those given, each once:
 * all `namesAbove` asks of a host. However many hosts a call's
 * headers say, each of its addresses is then read at four at most,
 * its own host's kind and the three there are, so the reading's
 * cost grows with the call's length and not by its square.
 */
function apart(hosts: readonly string[]): HostKind[] {
	const kinds = new Set<HostKind>();
	for (const host of hosts.map(apiOf)) {
		if (!/(?:^|\.)googleapis\.com$/.test(host)) continue;
		kinds.add(kindOf(host));
	}
	return [...kinds];
}

/**
 * Whether a call of curl, wget, httpie or xh that is no read is to
 * an address of Google's that names what stands over every project.
 * Every word is looked at, and what an option holds past its `=`,
 * since an option unknown here may hold the address; a `Host` header
 * may name the host for every address of the call, as Google's front
 * answers by it, so an address is read at its own host and at each
 * one a header says.
 */
export function isHttpAbove(words: readonly string[]): boolean {
	const said = apart(
		words.flatMap((word) => HOST_HEADER.exec(word)?.[1] ?? []),
	);
	return words.some((word) => {
		const text = /^--[\w-]+=(.*)$/s.exec(word)?.[1] ?? word;
		const parts = ADDRESS.exec(text);
		if (!parts) return false;
		return [...apart([unescaped(parts[1] ?? "")]), ...said].some((kind) =>
			namesAbove(kind, parts[2] ?? ""),
		);
	});
}

/** Whether a host is Google's: one of its own names or its registries'. */
function googles(host: string | undefined): boolean {
	return /(?:^|\.)(?:googleapis\.com|gcr\.io|pkg\.dev)$/.test(
		apiOf((host ?? "").replace(/:\d*$/, "")),
	);
}

/** What an option unknown here may hold past its `=`, or the word itself. */
function held(word: string): string {
	return /^--[\w-]+=(.*)$/s.exec(word)?.[1] ?? word;
}

/**
 * Each piece of each word, parted at its blanks and its lines' ends.
 * A second request says its own host past a line's end, as a `Host`
 * line or in its first, so each piece is read for one, and one that
 * opens `Host:` by what stands after that.
 */
export function piecesOf(words: readonly string[]): string[] {
	return words.flatMap((word) =>
		word.split(/\s+/).map((piece) => piece.replace(/^host:/i, "")),
	);
}

/**
 * Whether a call names a host of Google's, in a word of it or in
 * what an option holds past its `=`. A `Host` header is read so
 * as a piece of its own (`piecesOf`).
 */
export function namesGoogles(words: readonly string[]): boolean {
	return words.some((word) => googles(hostWritten(held(word))));
}

/**
 * Whether a curl call that isn't read as curl sends it (`isCurlUnread`,
 * cloud-http.ts) may go to Google's. It may where a header of the
 * call names a host of Google's; where it fills in an option that
 * is no body, which may name a host; where it fills in a body and a
 * word of the call ends its host as Google's do, since the body may
 * name any project there; and where an address it fills in, or a
 * word it makes more addresses of than are read, has a host that is
 * Google's, or holds before its path a `{` or a `[` with a `-`
 * before its `]`; and where a second request may ride behind one
 * of its own (`curlSplits`: a line's end, a blank in a method or
 * a body's length said for curl) and a word of the call has a host of
 * Google's, or names one past a blank or a line's end, since the
 * second request goes where the first does, or where its own
 * `Host` line says. Google's here are
 * its own names and its registries',
 * where a path names a project too. What such a call does there
 * can't be said, so a change is held to reach every production
 * project.
 */
export function mayBeGoogles(words: readonly string[]): boolean {
	const { addresses, options } = curlFilled(words);
	const over = curlOverSpread(words);
	const splits = curlSplits(words);
	if (addresses.length + options.length + over.length === 0 && !splits)
		return false;
	if (words.some((word) => googles(HOST_HEADER.exec(word)?.[1]))) return true;
	// A body curl fills in names no host. Any other option it fills in
	// may: curl 8.23 sent the header a variable's line break added.
	const bodies = options.filter((name) =>
		/^(data[\w-]*|json|form|form-string)$/.test(name),
	);
	if (bodies.length < options.length) return true;
	const sent = () => [
		...words,
		...curlAddresses(words),
		...(splits ? piecesOf(words) : []),
	];
	if (
		(bodies.length > 0 || splits) &&
		sent().some((word) => googles(hostWritten(held(word))))
	)
		return true;
	// A fill may end the host before an `@`, and curl fills an address
	// in before it spreads it: curl 8.23 made two hosts of `{h/a,{{e}}`
	// where `e` held `i/b}`. So a host that opens a list, a range or a
	// fill may be any; brackets round no `-` are a host by its numbers.
	const mayBe = (address: string) => {
		const before = /^(?:[a-z][a-z0-9+.-]*:\/{1,3})?[^/?#]*/i.exec(address)?.[0];
		return /\{|\[[^\][-]*-/.test(before ?? "") || googles(hostWritten(address));
	};
	return [...over, ...addresses].some((word) => mayBe(held(word)));
}
