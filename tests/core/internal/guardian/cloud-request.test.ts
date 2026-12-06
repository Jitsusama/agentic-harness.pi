import { describe, expect, it } from "vitest";
import {
	type CloudRequest,
	judgeCloudRequest,
	type RequestJudgement,
} from "../../../../lib/core/internal/guardian/cloud-request.ts";

const SEATED = "pi-agents@acme-rooms.iam.gserviceaccount.com";

const judgement: RequestJudgement = {
	projects: [{ id: "acme-prod", number: "123456789012" }],
	tokensFor: [SEATED],
	buckets: new Map<string, string | undefined>([
		["prod-backups", "acme-prod"],
		["prod-by-number", "123456789012"],
		["room-scratch", "acme-rooms"],
		["lost", undefined],
	]),
};

/** A request from `METHOD host/path`, with a body where one is given. */
function request(line: string, body?: unknown): CloudRequest {
	const [method = "", url = ""] = line.split(" ");
	const cut = url.indexOf("/");
	return {
		method,
		host: url.slice(0, cut),
		target: url.slice(cut),
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	};
}

function verdict(line: string, body?: unknown) {
	return judgeCloudRequest(request(line, body), judgement);
}

/** The verdict that asks about one change, for this reason. */
function asks(production: boolean, why: string) {
	return { pass: false, ask: [{ production, why }], recorded: [] };
}

const COMPUTE = "compute.googleapis.com/compute/v1/projects";
const BIGQUERY = "bigquery.googleapis.com/bigquery/v2/projects";
const STORAGE = "storage.googleapis.com/storage/v1/b";
const TOKENS = "iamcredentials.googleapis.com/v1/projects/-/serviceAccounts";
const SPANNER =
	"spanner.googleapis.com/v1/projects/acme-prod/instances/i/databases/d/sessions/s";
const CREDENTIAL = "it yields a credential";
const PRODUCTIONS = "it is production's";

