/**
 * The production cloud gate's judgement of one request to Google, for
 * a door that makes the request itself: it keeps the token, and what
 * reaches it is a method, a host and a path, not a program's words.
 * So there is no flag to read two ways and no script to follow. The
 * project is in the path, and what the call does is its method and
 * the verb its path ends in.
 *
 * A read is sent. A change is sent and recorded. A grave change to a
 * production project (a delete, a change to who may reach it, to its
 * identities, keys or secrets) is for the person to say. A request
 * that yields a credential is refused, whoever says, but a token for
 * a service account seated with the door.
 *
 * Pure: the caller parses the request, splits a batch into its parts,
 * fetches a bucket's project where one is asked for, and acts on the
 * verdict. It reads no response.
 */

import { type ReadBudget, ReadBudgetSpent } from "./cloud-shell.ts";
import { isGraveSql } from "./cloud-sql.ts";
import {
	namedProjects,
	type ProductionProject,
} from "./production-cloud-gate.ts";

/** One request as the door parsed it. */
export interface CloudRequest {
	/** The method, as sent. */
	readonly method: string;
	/** The method an `X-HTTP-Method-Override` header names, if any. */
	readonly override?: string;
	/** The host it is for, with no port. */
	readonly host: string;
	/** The path and query, as sent. */
	readonly target: string;
	/**
	 * Its JSON, where it has any: the whole body, or the part of an
	 * upload that says where the rest goes.
	 */
	readonly body?: string;
	/** Whether it has JSON the door didn't read, as when too long. */
	readonly unread?: boolean;
	/** The requests a batch holds, where this is one and it was split. */
	readonly parts?: readonly CloudRequest[];
}

/** What a door judges requests against. */
export interface RequestJudgement {
	/** The person's production projects. */
	readonly projects: readonly ProductionProject[];
	/** Service accounts a token may be made for: the seated list. */
	readonly tokensFor: readonly string[];
	/** The project of each bucket looked up so far, by the bucket's name. */
	readonly buckets: ReadonlyMap<string, string>;
}

/** A change as the record and the person are told it. */
export interface RequestChange {
	/** The project it lands in, where the request says. */
	readonly project?: string;
	/** Whether it lands in, or names, a production project. */
	readonly production: boolean;
	/** The method and the path, with no query and no body. */
	readonly what: string;
}

/** What a door does with a request. */
export type RequestVerdict =
	/** Sent on with the token; `recorded` holds what it changes. */
	| { readonly pass: true; readonly recorded: readonly RequestChange[] }
	/** Not sent: a grave change to production, for the person to say. */
	| { readonly pass: false; readonly ask: RequestChange }
	/** Not sent, whoever says: why. */
	| { readonly pass: false; readonly refused: string }
	/** Not judged yet: whose this bucket is must be fetched first. */
	| { readonly pass: false; readonly bucket: string };

/** The most reading one request's SQL may cost, as a door call's may. */
const MOST_READING = 6_000_000;

/** The most requests one batch may hold, as Google's own limit is. */
const MOST_PARTS = 1000;

/** Hosts the token is put on a request to. */
const GOOGLE_API = /^([a-z0-9-]+\.)*googleapis\.com$/;

/** Hosts whose every answer is a credential. */
const CREDENTIAL_HOST =
	/^(sts|oauth2|securetoken|identitytoolkit|iamcredentials)\.googleapis\.com$/;

/** Paths that yield a credential, or have a key sign. */
const CREDENTIAL_PATH =
	/^\/oauth2\/|\/keyString$|:(generateAccessToken|generateIdToken|signBlob|signJwt)$/;

/** Paths where a POST makes a new secret key. */
const NEW_KEY = /\/serviceAccounts\/[^/]+\/keys$|\/hmacKeys$/;

/** The one call that makes a token for a service account. */
const MAKES_TOKEN =
	/^\/v1\/projects\/-\/serviceAccounts\/([^/:]+):generateAccessToken$/;

