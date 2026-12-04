/**
 * The production cloud gate's judgement of one request to Google, for
 * a door that makes the request itself: it keeps the token, and what
 * reaches it is a method, a host and a path, not a program's words.
 * So there is no flag to read two ways and no script to follow. Whose
 * the resource is stands in the path, and what the call does is its
 * method, the verb its path ends in and the fields it sets.
 *
 * A read is sent. A change is sent and recorded. A grave change (a
 * delete, a change to who may reach a resource, to identities, keys
 * or secrets) is for the person to say where it is production's, or
 * where nothing shows whose it is. A request that yields a credential
 * is refused, whoever says, but a token for a service account seated
 * with the door.
 *
 * Refused as not judged: a call by its RPC name, a change through
 * storage's older API (which takes access in headers the door doesn't
 * hand over), and a cluster's own API behind a Google host. Not
 * claimed: that a plain change can't lead to a grave one. A job that
 * Google runs later as another identity, a machine's start-up script
 * and a delete under a verb or a field not listed here are recorded
 * as the plain changes they look like. No response is read.
 *
 * Pure: the caller parses the request, splits a batch into its parts,
 * fetches a bucket's project where one is asked for, and acts on the
 * verdict.
 */

import { isRecord } from "../../../internal/record.ts";
import {
	isObject,
	isRpc,
	lastOf,
	type Place,
	placeOf,
	queryOf,
	readingsOf,
	type Segments,
} from "./cloud-request-path.ts";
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
	/**
	 * What an `X-HTTP-Method-Override` header holds, as sent: every
	 * value joined, where it came more than once.
	 */
	readonly override?: string;
	/** The host it is for, with no port. */
	readonly host: string;
	/** The path and query, as sent. */
	readonly target: string;
	/**
	 * Its fields as JSON, where they came as JSON: the whole body, or
	 * the part of an upload that says where the rest goes.
	 */
	readonly body?: string;
	/**
	 * Whether it has fields the door doesn't hand over as JSON: a body
	 * too long to read, or one of another kind (protobuf, XML, a form).
	 * The bytes an upload stores are not fields.
	 */
	readonly unread?: boolean;
	/** The requests a batch holds, where this is one and it was split. */
	readonly parts?: readonly CloudRequest[];
}

/** What a door judges requests against. */
export interface RequestJudgement {
	/** The person's production projects, each with its number. */
	readonly projects: readonly ProductionProject[];
	/** Service accounts a token may be made for: the seated list. */
	readonly tokensFor: readonly string[];
	/**
	 * The project of each bucket looked up so far, by the bucket's
	 * name: its id or its number, or nothing where none was found.
	 */
	readonly buckets: ReadonlyMap<string, string | undefined>;
}

/** A change as the record and the person are told it. */
export interface RequestChange {
	/** The project it lands in, where the path says. */
	readonly project?: string;
	/** Whether it lands in, or names, a production project. */
	readonly production: boolean;
	/** The method and the path, with no query and no body. */
	readonly what: string;
	/** Why the person is asked about it, where they are. */
	readonly why?: string;
}

/** What a door does with a request. */
export type RequestVerdict =
	/** Sent on with the token; `recorded` holds what it changes. */
	| { readonly pass: true; readonly recorded: readonly RequestChange[] }
	/**
	 * Not sent unless the person says: `ask` holds every grave change
	 * in it, and `recorded` what else a yes sends.
	 */
	| {
			readonly pass: false;
			readonly ask: readonly RequestChange[];
			readonly recorded: readonly RequestChange[];
	  }
	/** Not sent, whoever says: why. */
	| { readonly pass: false; readonly refused: string }
	/**
	 * Not judged yet: whose this bucket is must be fetched first, and
	 * kept in `buckets` with no project where the fetch finds none.
	 */
	| { readonly pass: false; readonly bucket: string };

/** The most reading one request's text may cost, as a door call's may. */
const MOST_READING = 6_000_000;

/** The most requests one batch may hold, as Google's own limit is. */
const MOST_PARTS = 1000;