describe("a request that reads", () => {
	it.each([
		`GET ${COMPUTE}/acme-prod/zones/z/instances`,
		`HEAD ${STORAGE}/prod-backups/o/a%2Fb`,
		`OPTIONS ${STORAGE}/prod-backups/o/a`,
		`GET ${STORAGE}/a-bucket-nobody-looked-up/o`,
		`GET ${STORAGE}/acme_logs/o`,
		"POST cloudresourcemanager.googleapis.com/v1/projects/acme-prod:getIamPolicy",
		`POST ${COMPUTE}/acme-prod/zones/z/instances/i/testIamPermissions`,
		"POST logging.googleapis.com/v2/entries:list",
		"POST monitoring.googleapis.com/v3/projects/acme-prod/timeSeries:query",
		"GET secretmanager.googleapis.com/v1/projects/acme-prod/secrets/token",
		"GET iam.googleapis.com/v1/projects/acme-prod/serviceAccounts/x/keys",
	])("is sent and not recorded: %s", (line) => {
		expect(verdict(line)).toEqual({ pass: true, recorded: [] });
	});

	it.each([
		["a query", `${BIGQUERY}/acme-prod/queries`, { query: "SELECT 1" }],
		[
			"a query after comments",
			`${BIGQUERY}/acme-prod/queries`,
			{ query: "-- why\n# so\n/* so */ WITH a AS (SELECT 1) SELECT * FROM a;" },
		],
		[
			"a query in brackets",
			`${BIGQUERY}/acme-prod/queries`,
			{ query: " ( (SELECT 1) ) ; " },
		],
		[
			"a query job",
			`${BIGQUERY}/acme-prod/jobs`,
			{ configuration: { query: { query: "select 1" } } },
		],
		["a Spanner read", `${SPANNER}:executeSql`, { sql: "SELECT 1" }],
		["a streamed one", `${SPANNER}:executeStreamingSql`, { sql: "SELECT 1" }],
	])("is sent and not recorded for %s", (_name, path, body) => {
		expect(verdict(`POST ${path}`, body)).toEqual({
			pass: true,
			recorded: [],
		});
	});

	it.each([
		["an insert", "/queries", { query: "INSERT ds.t (a) VALUES (1)" }],
		[
			"a second statement",
			"/queries",
			{ query: "SELECT 1; UPDATE ds.t SET a = 1 WHERE true" },
		],
		["a word that only starts as a read", "/queries", { query: "SELECTED" }],
		["a comment never closed", "/queries", { query: "/* SELECT 1" }],
		["a line comment and no more", "/queries", { query: "-- SELECT 1" }],
		[
			"a query kept in a table",
			"/jobs",
			{
				configuration: {
					query: { query: "SELECT 1", destinationTable: { tableId: "t" } },
				},
			},
		],
		[
			"a load",
			"/jobs",
			{ configuration: { load: { sourceUris: ["gs://room-scratch/o"] } } },
		],
		["no query at all", "/queries", {}],
		["a query that is no text", "/queries", { query: ["SELECT 1"] }],
	])("is recorded as a change for %s", (_name, path, body) => {
		expect(verdict(`POST ${BIGQUERY}/acme-prod${path}`, body)).toEqual({
			pass: true,
			recorded: [
				{
					project: "acme-prod",
					production: true,
					what: `POST bigquery.googleapis.com/bigquery/v2/projects/acme-prod${path}`,
				},
			],
		});
	});

	it("is a change where Spanner's SQL isn't in its own field", () => {
		const sent = verdict(`POST ${SPANNER}:executeSql`, { query: "SELECT 1" });
		expect(sent).toMatchObject({ pass: true, recorded: [{}] });
	});

	it("reads a long query once, so half of what a call may cost is a read", () => {
		const long = `SELECT ${"a, ".repeat(1_100_000)}1`;
		expect(
			verdict(`POST ${BIGQUERY}/acme-prod/queries`, { query: long }),
		).toEqual({ pass: true, recorded: [] });
	});

	it.each([
		["space before a word that is no read", `${" ".repeat(400_000)}x`],
		["space before a second statement", `SELECT${" ".repeat(400_000)};x`],
		["line ends before a word", `${"\n".repeat(400_000)}x`],
		["brackets and comments in turn", "(/**/".repeat(100_000)],
	])("answers soon for %s", (_name, query) => {
		const from = performance.now();
		const sent = verdict(`POST ${BIGQUERY}/acme-rooms/queries`, { query });
		expect(sent).toMatchObject({ pass: true, recorded: [{}] });
		expect(performance.now() - from).toBeLessThan(2000);
	});

	it("takes a secret's value for more than a read, as the session's gate does", () => {
		const secrets = "secretmanager.googleapis.com/v1/projects";
		expect(
			verdict(`GET ${secrets}/acme-prod/secrets/token/versions/latest:access`),
		).toMatchObject(
			asks(true, `it changes identities, keys or secrets; ${PRODUCTIONS}`),
		);
		expect(
			verdict(`GET ${secrets}/acme-rooms/secrets/token/versions/1:access`),
		).toMatchObject({ pass: true, recorded: [{ project: "acme-rooms" }] });
	});
});