/** Verbs a POST's path ends in that only read. */
const READ_VERB =
	/:(getIamPolicy|getAncestry|getEffective[A-Za-z]*|testIamPermissions|search[A-Za-z]*|list[A-Za-z]*|lookup[A-Za-z]*|batchGet[A-Za-z]*|runQuery|runAggregationQuery|query|read|streamingRead|tail|analyze[A-Za-z]*)$|\/(getIamPolicy|testIamPermissions)$/;

/** Verbs that delete, or change who may reach a resource. */
const GRAVE_VERB =
	/[:/](setIamPolicy|setServiceAccount|setCommonInstanceMetadata|(delete|batchDelete|purge|destroy|disable)[A-Za-z]*|remove[A-Z][A-Za-z]*)$|\/(iam|acl|defaultObjectAcl|hmacKeys|users)(\/[^/]+)?$/;

/** Hosts where any change is one to identities, keys or secrets. */
const ACCESS_HOST =
	/^(iam|cloudkms|secretmanager|apikeys|oslogin|iap|accesscontextmanager)\.googleapis\.com$/;

/** Words in a body that set who may log in, or let anyone in. */
const ACCESS_WORD =
	/ssh-keys|block-project-ssh-keys|enable-oslogin|allUsers|allAuthenticatedUsers/;

/** Paths whose body is SQL to run, and where in the body it is. */
const SQL_CALLS: readonly (readonly [RegExp, (body: Json) => Json])[] = [
	[/\/queries$/, (body) => field(body, "query")],
	[/:(executeSql|executeStreamingSql)$/, (body) => field(body, "sql")],
	[
		/\/jobs$/,
		(body) => {
			const job = field(field(body, "configuration"), "query");
			return field(job, "destinationTable") === undefined
				? field(job, "query")
				: undefined;
		},
	],
];