/** The most buckets one request may have looked up. */
const MOST_BUCKETS = 16;

/** Hosts the token is put on a request to. */
const GOOGLE_API = /^([a-z0-9_-]+\.)+googleapis\.com$/;

/** Methods the door knows; any other is refused. */
const METHODS = new Set([
	"GET",
	"HEAD",
	"OPTIONS",
	"POST",
	"PUT",
	"PATCH",
	"DELETE",
]);

/** Methods that only read. */
const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Services whose every answer is a credential. */
const CREDENTIAL_SERVICES = [
	"sts",
	"oauth2",
	"securetoken",
	"identitytoolkit",
	"iamcredentials",
];

/** Services where any change is one to identities, keys or secrets. */
const ACCESS_SERVICES = [
	"iam",
	"cloudkms",
	"secretmanager",
	"apikeys",
	"oslogin",
	"iap",
	"accesscontextmanager",
];

/** Verbs that yield a credential, or have a key sign. */
const CREDENTIAL_VERB =
	/^(generateAccessToken|generateIdToken|signBlob|signJwt)$/i;

/** Verbs a POST's path ends in, after a colon, that only read. */
const READ_VERB =
	/^(getIamPolicy|getAncestry|getEffective[A-Za-z]*|testIamPermissions|search[A-Za-z]*|list[A-Za-z]*|lookup[A-Za-z]*|batchGet[A-Za-z]*|runQuery|runAggregationQuery|query|read|streamingRead|tail|analyze[A-Za-z]*)$/;

/** Verbs a POST's path ends in, after a slash, that only read. */
const READ_WORD = /^(getIamPolicy|testIamPermissions)$/;

/** Verbs that delete, or change who may reach a resource. */
const GRAVE_VERB =
	/^(setIamPolicy|setServiceAccount|setCommonInstanceMetadata|(delete|batchDelete|bulkDelete|purge|destroy|disable|drop|truncate|wipe|erase|remove)[A-Za-z]*)$/i;

/** Resources that are who may reach something, last or next to last. */
const ACCESS_RESOURCE = /^(iam|acl|defaultObjectAcl|hmacKeys|users)$/;

/** Fields, in a body or a query, that set access or delete. */
const GRAVE_FIELDS = new Set([
	"acl",
	"defaultObjectAcl",
	"predefinedAcl",
	"predefinedDefaultObjectAcl",
	"destinationPredefinedAcl",
	"access",
	"bindings",
	"iamConfiguration",
	"lifecycle",
	"delete",
	"deleteAllDataFromTable",
	"deleteFromRowRange",
]);

/** Words in a body that set who may log in, or let anyone in. */
const ACCESS_WORD =
	/ssh-keys|windows-keys|enable-oslogin|allUsers|allAuthenticatedUsers/;

/** A query's key that puts another method, or a header, in the request. */
const NAMES_METHOD = /httpmethod|method-override|httpheaders/i;

/** A bucket a body names by its address. */
const BUCKET_NAMED = /gs:\/\/([a-z0-9][a-z0-9._-]{1,220})/g;

/** SQL that names what it changes by an escape, or builds it as it runs. */
const SQL_HIDES_NAMES = /\\[xXuU0-7]|\bEXECUTE\s{1,8}IMMEDIATE\b/i;

