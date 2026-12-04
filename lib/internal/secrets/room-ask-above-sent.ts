/**
 * Which addresses of Google's own calls name what stands over every
 * project, as a fetching program sends them and the server reads
 * them (room-ask-sends.ts): an organization, a folder or a billing
 * account, named in the path before it names a project or in what
 * follows the path, the services whose every write stands above, and
 * the rules compute keeps for an organization (HBZALA's ruling on the
 * round on #2801, F, and its probes of #2804 and #2808).
 *
 * What a program puts in an address beside what the command writes
 * there (curl's `--get` data, a `name==value` word of httpie's or
 * xh's) is read as part of it: the address sent is the one that
 * counts, and the same address written out is refused.
 */

import { flattened, unescaped } from "./room-ask-held.ts";
import { hostOf, isAmong } from "./room-ask-host.ts";

/** Google's hosts for its cloud's own calls. */
const GOOGLE_APIS: readonly string[] = ["googleapis.com", "*.googleapis.com"];

/**
 * A host of Google's by the name its calls have: the same call is
 * answered behind `clients6.google.com` and behind a name of
 * Google's that begins `content-` (the round on #2804, part B).
 */
function apiOf(authority: string): string {
	const host = hostOf(authority).replace(
		/(^|\.)clients6\.google\.com$/,
		"$1googleapis.com",
	);
	return host.endsWith(".googleapis.com")
		? host.replace(/^content-/, "")
		: host;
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
const PROJECTS_OWN = /^\/admin\/v\d\w*\/projects\/(?!\.*(?:\/|$))[^/]/i;

/**
 * How a path ends where Google reads with a POST: who may reach a
 * thing, and what the caller may do to it.
 */
const READS_BY_POST = /:(?:getIamPolicy|testIamPermissions)$/;

/** A space or a control character, which no address Google reads holds: such a path is read as no read. */
const NO_ADDRESS = /[\s\p{Cc}]/u;

/**
 * Those of them that keep objects, whose names are whatever a person
 * called them (`b/x/o/folders/y`), and nothing over a project. A
 * host is one by the name written: a front that carries storage's
 * name (`content-storage.googleapis.com`) answers Google's other
 * calls, and is read as they are (the round on #2808, F19).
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

/**
 * Where a path goes on to name one project, and what follows is that
 * project's. Dots alone name none: each program takes a lone dot out
 * before it sends, so `projects/.` is sent as `projects/`, the call
 * for every project (measured on curl 8.23, wget 1.25.0, httpie
 * 3.2.4 and xh 0.26.3; the second round on #2817).
 */
const IN_A_PROJECT = /\/projects\/(?!\.*(?:[/?#]|$))[^/?#]/i;

/**
 * An address as written, and as a program that reads it by the web's
 * rules sends it: xh reads a backslash for a slash (the round on
 * #2808, F2). A tab, which it takes out, is refused before this.
 */
export function asSent(address: string): string[] {
	const web = address.replaceAll("\\", "/");
	return web === address ? [address] : [address, web];
}

/**
 * The call of Google's cloud `address` is, as one program reads it:
 * its host by the name its calls have, and what follows the host. A
 * host that keeps objects is none, and nothing where the address is
 * no call of Google's.
 */
function googlesCall(
	address: string,
): { host: string; rest: string } | undefined {
	// Whatever follows the host, a mark that ends a line among it
	// (U+2028), which is no end of the address.
	const parts = /^(?:[a-z][a-z0-9+.-]*:\/\/)?([^/?#]*)(.*)$/is.exec(address);
	const written = parts?.[1] ?? "";
	const host = apiOf(written);
	return !isAmong(host, GOOGLE_APIS) || isAmong(written, KEEPS_OBJECTS)
		? undefined
		: { host, rest: parts?.[2] ?? "" };
}

/**
 * Whether `address` is one of Google's that names what stands over
 * every project. A
 * name is read as the server reads it, each `%XX` as its letter, and
 * as each program sends the address (`asSent`). A name in the path
 * counts only before the path names a project
 * (`projects/x/locations/y/folders/z` is that project's), the
 * directory's paths aside, which are an organization's wherever they
 * lead; what follows the path is read whole where the path names no
 * project (the round on #2808, F16).
 */
export function namesAbove(address: string): boolean {
	return asSent(address).some((one) => {
		const call = googlesCall(one);
		if (call === undefined) return false;
		const { host } = call;
		const named = unescaped(call.rest);
		const path = named.replace(/[?#].*$/s, "");
		if (READS_BY_POST.test(path) && !NO_ADDRESS.test(path)) return false;
		if (isAboveWhole(host)) return true;
		const flat = flattened(path);
		if (DIRECTORY.test(flat) && !PROJECTS_OWN.test(flat)) return true;
		const within = IN_A_PROJECT.exec(path);
		if (NAMES_ABOVE.test(within ? path.slice(0, within.index) : named)) {
			return true;
		}
		const inside = IN_A_PROJECT.exec(flat);
		return RULES_ABOVE.test(inside ? flat.slice(0, inside.index) : flat);
	});
}

/**
 * A service's name as a call by its RPC name writes it: parts with
 * dots between, the last starting with a capital
 * (`google.iam.v1.IAMPolicy`). A bucket named as a domain has a dot
 * too, and no capital anywhere, so a write to `my.bucket/Report.pdf`
 * at a name of storage's that `KEEPS_OBJECTS` doesn't know is no
 * call by its RPC name (the first round on #2820). The guardian's
 * own check asks only for the dot, since it knows storage's hosts.
 */
const SERVICE = /\.[A-Z][^.]*$/;

/**
 * Whether `address` is one of Google's calls by its RPC name: a path
 * that holds `$rpc`, or that is a service and a method and no more
 * (`google.cloud.resourcemanager.v3.Folders/DeleteFolder`). Such a
 * call names what it changes in its body alone, so its address says
 * nothing of where it stands (lib/core/internal/guardian's
 * cloud-request-path.ts refuses it for the same; the second round on
 * #2817). Read as the server reads it, each `%XX` as its letter,
 * and with the path ended before that and after, since a `?` may be
 * written by its number. A dot alone is no part: each program takes
 * one at the path's end out before it sends.
 */
export function byRpcName(address: string): boolean {
	return asSent(address).some((one) => {
		const call = googlesCall(one);
		if (call === undefined) return false;
		const ended = (path: string): string => path.replace(/[?#].*$/s, "");
		return [unescaped(ended(call.rest)), ended(unescaped(call.rest))].some(
			(path) => {
				const parts = flattened(path)
					.split("/")
					.filter((part) => part !== "" && part !== ".");
				const [first = "", second = ""] = parts;
				return (
					parts.some((part) => part.toLowerCase() === "$rpc") ||
					(parts.length === 2 && SERVICE.test(first) && /^[A-Z]/.test(second))
				);
			},
		);
	});
}

/**
 * Whether `address` names what stands over every project once `data`
 * is put in it: after a `?`, or after an `&` where it holds one
 * (measured on curl 8.23 and httpie 3.2.4, which join it so).
 */
export function namesAboveWith(address: string, data: string): boolean {
	return namesAbove(`${address}${address.includes("?") ? "&" : "?"}${data}`);
}

/**
 * Whether what is put in `address` could make it name what stands
 * over every project: one of Google's calls, none that keeps objects,
 * whose path names no project and is no read by a POST, since what
 * follows such a path is the project's or the read's (`namesAbove`).
 * Asked of a file's content, which the command doesn't show.
 */
export function mayNameAboveBy(address: string): boolean {
	return namesAboveWith(address, "x=organizations/1");
}