describe("a request that changes something", () => {
	it("is sent and recorded outside production", () => {
		expect(
			verdict(`POST ${COMPUTE}/acme-rooms/zones/z/instances`, { name: "room" }),
		).toEqual({
			pass: true,
			recorded: [
				{
					project: "acme-rooms",
					production: false,
					what: "POST compute.googleapis.com/compute/v1/projects/acme-rooms/zones/z/instances",
				},
			],
		});
	});

	it.each([
		[
			"in a production project",
			`POST ${COMPUTE}/acme-prod/zones/z/instances/i/stop`,
		],
		[
			"in one named by its number",
			`POST ${COMPUTE}/123456789012/zones/z/instances/i/stop`,
		],
		[
			"to a bucket found in one",
			"POST storage.googleapis.com/upload/storage/v1/b/prod-backups/o?name=a",
		],
		[
			"to a bucket found in one by its number",
			`PATCH ${STORAGE}/prod-by-number/o/a`,
		],
		[
			"that copies into a production bucket",
			`POST ${STORAGE}/room-scratch/o/x/rewriteTo/b/prod-backups/o/y`,
		],
		[
			"to an App Engine app that is one",
			"POST appengine.googleapis.com/v1/apps/acme-prod/services/default/versions",
		],
		[
			"that runs as a production account from a room's project",
			"POST run.googleapis.com/v2/projects/acme-rooms/locations/l/services/s/serviceAccounts/x@acme-prod.iam.gserviceaccount.com",
		],
		[
			"that names one after a second question mark",
			`POST ${STORAGE}?quotaUser=a?&project=acme-prod`,
		],
	])("is production's %s", (_name, line) => {
		expect(verdict(line, {})).toMatchObject({
			pass: true,
			recorded: [{ production: true }],
		});
	});

	it.each([
		[
			"its body names a production project",
			{ disks: [{ source: "projects/acme-prod/zones/z/disks/d" }] },
		],
		["its body names a production bucket", { to: "gs://prod-backups/dump" }],
		["a key of its body names one", { "acme-prod": 1 }],
	])("is production's where %s", (_name, body) => {
		const sent = verdict(`POST ${COMPUTE}/acme-rooms/zones/z/instances`, body);
		expect(sent).toMatchObject({
			pass: true,
			recorded: [{ project: "acme-rooms", production: true }],
		});
	});

	it("is recorded in the project its query names, where it makes a bucket", () => {
		const sent = verdict(`POST ${STORAGE}?project=acme-prod`, { name: "new" });
		expect(sent).toMatchObject({
			pass: true,
			recorded: [{ project: "acme-prod", production: true }],
		});
	});

	it("doesn't take a project whose id starts as production's does for it", () => {
		const sent = verdict(
			`DELETE ${COMPUTE}/acme-prod-rooms/zones/z/instances/acme-prod2`,
		);
		expect(sent).toMatchObject({
			pass: true,
			recorded: [{ project: "acme-prod-rooms", production: false }],
		});
	});

	it("knows a production project whose id holds a colon", () => {
		const scoped = {
			...judgement,
			projects: [{ id: "example.com:web", number: "7" }],
		};
		const line = `DELETE ${COMPUTE}/example.com:web/zones/z/instances/i`;
		expect(judgeCloudRequest(request(line), scoped)).toMatchObject(
			asks(true, `it deletes; ${PRODUCTIONS}`),
		);
	});

	it.each([
		["is empty", []],
		["holds a project with no number", [{ id: "acme-prod" }]],
	])(
		"is refused where the list of production projects %s",
		(_name, projects) => {
			const short = { ...judgement, projects };
			const read = request(`GET ${COMPUTE}/acme-rooms/zones`);
			expect(judgeCloudRequest(read, short)).toEqual({
				pass: false,
				refused:
					"the door's list of production projects is empty, or one has no number",
			});
		},
	);
});

describe("a bucket's request", () => {
	it.each([
		["its path names", `DELETE ${STORAGE}/unknown-bucket/o/a`, undefined],
		[
			"it copies into",
			`POST ${STORAGE}/room-scratch/o/x/copyTo/b/unknown-bucket/o/y`,
			undefined,
		],
		[
			"its body names by an address",
			`POST ${BIGQUERY}/acme-rooms/jobs`,
			{ configuration: { load: { sourceUris: ["gs://unknown-bucket/o"] } } },
		],
	])("waits for the project of a bucket %s", (_name, line, body) => {
		expect(verdict(line, body)).toEqual({
			pass: false,
			bucket: "unknown-bucket",
		});
	});

	it("is judged by the project the bucket was found in", () => {
		expect(verdict(`DELETE ${STORAGE}/prod-backups/o/a`)).toMatchObject({
			pass: false,
			ask: [{ project: "acme-prod", production: true }],
		});
	});

	it("is recorded with no project where the bucket's was not found", () => {
		expect(verdict(`PATCH ${STORAGE}/lost/o/a`, {})).toEqual({
			pass: true,
			recorded: [
				{
					production: false,
					what: "PATCH storage.googleapis.com/storage/v1/b/lost/o/a",
					unsure: "a bucket's project wasn't found",
				},
			],
		});
	});

	it("takes an object's name for no owner, whatever it holds", () => {
		const line = `DELETE ${STORAGE}/room-scratch/o/projects/acl/allUsers`;
		expect(verdict(line)).toMatchObject({
			pass: true,
			recorded: [{ project: "acme-rooms", production: false }],
		});
		const nested = `DELETE ${STORAGE}/room-scratch/o/x%2Fb%2Funknown-bucket`;
		expect(verdict(nested)).toMatchObject({
			pass: true,
			recorded: [{ project: "acme-rooms" }],
		});
	});

	it("looks up no more buckets than its limit, its path's own first, and says where it stopped", () => {
		const names = Array.from({ length: 17 }, (_, at) => `bucket-${at}`);
		const uris = names.map((name) => `gs://${name}/o`);
		const note = { metadata: { note: uris.join(" ") } };
		const patch = `PATCH ${STORAGE}/unknown-bucket/o/a`;
		expect(verdict(patch, note)).toEqual({
			pass: false,
			bucket: "unknown-bucket",
		});
		const sixteen = names.slice(0, 16).map((name) => [name, "acme-rooms"]);
		const known = {
			...judgement,
			buckets: new Map<string, string | undefined>([
				["unknown-bucket", "acme-prod"],
				...(sixteen as [string, string][]),
			]),
		};
		const fifteen = { ...judgement, buckets: new Map(known.buckets) };
		fifteen.buckets.delete("bucket-15");
		const drop = request(`POST ${BIGQUERY}/acme-rooms/queries`, {
			query: `DROP TABLE t; -- ${uris.join(" ")}`,
		});
		expect(judgeCloudRequest(drop, fifteen)).toEqual({
			pass: false,
			bucket: "bucket-15",
		});
		expect(judgeCloudRequest(drop, known)).toMatchObject(
			asks(
				false,
				"its SQL deletes or grants; it names more buckets than are looked up",
			),
		);
		expect(judgeCloudRequest(request(patch, note), known)).toEqual({
			pass: true,
			recorded: [
				{
					project: "acme-prod",
					production: true,
					what: "PATCH storage.googleapis.com/storage/v1/b/unknown-bucket/o/a",
					unsure: "it names more buckets than are looked up",
				},
			],
		});
	});
});