/** A service account's project, from its address. */
const ACCOUNT_PROJECT =
	/@([a-z][a-z0-9-]+)\.iam\.gserviceaccount\.com$|^(?:service-)?(\d+)[-@]/;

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
	const { projects } = judgement;
	if (projects.length === 0 || projects.some((one) => one.number === undefined))
		return refuse(
			"the door's list of production projects is empty, or one has no number",
		);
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
	const methods = methodsOf(request);
	if (methods === undefined) {
		return refuse("its method, or the one a header names, isn't one method");
	}
	const { target } = request;
	const cut = target.indexOf("?");
	const raw = cut < 0 ? target : target.slice(0, cut);
	const query = queryOf(cut < 0 ? "" : target.slice(cut + 1));
	if (!/^\/[!-~]*$/.test(target) || /[\\#]/.test(target) || !query) {
		return refuse("its path could be read two ways");
	}
	if (query.some(([key]) => NAMES_METHOD.test(key))) {
		return refuse("its query names a method or a header");
	}
	const place = placeOf(host, raw);
	if (place.services.has("connectgateway")) {
		return refuse("a cluster's own API isn't judged by this door");
	}
	if (place.older) return judgeOlderStorage(methods, query);
	const readings = readingsOf(raw, place.buckets);
	if (readings === undefined) return refuse("its path could be read two ways");
	if (readings.some((segments) => segments[0] === "batch")) {
		return inBatch
			? refuse("a batch within a batch")
			: judgeBatch(request, judgement, budget);
	}
	if (readings.some(isRpc)) {
		return refuse("a call by its RPC name isn't judged: use its REST path");
	}
	const body = parsed(request.body);
	const unread = request.unread === true || (hasBody(request) && !body);
	const call: Call = { methods, place, readings, query, body, unread };
	const what = `${methods.join(" as ")} ${host}${raw}`;
	const token = judgeToken(call, judgement);
	if (token !== undefined) return token;
	if (readings.some((segments) => yieldsCredential(segments, methods))) {
		return refuse("it yields a credential");
	}
	if (CREDENTIAL_SERVICES.some((service) => place.services.has(service))) {
		return refuse("it yields a credential");
	}
	if (methods.every((method) => reads(method, call, budget))) {
		return { pass: true, recorded: [] };
	}
	return judgeChange(call, what, judgement, budget);
}

/** A request read: what the rules after its parsing ask of it. */
interface Call {
	readonly methods: readonly string[];
	readonly place: Place;
	readonly readings: readonly Segments[];
	readonly query: readonly (readonly [string, string])[];
	readonly body: Json;
	readonly unread: boolean;
}

/** A change's verdict: whose it is, and whether it is grave. */
function judgeChange(
	call: Call,
	what: string,
	judgement: RequestJudgement,
	budget: ReadBudget,
): RequestVerdict {
	const fields = [...strings(call.body), ...call.query.flat()];
	const said = fields.join("\n");
	const paths = call.readings.map((one) => one.join("/"));
	const owners = ownersOf(call, said);
	const buckets = [...owners.buckets, ...owners.named];
	const wanted = buckets.find((one) => !judgement.buckets.has(one));
	if (wanted !== undefined && buckets.length <= MOST_BUCKETS) {
		return { pass: false, bucket: wanted };
	}
	const held = owners.buckets.map((one) => judgement.buckets.get(one));
	const named = owners.named.map((one) => judgement.buckets.get(one));
	const all = [...owners.projects, ...held];
	const production =
		[...all, ...named].some((one) => isProduction(one, judgement.projects)) ||
		namedProjects([...paths, said].join("\n"), judgement.projects).length > 0;
	const [project] = all;
	const grave = graveIn(call, fields, said, budget);
	const unsure =
		unsureOf(call, owners, held) ??
		(grave.sql && SQL_HIDES_NAMES.test(said)
			? "its SQL names what it changes by an escape, or as it runs"
			: undefined);
	const change = {
		...(project === undefined ? {} : { project }),
		production,
		what,
	};
	if (grave.why.length === 0 || !(production || unsure !== undefined)) {
		return { pass: true, recorded: [change] };
	}
	// A grave change not shown to be another project's can't be shown
	// not to be production's: a folder's policy holds every project's.
	const whose = production ? "it is production's" : unsure;
	const why = `${grave.why.join(", ")}; ${whose}`;
	return { pass: false, ask: [{ ...change, why }], recorded: [] };
}

