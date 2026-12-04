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

/**
 * Those whose change is over a project unless the call says the
 * project it is kept in: Security Command Center's by `--project`, a
 * tag's by a `--parent` that names one.
 */
const GCLOUD_GROUPS_EITHER: readonly (readonly string[])[] = [
	["scc"],
	["resource-manager", "tags"],
];

/** How a call says its change is one project's own. */
const IN_ONE_PROJECT = /^--project=.|^--parent=(?:.*\/)?projects\/[^/]/;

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
 * The room's door lets each by (`room-ask-gcloud.ts`), and a read
 * here changes nothing either.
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
): boolean {
	if (readsAbove(verbs)) return false;
	if (within(verbs, GCLOUD_GROUPS_ABOVE)) return true;
	if (within(verbs, GCLOUD_GROUPS_EITHER)) {
		const own = words.some(
			(word, at) =>
				IN_ONE_PROJECT.test(word) ||
				(/^--(?:project|parent)$/.test(word) &&
					IN_ONE_PROJECT.test(`${word}=${words[at + 1] ?? ""}`)),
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

/** A word that may be an address: an optional scheme, a host, and what follows it. */
const ADDRESS =
	/^(?:[a-z][a-z0-9+.-]*:\/{1,3})?(?:[^\s/@?#]*@)?([a-z0-9.-]+)(?::\d+)?([/?#].*)?$/is;

/** A header that names the host a call is for, whatever its address says. */
const HOST_HEADER = /^\s*host\s*:\s*([a-z0-9.-]+)/i;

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
	/(?:^|[/=:,])(?:organizations|folders|billingAccounts|tagKeys|tagValues|tagBindings|tagHolds|workforcePools|accessPolicies)(?:[/:?#&,]|$)/i;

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

/** `text` as a server reads it: each `%XX` as its character, where it is one. */
function unescaped(text: string): string {
	return text.replace(/%[0-9a-f]{2}/gi, (code) =>
		String.fromCharCode(Number.parseInt(code.slice(1), 16)),
	);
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

/** Whether what follows a Google host in an address names what stands over every project. */
function namesAbove(host: string, rest: string): boolean {
	if (KEEPS_OBJECTS.test(host)) return false;
	if (HOSTS_ABOVE.test(host)) return true;
	// The braces and brackets of curl's lists and ranges, which name
	// each address the call makes, are read as nothing.
	const named = unescaped(rest).replace(/[{}[\]]/g, "");
	const flat = flattened(named.replace(/[?#].*$/s, ""));
	if (DIRECTORY.test(flat) && !PROJECTS_OWN.test(flat)) return true;
	const own = IN_A_PROJECT.exec(named);
	if (NAMES_ABOVE.test(own ? named.slice(0, own.index) : named)) return true;
	const inside = IN_A_PROJECT.exec(flat);
	return RULES_ABOVE.test(inside ? flat.slice(0, inside.index) : flat);
}

/**
 * Whether a call of curl, wget, httpie or xh that is no read is to
 * an address of Google's that names what stands over every project.
 * Every word is looked at, and what an option holds past its `=`,
 * since an option unknown here may hold the address; a `Host` header
 * names the host for every address of the call, as Google's front
 * answers by it.
 */
export function isHttpAbove(words: readonly string[]): boolean {
	const said = words
		.map((word) => HOST_HEADER.exec(word)?.[1])
		.find((host) => host !== undefined);
	return words.some((word) => {
		const text = /^--[\w-]+=(.*)$/s.exec(word)?.[1] ?? word;
		const parts = ADDRESS.exec(text);
		if (!parts) return false;
		const host = apiOf(said ?? parts[1] ?? "");
		if (!/(?:^|\.)googleapis\.com$/.test(host)) return false;
		return namesAbove(host, parts[2] ?? "");
	});
}