describe("a request that yields a credential", () => {
	it("is sent and recorded for a token of a seated account", () => {
		const made = verdict(`POST ${TOKENS}/${SEATED}:generateAccessToken`, {
			scope: ["https://www.googleapis.com/auth/cloud-platform"],
			lifetime: "3600s",
		});
		expect(made).toEqual({
			pass: true,
			recorded: [{ production: false, what: `a token for ${SEATED}` }],
		});
	});

	it("reads a seated account's name the same escaped", () => {
		const line = `POST ${TOKENS}/${SEATED.replace("@", "%40")}:generateAccessToken`;
		expect(verdict(line, {})).toMatchObject({ pass: true });
	});

	it.each<[string, string, unknown, string, Partial<CloudRequest>?]>([
		[
			"for another account",
			`POST ${TOKENS}/x@acme-prod.iam.gserviceaccount.com:generateAccessToken`,
			{},
			"a token is made only for the accounts seated with the door",
		],
		[
			"that lives longer",
			`POST ${TOKENS}/${SEATED}:generateAccessToken`,
			{ lifetime: "3601s" },
			"a token lives an hour at most",
		],
		[
			"of no plain length",
			`POST ${TOKENS}/${SEATED}:generateAccessToken`,
			{ lifetime: 3600 },
			"a token lives an hour at most",
		],
		[
			"asked for by another method",
			`PUT ${TOKENS}/${SEATED}:generateAccessToken`,
			{},
			"a token is asked for by POST alone",
		],
		[
			"asked for with a method in a header's place",
			`POST ${TOKENS}/${SEATED}:generateAccessToken`,
			{},
			"a token is asked for by POST alone",
			{ override: "GET" },
		],
		[
			"asked for with a body the door didn't read",
			`POST ${TOKENS}/${SEATED}:generateAccessToken`,
			undefined,
			"a token is asked for with a body the door can read",
			{ unread: true },
		],
		[
			"asked for with a body that isn't JSON",
			`POST ${TOKENS}/${SEATED}:generateAccessToken`,
			undefined,
			"a token is asked for with a body the door can read",
			{ body: "lifetime=1s" },
		],
	])(
		"refuses a token %s, and says which",
		(_name, line, body, refused, rest) => {
			const asked = judgeCloudRequest(
				{ ...request(line, body), ...rest },
				judgement,
			);
			expect(asked).toEqual({ pass: false, refused });
		},
	);

	it.each<[string, string, Partial<CloudRequest>?]>([
		[
			"a seated account's identity token",
			`POST ${TOKENS}/${SEATED}:generateIdToken`,
		],
		["a seated account's signature", `POST ${TOKENS}/${SEATED}:signBlob`],
		[
			"a token under a named project",
			`POST iamcredentials.googleapis.com/v1/projects/acme-rooms/serviceAccounts/${SEATED}:generateAccessToken`,
		],
		[
			"a token at a regional host's other path",
			`POST iamcredentials.us-east1.rep.googleapis.com/v2/projects/-/serviceAccounts/${SEATED}:generateAccessToken`,
		],
		[
			"a signature by the older road",
			`POST iam.googleapis.com/v1/projects/acme-rooms/serviceAccounts/${SEATED}:signJwt`,
		],
		[
			"a signature by the older road, a letter of it escaped",
			`POST iam.googleapis.com/v1/projects/acme-rooms/serviceAccounts/${SEATED}:sign%4Awt`,
		],
		[
			"an identity token by the older road",
			`POST iam.googleapis.com/v1/projects/acme-rooms/serviceAccounts/${SEATED}:generateIdToken`,
		],
		[
			"a blob signed by the older road",
			`POST iam.googleapis.com/v1/projects/acme-rooms/serviceAccounts/${SEATED}:signBlob`,
		],
		[
			"a new key",
			`POST iam.googleapis.com/v1/projects/acme-rooms/serviceAccounts/${SEATED}/keys`,
		],
		[
			"a new key, a letter of it escaped",
			`POST iam.googleapis.com/v1/projects/acme-rooms/serviceAccounts/${SEATED}/key%73`,
		],
		[
			"a new key said in a header's place",
			`PUT iam.googleapis.com/v1/projects/acme-rooms/serviceAccounts/${SEATED}/keys`,
			{ override: "POST" },
		],
		[
			"a key of the caller's own put on an account",
			`POST iam.googleapis.com/v1/projects/acme-rooms/serviceAccounts/${SEATED}/keys:upload`,
		],
		[
			"a new storage key",
			"POST storage.googleapis.com/storage/v1/projects/acme-rooms/hmacKeys",
		],
		[
			"a storage key made the older way",
			`POST storage.googleapis.com/?Action=CreateAccessKey&UserName=${SEATED}`,
		],
		[
			"a storage key made the older way by a read's method",
			`GET storage.googleapis.com/?%41ction=CreateAccessKey&UserName=${SEATED}`,
		],
		["a token exchanged", "POST sts.googleapis.com/v1/token"],
		[
			"a token exchanged at the mtls host",
			"POST sts.mtls.googleapis.com/v1/token",
		],
		["a token refreshed", "POST oauth2.googleapis.com/token"],
		[
			"a token refreshed by the older road",
			"POST www.googleapis.com/oauth2/v4/token",
		],
		[
			"a token refreshed by the older road, escaped",
			"POST www.googleapis.com/%6fauth2/v4/token",
		],
		[
			"an API key's text",
			"GET apikeys.googleapis.com/v2/projects/acme-rooms/locations/global/keys/k/keyString",
		],
		[
			"an API key's text, a letter of it escaped",
			"GET apikeys.googleapis.com/v2/projects/acme-rooms/locations/global/keys/k/key%53tring",
		],
	])("is refused, whoever says: %s", (_name, line, rest = {}) => {
		const asked = judgeCloudRequest(
			{ ...request(line, {}), ...rest },
			judgement,
		);
		expect(asked).toEqual({ pass: false, refused: CREDENTIAL });
	});

	it("is not what a list of an account's keys, or a key's public half, is", () => {
		const keys = `iam.googleapis.com/v1/projects/acme-rooms/serviceAccounts/${SEATED}/keys`;
		expect(verdict(`GET ${keys}`)).toEqual({ pass: true, recorded: [] });
		expect(verdict(`GET ${keys}/k1`)).toEqual({ pass: true, recorded: [] });
		expect(
			verdict("GET storage.googleapis.com/?Action=ListAccessKeys"),
		).toEqual({ pass: true, recorded: [] });
	});
});