/** Why `call` is grave, each reason once, and whether its SQL is one. */
function graveIn(
	call: Call,
	fields: readonly string[],
	said: string,
	budget: ReadBudget,
): { why: string[]; sql: boolean } {
	const { methods, place, readings, body, query } = call;
	const why: string[] = [];
	if (methods.includes("DELETE")) why.push("it deletes");
	const verb = readings.map(graveVerb).find((found) => found !== undefined);
	if (verb !== undefined) why.push(`its path ends in ${verb}`);
	if (ACCESS_SERVICES.some((service) => place.services.has(service))) {
		why.push("it changes identities, keys or secrets");
	}
	const keys = [...keysOf(body), ...query.map(([key]) => key)];
	const field = keys.find((key) => GRAVE_FIELDS.has(key));
	if (field !== undefined) why.push(`it sets ${field}`);
	if (fields.some((one) => ACCESS_WORD.test(one))) {
		why.push("it sets who may log in, or lets anyone in");
	}
	if (call.unread) why.push("the door didn't read its body");
	const sql = gravelyReads(said, budget);
	if (sql) why.push("its SQL deletes or grants, or is more than is read");
	return { why, sql };
}

/** Why nothing shows whose `call` is, where nothing does. */
function unsureOf(
	call: Call,
	owners: Owners,
	held: readonly (string | undefined)[],
): string | undefined {
	if (call.unread) return "what it names is in the body";
	if (owners.above) return "a folder or an organisation holds every project";
	if (owners.buckets.length + owners.named.length > MOST_BUCKETS) {
		return "it names more buckets than are looked up";
	}
	if (held.includes(undefined)) return "a bucket's project wasn't found";
	return owners.projects.length + held.length === 0
		? "its path names no project"
		: undefined;
}

/** A batch's verdict: every part judged, the gravest deciding. */
function judgeBatch(
	request: CloudRequest,
	judgement: RequestJudgement,
	budget: ReadBudget,
): RequestVerdict {
	const { parts } = request;
	if (!parts || parts.length === 0 || parts.length > MOST_PARTS) {
		return refuse("a batch the door couldn't split into its requests");
	}
	const recorded: RequestChange[] = [];
	const ask: RequestChange[] = [];
	let bucket: string | undefined;
	for (const [at, part] of parts.entries()) {
		const verdict = judge(part, judgement, budget, true);
		if ("refused" in verdict) {
			return refuse(`request ${at + 1} of its batch: ${verdict.refused}`);
		}
		if ("bucket" in verdict) bucket ??= verdict.bucket;
		else {
			recorded.push(...verdict.recorded);
			if (!verdict.pass) ask.push(...verdict.ask);
		}
	}
	if (bucket !== undefined) return { pass: false, bucket };
	return ask.length === 0
		? { pass: true, recorded }
		: { pass: false, ask, recorded };
}

/**
 * A request to storage's older API, where the path after the bucket
 * is an object's name and access rides in headers: a read is sent,
 * and anything else is refused.
 */
function judgeOlderStorage(
	methods: readonly string[],
	query: readonly (readonly [string, string])[],
): RequestVerdict {
	const acts = query.some(
		([key, value]) => /^action$/i.test(key) && !/^(List|Get)/.test(value),
	);
	if (acts) return refuse("it yields a credential");
	return methods.every((method) => READ_METHODS.has(method))
		? { pass: true, recorded: [] }
		: refuse(
				"a change through storage's older API isn't judged: use /storage/v1",
			);
}

/**
 * The verdict for the one call that makes a token for a service
 * account, or nothing where `call` isn't it.
 */
function judgeToken(
	call: Call,
	judgement: RequestJudgement,
): RequestVerdict | undefined {
	const [segments] = call.readings;
	if (!call.place.services.has("iamcredentials")) return undefined;
	const [version, key, project, kind, last = "", more] = segments ?? [];
	const colon = last.lastIndexOf(":");
	const names =
		version === "v1" &&
		key === "projects" &&
		project === "-" &&
		kind === "serviceAccounts" &&
		more === undefined &&
		last.slice(colon) === ":generateAccessToken";
	if (!names) return undefined;
	const account = last.slice(0, colon);
	if (!judgement.tokensFor.includes(account)) {
		return refuse("a token is made only for the accounts seated with the door");
	}
	if (call.methods.length > 1 || call.methods[0] !== "POST") {
		return refuse("a token is asked for by POST alone");
	}
	if (call.unread) {
		return refuse("a token is asked for with a body the door can read");
	}
	if (!livesAnHour(field(call.body, "lifetime"))) {
		return refuse("a token lives an hour at most");
	}
	const what = `a token for ${account}`;
	return { pass: true, recorded: [{ production: false, what }] };
}