/** SQL that reads: one statement, a SELECT, after any comments. */
const SQL_READS =
	/^\s*(?:(?:--|#)[^\n]*\n\s*|\/\*(?:[^*]|\*(?!\/))*\*\/\s*)*\(*\s*(?:SELECT|WITH)\b[^;]*;?\s*$/i;

/** A segment that names whose a resource is, once decoded. */
const OWNER_NAME = /^[A-Za-z0-9._@:~-]+$/;

/** Segments after which the next one names whose a resource is. */
const OWNER_KEY = /^(projects|b|serviceAccounts|folders|organizations)$/;

/** A parsed body. */
type Json = unknown;

/**
 * What a door does with `request`: sends it, asks, refuses, or first
 * needs a bucket's project.
 */
export function judgeCloudRequest(
	request: CloudRequest,
	judgement: RequestJudgement,
): RequestVerdict {
	return judge(request, judgement, { left: MOST_READING }, false);
}

function judge(
	request: CloudRequest,
	judgement: RequestJudgement,
	budget: ReadBudget,
	inBatch: boolean,
): RequestVerdict {
	const host = request.host.toLowerCase();
	if (!GOOGLE_API.test(host)) {
		return refuse("the token isn't put on a request to another host");
	}
	const path = plainPath(request.target);
	if (path === undefined) return refuse("its path could be read two ways");
	if (/^\/batch(\/|$)/.test(path)) {
		return inBatch
			? refuse("a batch within a batch")
			: judgeBatch(request, judgement, budget);
	}
	const methods = [request.method, request.override ?? request.method].map(
		(method) => method.toUpperCase(),
	);
	const body = request.unread === true ? undefined : parsed(request.body);
	const unread = request.unread === true || (hasBody(request) && !body);
	const account = MAKES_TOKEN.exec(path)?.[1];
	if (host === "iamcredentials.googleapis.com" && account !== undefined) {
		const what = `a token for ${account}`;
		return methods.every((method) => method === "POST") &&
			judgement.tokensFor.includes(account) &&
			!unread &&
			livesAnHour(field(body, "lifetime"))
			? { pass: true, recorded: [{ production: false, what }] }
			: refuse("a token is made only for the accounts seated with the door");
	}
	const makesKey = methods.includes("POST") && NEW_KEY.test(path);
	if (CREDENTIAL_HOST.test(host) || CREDENTIAL_PATH.test(path) || makesKey) {
		return refuse("it yields a credential");
	}
	if (methods.every((method) => reads(method, path, body, budget))) {
		return { pass: true, recorded: [] };
	}
	const where = projectOf(host, path, request.target, judgement);
	if ("bucket" in where) return { pass: false, bucket: where.bucket };
	const query = request.target.split("?")[1] ?? "";
	const asked = decoded(query) ?? query;
	const text = [...strings(body), asked].join("\n");
	const production =
		isProduction(where.project, judgement.projects) ||
		namedProjects(text, judgement.projects).length > 0;
	const change = {
		...(where.project === undefined ? {} : { project: where.project }),
		production,
		what: `${[...new Set(methods)].join(" as ")} ${host}${path}`,
	};
	const grave =
		methods.includes("DELETE") ||
		GRAVE_VERB.test(path) ||
		ACCESS_HOST.test(host) ||
		ACCESS_WORD.test(text) ||
		// A body the door couldn't read may hold any of these.
		unread ||
		gravelyReads(text, budget);
	// A grave change that names no project can't be shown not to be
	// production's: a folder's or an organisation's policy holds them all.
	return grave && (production || where.project === undefined)
		? { pass: false, ask: change }
		: { pass: true, recorded: [change] };
}

/** A batch's verdict: its parts', the first not sent deciding. */
function judgeBatch(
	request: CloudRequest,
	judgement: RequestJudgement,
	budget: ReadBudget,
): RequestVerdict {
	const { parts } = request;
	if (parts === undefined || parts.length > MOST_PARTS) {
		return refuse("a batch the door couldn't split into its requests");
	}
	const recorded: RequestChange[] = [];
	for (const part of parts) {
		const verdict = judge(part, judgement, budget, true);
		if (!verdict.pass) return verdict;
		recorded.push(...verdict.recorded);
	}
	return { pass: true, recorded };
}

function refuse(refused: string): RequestVerdict {
	return { pass: false, refused };
}

/**
 * The path of `target`, or nothing where the door and Google could
 * count its segments differently: an empty one, a dot one, a slash
 * escaped before any owner is named, or a segment naming whose the
 * resource is that isn't a plain name once decoded. A verb's colon
 * reads the same escaped. An object's name may hold any escape.
 */
function plainPath(target: string): string | undefined {
	const raw = target.split("?")[0] ?? "";
	if (/[?&][^=&]*(httpMethod|method-override)/i.test(target)) return undefined;
	if (!raw.startsWith("/") || /[\s\\#]|%00/i.test(raw)) return undefined;
	const segments = raw.slice(1).split("/");
	const plain: string[] = [];
	let owned = false;
	for (const [at, segment] of segments.entries()) {
		const last = at === segments.length - 1;
		if ((segment === "" && !last) || /^(\.|%2e){1,2}$/i.test(segment)) {
			return undefined;
		}
		const names = OWNER_KEY.test(segments[at - 1] ?? "");
		const read = names ? decoded(segment) : segment;
		if (read === undefined || (names && !OWNER_NAME.test(read))) {
			return undefined;
		}
		// A slash escaped before any owner is named could name one.
		if (!owned && !names && /%2f/i.test(segment)) return undefined;
		owned ||= names;
		plain.push(last ? read.replace(/%3a/gi, ":") : read);
	}
	return `/${plain.join("/")}`;
}

function decoded(segment: string): string | undefined {
	try {
		return decodeURIComponent(segment);
	} catch {
		return undefined;
	}
}

/** Whether `method` on `path` only reads. */
function reads(
	method: string,
	path: string,
	body: Json,
	budget: ReadBudget,
): boolean {
	if (method === "GET" || method === "HEAD" || method === "OPTIONS")
		return true;
	if (method !== "POST") return false;
	if (READ_VERB.test(path)) return true;
	const sql = SQL_CALLS.find(([call]) => call.test(path))?.[1](body);
	return (
		typeof sql === "string" && SQL_READS.test(sql) && !gravelyReads(sql, budget)
	);
}

/** Whether `text` holds grave SQL, or more than may be read. */
function gravelyReads(text: string, budget: ReadBudget): boolean {
	try {
		return isGraveSql(text, budget);
	} catch (error) {
		if (error instanceof ReadBudgetSpent) return true;
		throw error;
	}
}

/** A service account's project, from its address. */
const ACCOUNT_PROJECT =
	/@([a-z][a-z0-9-]+)\.iam\.gserviceaccount\.com$|^(?:service-)?(\d+)[-@]/;

/**
 * The project a request lands in: the one its path names, a service
 * account's own where the path leaves it out, a bucket's, which must
 * be known, or the one its query names, as a bucket's creation does.
 */
function projectOf(
	host: string,
	path: string,
	target: string,
	judgement: RequestJudgement,
): { project?: string } | { bucket: string } {
	const named = /\/projects\/([^/:]+)/.exec(path)?.[1];
	if (named !== undefined && named !== "-") return { project: named };
	const account = /\/serviceAccounts\/([^/:]+)/.exec(path)?.[1];
	if (account !== undefined) {
		const found = ACCOUNT_PROJECT.exec(account);
		const project = found?.[1] ?? found?.[2];
		return project === undefined ? {} : { project };
	}
	const bucket = /\/b\/([^/]+)/.exec(path)?.[1] ?? plainBucket(host, path);
	if (bucket !== undefined) {
		const known = judgement.buckets.get(bucket);
		return known === undefined ? { bucket } : { project: known };
	}
	const query = new URLSearchParams(target.split("?")[1] ?? "");
	const asked = query.get("project");
	return asked === null ? {} : { project: asked };
}

/**
 * The bucket of a request to storage's older API, which names it
 * first in the path or before the host, with no `/b/`.
 */
function plainBucket(host: string, path: string): string | undefined {
	const before = /^(.+)\.storage\.googleapis\.com$/.exec(host)?.[1];
	if (before !== undefined) return before;
	if (host !== "storage.googleapis.com") return undefined;
	const first = path.split("/")[1] ?? "";
	return /^(storage|upload|download|resumable|)$/.test(first)
		? undefined
		: first;
}

/** Whether a token asked for lives an hour at most, as one unasked does. */
function livesAnHour(lifetime: Json): boolean {
	if (lifetime === undefined) return true;
	const seconds =
		typeof lifetime === "string" ? /^(\d{1,6})s$/.exec(lifetime) : null;
	return seconds !== null && Number(seconds[1]) <= 3600;
}

/** Whether `request` came with a body to read. */
function hasBody(request: CloudRequest): boolean {
	return request.body !== undefined && request.body.trim() !== "";
}

/** Whether `project`, an id or a number, is one of the person's. */
function isProduction(
	project: string | undefined,
	projects: readonly ProductionProject[],
): boolean {
	return projects.some(
		(one) => one.id === project || (one.number ?? one.id) === project,
	);
}

/** `body` as JSON, or nothing where there is none or it isn't JSON. */
function parsed(body: string | undefined): Json {
	if (body === undefined || body.trim() === "") return undefined;
	try {
		const value = JSON.parse(body) as Json;
		return typeof value === "object" && value !== null ? value : undefined;
	} catch {
		return undefined;
	}
}

function field(value: Json, name: string): Json {
	return typeof value === "object" && value !== null && !Array.isArray(value)
		? (value as Record<string, Json>)[name]
		: undefined;
}

/** Every string `value` holds, its keys among them, at any depth. */
function strings(value: Json): string[] {
	const found: string[] = [];
	const waiting: Json[] = [value];
	while (waiting.length > 0) {
		const next = waiting.pop();
		if (typeof next === "string") found.push(next);
		else if (typeof next === "object" && next !== null) {
			// One at a time: a long list spread would be too many arguments.
			for (const [key, held] of Object.entries(next)) {
				if (!Array.isArray(next)) found.push(key);
				waiting.push(held);
			}
		}
	}
	return found;
}