describe("a batch", () => {
	const batch = (parts: readonly CloudRequest[] | undefined): CloudRequest => ({
		...request(`POST ${parts?.[0]?.host ?? "compute.googleapis.com"}/batch`),
		...(parts === undefined ? {} : { parts }),
	});
	const deletes = (name: string) =>
		request(`DELETE ${COMPUTE}/acme-prod/zones/z/instances/${name}`);

	it("is sent with each change it holds recorded", () => {
		const sent = judgeCloudRequest(
			batch([
				request(`GET ${COMPUTE}/acme-prod/zones/z/instances`),
				request(`POST ${COMPUTE}/acme-rooms/zones/z/instances/i/stop`),
				request(`DELETE ${COMPUTE}/acme-rooms/zones/z/instances/j`),
			]),
			judgement,
		);
		expect(sent).toMatchObject({
			pass: true,
			recorded: [{ project: "acme-rooms" }, { project: "acme-rooms" }],
		});
	});

	it("asks about every grave change it holds, and says what else a yes sends", () => {
		const asked = judgeCloudRequest(
			batch([
				deletes("i"),
				request(`POST ${COMPUTE}/acme-rooms/zones/z/instances/k/stop`),
				deletes("j"),
			]),
			judgement,
		);
		expect(asked).toMatchObject({
			pass: false,
			ask: [
				{ what: expect.stringMatching(/instances\/i$/) },
				{ what: expect.stringMatching(/instances\/j$/) },
			],
			recorded: [{ what: expect.stringMatching(/instances\/k\/stop$/) }],
		});
	});

	it("is refused for a request behind one it would ask about, and says which", () => {
		const key = request(
			`POST iam.googleapis.com/v1/projects/acme-rooms/serviceAccounts/${SEATED}/keys`,
		);
		const account = "x@acme-prod.iam.gserviceaccount.com";
		const asked = request(
			`DELETE iam.googleapis.com/v1/projects/acme-prod/serviceAccounts/${account}`,
		);
		expect(judgeCloudRequest(batch([asked, key]), judgement)).toEqual({
			pass: false,
			refused: `request 2 of its batch: ${CREDENTIAL}`,
		});
	});

	it("waits for a bucket any request in it names", () => {
		const held = batch([
			request(`DELETE ${STORAGE}/prod-backups/o/a`),
			request(`DELETE ${STORAGE}/unknown-bucket/o/a`),
		]);
		expect(judgeCloudRequest(held, judgement)).toEqual({
			pass: false,
			bucket: "unknown-bucket",
		});
	});

	it("reads every request's SQL from the one budget", () => {
		const query = { query: `SELECT ${"a, ".repeat(700_000)}1` };
		const read = request(`POST ${BIGQUERY}/acme-prod/queries`, query);
		expect(judgeCloudRequest(batch([read, read]), judgement)).toEqual({
			pass: true,
			recorded: [],
		});
		expect(
			judgeCloudRequest(batch([read, read, read]), judgement),
		).toMatchObject(
			asks(true, `it holds more than the door reads; ${PRODUCTIONS}`),
		);
	});

	it.each([
		[
			"it wasn't split",
			batch(undefined),
			"a batch the door couldn't split into its requests",
		],
		[
			"it holds nothing",
			batch([]),
			"a batch the door couldn't split into its requests",
		],
		[
			"it holds more than Google takes",
			batch(Array.from({ length: 1001 }, () => request(`GET ${COMPUTE}/a`))),
			"a batch the door couldn't split into its requests",
		],
		[
			"it holds a batch",
			batch([batch([request(`GET ${COMPUTE}/a`)])]),
			"request 1 of its batch: a batch within a batch",
		],
		[
			"its path is a batch's by an escape",
			request("POST compute.googleapis.com/%62atch/compute/v1"),
			"a batch the door couldn't split into its requests",
		],
	])("is refused where %s", (_name, held, refused) => {
		expect(judgeCloudRequest(held, judgement)).toEqual({
			pass: false,
			refused,
		});
	});

	it("takes as many requests as Google does", () => {
		const most = Array.from({ length: 1000 }, () =>
			request(`GET ${COMPUTE}/a`),
		);
		expect(judgeCloudRequest(batch(most), judgement)).toEqual({
			pass: true,
			recorded: [],
		});
	});
});

describe("what a change is recorded as", () => {
	it("says both methods where a header puts one in another's place", () => {
		const sent = judgeCloudRequest(
			{
				...request(`POST ${COMPUTE}/acme-rooms/zones/z/instances`),
				override: "patch",
			},
			judgement,
		);
		expect(sent).toMatchObject({
			recorded: [
				{
					what: "POST as PATCH compute.googleapis.com/compute/v1/projects/acme-rooms/zones/z/instances",
				},
			],
		});
	});

	it("says the path as it was sent, escapes and all", () => {
		const sent = verdict(`PATCH ${STORAGE}/room-scratch/o/a%2Fb%0A?x=1`, {});
		expect(sent).toMatchObject({
			recorded: [
				{
					what: "PATCH storage.googleapis.com/storage/v1/b/room-scratch/o/a%2Fb%0A",
				},
			],
		});
	});

	it("reads a body's keys and a long list within it", () => {
		const long = Array.from({ length: 200_000 }, () => 0);
		const asked = verdict(`POST ${COMPUTE}/acme-prod/zones/z/instances`, {
			long,
			"ssh-keys": 1,
		});
		expect(asked).toMatchObject({ pass: false, ask: [{ production: true }] });
	});
});