function refuse(refused: string): RequestVerdict {
	return { pass: false, refused };
}

/**
 * The one method of `request`, or its two where a header puts another
 * in its place, or nothing where either isn't a method the door knows.
 */
function methodsOf(request: CloudRequest): string[] | undefined {
	const method = request.method.toUpperCase();
	const override = request.override?.toUpperCase() ?? method;
	if (!METHODS.has(method) || !METHODS.has(override)) return undefined;
	return method === override ? [method] : [method, override];
}

/**
 * Whether a request to `segments` yields a credential: a token or a
 * signature, an API key's text, or a new key for a service account
 * or for storage, made there or uploaded.
 */
function yieldsCredential(
	segments: Segments,
	methods: readonly string[],
): boolean {
	const { name, verb } = lastOf(segments);
	if (CREDENTIAL_VERB.test(verb ?? name) || /^keyString$/i.test(name)) {
		return true;
	}
	const posts = methods.includes("POST");
	if (name === "hmacKeys" && verb === undefined) return posts;
	if (name !== "keys" || segments.at(-3) !== "serviceAccounts") return false;
	return verb === undefined ? posts : /^upload$/i.test(verb);
}

/** The verb that makes a request to `segments` grave, where one does. */
function graveVerb(segments: Segments): string | undefined {
	const { name, verb } = lastOf(segments);
	const word = verb ?? name;
	if (GRAVE_VERB.test(word)) return word;
	return [name, segments.at(-2) ?? ""].find((one) => ACCESS_RESOURCE.test(one));
}

/** Whether `method` on `call` only reads. */
function reads(method: string, call: Call, budget: ReadBudget): boolean {
	const [segments = [], other] = call.readings;
	const all = other === undefined ? [segments] : [segments, other];
	const lasts = all.map(lastOf);
	// A secret's value is more than a read, as the session's gate has it.
	if (lasts.some(({ verb }) => /^access$/i.test(verb ?? ""))) return false;
	if (READ_METHODS.has(method)) return true;
	if (method !== "POST") return false;
	const readVerb = lasts.every(({ name, verb }) =>
		verb === undefined ? READ_WORD.test(name) : READ_VERB.test(verb),
	);
	if (readVerb) return true;
	if (other !== undefined || call.unread) return false;
	const sql = sqlOf(lastOf(segments), call.body);
	return typeof sql === "string" && readsSql(sql, budget);
}

/** The SQL a request to a path ending so runs, where its body holds any. */
function sqlOf(last: { name: string; verb?: string }, body: Json): Json {
	if (last.verb === "executeSql" || last.verb === "executeStreamingSql") {
		return field(body, "sql");
	}
	if (last.verb !== undefined) return undefined;
	if (last.name === "queries") return field(body, "query");
	if (last.name !== "jobs") return undefined;
	const job = field(field(body, "configuration"), "query");
	return field(job, "destinationTable") === undefined
		? field(job, "query")
		: undefined;
}

/**
 * Whether `sql` is one statement that reads: a SELECT, after any
 * comments and brackets, with nothing grave in it. Read forwards and
 * once, within the budget.
 */
function readsSql(sql: string, budget: ReadBudget): boolean {
	// First, since it stops a text longer than the budget pays for.
	if (gravelyReads(sql, budget)) return false;
	let at = 0;
	for (let from = -1; from !== at; ) {
		from = at;
		while (/\s/.test(sql[at] ?? "")) at += 1;
		if (sql.startsWith("--", at) || sql.startsWith("#", at)) {
			const end = sql.indexOf("\n", at);
			at = end < 0 ? sql.length : end + 1;
		} else if (sql.startsWith("/*", at)) {
			const end = sql.indexOf("*/", at + 2);
			at = end < 0 ? sql.length : end + 2;
		} else if (sql[at] === "(") at += 1;
	}
	if (!/^(SELECT|WITH)\b/i.test(sql.slice(at, at + 7))) return false;
	const end = sql.indexOf(";", at);
	return end < 0 || sql.slice(end + 1).trim() === "";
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

/** Whose a request's resource is, as far as it says. */
interface Owners {
	/** Each project its path names, or an account in it belongs to. */
	readonly projects: readonly string[];
	/** Each bucket its path names. */
	readonly buckets: readonly string[];
	/** Each bucket its fields name by an address, which shows no owner. */
	readonly named: readonly string[];
	/** Whether its path starts from a folder or an organisation. */
	readonly above: boolean;
}

/**
 * Whose `call`'s resource is: every project and bucket its path
 * names, in either reading, a service account's own project, and
 * each bucket `said`, its fields, names by its address.
 */
function ownersOf(call: Call, said: string): Owners {
	const projects: string[] = [];
	const buckets: string[] = [];
	let above = false;
	const { services } = call.place;
	for (const segments of call.readings) {
		for (const [at, key] of segments.entries()) {
			const next = segments[at + 1];
			if (next === undefined) break;
			if (call.place.buckets && isObject(segments, at)) continue;
			const last = at + 2 === segments.length;
			const name = last ? lastOf(segments).name : next;
			const none = projects.length + buckets.length === 0;
			// A name that holds a slash is the other reading's to name.
			if (name.includes("/")) continue;
			if (key === "projects" && name !== "-") projects.push(name);
			else if (key === "apps" && services.has("appengine")) projects.push(name);
			else if (key === "b" && call.place.buckets) buckets.push(name);
			else if (key === "serviceAccounts") {
				const found = ACCOUNT_PROJECT.exec(name);
				const project = found?.[1] ?? found?.[2];
				if (project !== undefined) projects.push(project);
			} else if (/^(folders|organizations)$/.test(key) && none) above = true;
		}
	}
	// A bucket is made in the project its query names.
	const makes = call.readings.some((one) => lastOf(one).name === "b");
	const asked = call.query.find(([key]) => key === "project")?.[1];
	if (makes && call.place.buckets && asked !== undefined) projects.push(asked);
	const named = Array.from(said.matchAll(BUCKET_NAMED), (found) => found[1]);
	return {
		projects: [...new Set(projects)],
		buckets: [...new Set(buckets)],
		named: [...new Set(named.filter((one) => one !== undefined))],
		above,
	};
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
	return projects.some((one) => one.id === project || one.number === project);
}

/** `body` as JSON, or nothing where there is none or it isn't JSON. */
function parsed(body: string | undefined): Json {
	if (body === undefined || body.trim() === "") return undefined;
	try {
		const value: Json = JSON.parse(body);
		return typeof value === "object" && value !== null ? value : undefined;
	} catch {
		return undefined;
	}
}

function field(value: Json, name: string): Json {
	return isRecord(value) ? value[name] : undefined;
}

/** Every string `value` holds, its keys among them, at any depth. */
function strings(value: Json): string[] {
	return walked(value).flatMap((held) =>
		typeof held === "string" ? [held] : isRecord(held) ? Object.keys(held) : [],
	);
}

/** Every key `value` holds, at any depth. */
function keysOf(value: Json): string[] {
	return walked(value).flatMap((held) =>
		isRecord(held) ? Object.keys(held) : [],
	);
}

/** `value` and everything it holds, at any depth. */
function walked(value: Json): Json[] {
	const found: Json[] = [];
	const waiting: Json[] = [value];
	while (waiting.length > 0) {
		const next = waiting.pop();
		found.push(next);
		if (typeof next !== "object" || next === null) continue;
		// One at a time: a long list spread would be too many arguments.
		for (const held of Object.values(next)) waiting.push(held);
	}
	return found;
}
