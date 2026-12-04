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
	buckets: new Map([
		["prod-backups", "acme-prod"],
		["room-scratch", "acme-rooms"],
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

const COMPUTE = "compute.googleapis.com/compute/v1/projects";
const BIGQUERY = "bigquery.googleapis.com/bigquery/v2/projects";
const STORAGE = "storage.googleapis.com/storage/v1/b";
const TOKENS = "iamcredentials.googleapis.com/v1/projects/-/serviceAccounts";

describe("a request that reads", () => {
	it.each([
		`GET ${COMPUTE}/acme-prod/zones/z/instances`,
		`HEAD ${STORAGE}/prod-backups/o/a%2Fb`,
		`GET ${STORAGE}/a-bucket-nobody-looked-up/o`,
		"POST cloudresourcemanager.googleapis.com/v1/projects/acme-prod:getIamPolicy",
		`POST ${COMPUTE}/acme-prod/zones/z/instances/i/testIamPermissions`,
		"POST logging.googleapis.com/v2/entries:list",
		"POST monitoring.googleapis.com/v3/projects/acme-prod/timeSeries:query",
		"GET secretmanager.googleapis.com/v1/projects/acme-prod/secrets/token",
	])("is sent and not recorded: %s", (line) => {
		expect(verdict(line)).toEqual({ pass: true, recorded: [] });
	});

	it.each([
		["a query", "/queries", { query: "SELECT 1" }],
		[
			"a query after comments",
			"/queries",
			{ query: "-- why\n/* so */ WITH a AS (SELECT 1) SELECT * FROM a;" },
		],
		[
			"a query job",
			"/jobs",
			{ configuration: { query: { query: "select 1" } } },
		],
	])("is sent and not recorded for %s", (_name, path, body) => {
		expect(verdict(`POST ${BIGQUERY}/acme-prod${path}`, body)).toEqual({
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
			{ configuration: { load: { sourceUris: ["gs://b/o"] } } },
		],
		["no query at all", "/queries", {}],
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

	it("is sent and recorded as production's in a production project", () => {
		const sent = verdict(`POST ${COMPUTE}/acme-prod/zones/z/instances/i/stop`);
		expect(sent).toMatchObject({
			pass: true,
			recorded: [{ production: true }],
		});
	});

	it("knows a production project by its number", () => {
		const sent = verdict(
			`POST ${COMPUTE}/123456789012/zones/z/instances/i/stop`,
		);
		expect(sent).toMatchObject({
			pass: true,
			recorded: [{ production: true }],
		});
	});

	it("is production's where its body names a production project", () => {
		const sent = verdict(`POST ${COMPUTE}/acme-rooms/zones/z/instances`, {
			disks: [{ source: "projects/acme-prod/zones/z/disks/d" }],
		});
		expect(sent).toMatchObject({
			pass: true,
			recorded: [{ production: true }],
		});
	});

	it("is production's where its query names a production project", () => {
		const sent = verdict(`POST ${STORAGE}?project=acme-prod`, { name: "new" });
		expect(sent).toMatchObject({
			pass: true,
			recorded: [{ project: "acme-prod", production: true }],
		});
	});

	it("doesn't take a project whose id starts as production's does for it", () => {
		const sent = verdict(
			`POST ${COMPUTE}/acme-prod-rooms/zones/z/instances/i/stop`,
		);
		expect(sent).toMatchObject({
			pass: true,
			recorded: [{ production: false }],
		});
	});
});

describe("a grave change", () => {
	it.each<{ name: string; line: string } & Partial<CloudRequest>>([
		{
			name: "a delete",
			line: `DELETE ${COMPUTE}/acme-prod/zones/z/instances/i`,
		},
		{
			name: "a delete by its number",
			line: `DELETE ${COMPUTE}/123456789012/zones/z/instances/i`,
		},
		{
			name: "a delete said in a header's place",
			line: `POST ${COMPUTE}/acme-prod/zones/z/instances/i?a=1`,
			override: "DELETE",
		},
		{
			name: "a delete among a group's",
			line: `POST ${COMPUTE}/acme-prod/zones/z/instanceGroupManagers/g/deleteInstances`,
			body: JSON.stringify({ instances: [] }),
		},
		{
			name: "a policy set",
			line: "POST cloudresourcemanager.googleapis.com/v1/projects/acme-prod:setIamPolicy",
			body: JSON.stringify({ policy: {} }),
		},
		{
			name: "a policy set, its colon escaped",
			line: "POST pubsub.googleapis.com/v1/projects/acme-prod/topics/t%3AsetIamPolicy",
			body: JSON.stringify({ policy: {} }),
		},
		{
			name: "a policy set the older way",
			line: `POST ${COMPUTE}/acme-prod/zones/z/instances/i/setIamPolicy`,
			body: JSON.stringify({}),
		},
		{
			name: "a bucket's policy",
			line: `PUT ${STORAGE}/prod-backups/iam`,
			body: JSON.stringify({}),
		},
		{
			name: "an object's access list",
			line: `POST ${STORAGE}/prod-backups/o/a/acl`,
			body: JSON.stringify({}),
		},
		{
			name: "a new role",
			line: "POST iam.googleapis.com/v1/projects/acme-prod/roles",
			body: JSON.stringify({}),
		},
		{
			name: "a secret's new version",
			line: "POST secretmanager.googleapis.com/v1/projects/acme-prod/secrets/s:addVersion",
			body: JSON.stringify({}),
		},
		{
			name: "keys that may log in",
			line: `POST ${COMPUTE}/acme-prod/zones/z/instances/i/setMetadata`,
			body: JSON.stringify({
				items: [{ key: "ssh-keys", value: "a:ssh-ed25519 AAAA" }],
			}),
		},
		{
			name: "a table dropped",
			line: `POST ${BIGQUERY}/acme-prod/queries`,
			body: JSON.stringify({ query: "DROP TABLE ds.t" }),
		},
		{
			name: "a delete that starts as a read does",
			line: `POST ${BIGQUERY}/acme-prod/queries`,
			body: JSON.stringify({
				query: "WITH a AS (SELECT 1) DELETE ds.t WHERE true",
			}),
		},
		{
			name: "a service switched off",
			line: "POST serviceusage.googleapis.com/v1/projects/acme-prod/services/compute.googleapis.com:disable",
		},
		{
			name: "a table dropped from another project",
			line: `POST ${BIGQUERY}/acme-rooms/queries`,
			body: JSON.stringify({ query: "DROP TABLE `acme-prod.ds.t`" }),
		},
		{
			name: "a drop hidden from a plain search",
			line: `POST ${BIGQUERY}/acme-prod/queries`,
			body: JSON.stringify({ query: "DROP\u0009TABLE ds.t" }),
		},
		{
			name: "a service account's delete",
			line: "DELETE iam.googleapis.com/v1/projects/-/serviceAccounts/x@acme-prod.iam.gserviceaccount.com",
		},
		{
			name: "a body it didn't read",
			line: `POST ${BIGQUERY}/acme-prod/jobs`,
			unread: true,
		},
		{
			name: "a body that isn't JSON",
			line: `POST ${BIGQUERY}/acme-prod/jobs`,
			body: "{",
		},
	])(
		"to production is for the person to say: $name",
		({ name: _name, line, ...rest }) => {
			const asked = judgeCloudRequest({ ...request(line), ...rest }, judgement);
			expect(asked).toMatchObject({ pass: false, ask: { production: true } });
		},
	);

	it("says what it asks about with no query and no body", () => {
		const asked = verdict(
			`DELETE ${COMPUTE}/acme-prod/zones/z/instances/i?requestId=1`,
		);
		expect(asked).toEqual({
			pass: false,
			ask: {
				project: "acme-prod",
				production: true,
				what: "DELETE compute.googleapis.com/compute/v1/projects/acme-prod/zones/z/instances/i",
			},
		});
	});

	it.each([
		`DELETE ${COMPUTE}/acme-rooms/zones/z/instances/i`,
		`DELETE ${COMPUTE}/acme-prod-rooms/zones/z/instances/i`,
		`DELETE ${STORAGE}/room-scratch/o/a%2Fb`,
		`DELETE ${STORAGE}/room-scratch/o/100%25%5Cdone`,
		"POST cloudresourcemanager.googleapis.com/v1/projects/acme-rooms:setIamPolicy",
	])("outside production is sent and recorded: %s", (line) => {
		expect(verdict(line, {})).toMatchObject({
			pass: true,
			recorded: [{ production: false }],
		});
	});

	it.each([
		"POST cloudresourcemanager.googleapis.com/v3/folders/123:setIamPolicy",
		"DELETE cloudresourcemanager.googleapis.com/v3/organizations/9/tagKeys",
	])("that names no project is for the person to say: %s", (line) => {
		expect(verdict(line, {})).toMatchObject({
			pass: false,
			ask: { production: false },
		});
	});

	it("reads SQL only as far as a door's call may be read, and asks past it", () => {
		const long = "/* a */ DROP x ".repeat(420_000);
		const asked = verdict(`POST ${BIGQUERY}/acme-prod/queries`, {
			query: long,
		});
		expect(asked).toMatchObject({ pass: false, ask: { production: true } });
	});
});

describe("a bucket's request", () => {
	it("waits for the bucket's project where a change names one not looked up", () => {
		expect(verdict(`DELETE ${STORAGE}/unknown-bucket/o/a`)).toEqual({
			pass: false,
			bucket: "unknown-bucket",
		});
	});

	it("is judged by the project the bucket was found in", () => {
		expect(verdict(`DELETE ${STORAGE}/prod-backups/o/a`)).toMatchObject({
			pass: false,
			ask: { project: "acme-prod", production: true },
		});
	});

	it.each([
		["PUT storage.googleapis.com/prod-backups/a/b", "acme-prod"],
		["PUT prod-backups.storage.googleapis.com/a/b", "acme-prod"],
		[
			"POST storage.googleapis.com/upload/storage/v1/b/room-scratch/o?uploadType=media",
			"acme-rooms",
		],
	])("finds the bucket the older ways name it: %s", (line, project) => {
		expect(verdict(line)).toMatchObject({
			pass: true,
			recorded: [{ project }],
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

	it.each([
		[
			"another account",
			`POST ${TOKENS}/x@acme-prod.iam.gserviceaccount.com:generateAccessToken`,
			{},
		],
		[
			"a seated account's longer token",
			`POST ${TOKENS}/${SEATED}:generateAccessToken`,
			{ lifetime: "43200s" },
		],
		[
			"a seated account's token of no plain length",
			`POST ${TOKENS}/${SEATED}:generateAccessToken`,
			{ lifetime: 3600 },
		],
		[
			"a seated account's identity token",
			`POST ${TOKENS}/${SEATED}:generateIdToken`,
			{},
		],
		["a seated account's signature", `POST ${TOKENS}/${SEATED}:signBlob`, {}],
		[
			"a signature by the older road",
			`POST iam.googleapis.com/v1/projects/acme-rooms/serviceAccounts/${SEATED}:signJwt`,
			{},
		],
		[
			"a new key",
			`POST iam.googleapis.com/v1/projects/acme-rooms/serviceAccounts/${SEATED}/keys`,
			{},
		],
		[
			"a new storage key",
			"POST storage.googleapis.com/storage/v1/projects/acme-rooms/hmacKeys",
			{},
		],
		["a token exchanged", "POST sts.googleapis.com/v1/token", {}],
		["a token refreshed", "POST oauth2.googleapis.com/token", {}],
		[
			"a token refreshed by the older road",
			"POST www.googleapis.com/oauth2/v4/token",
			{},
		],
		[
			"an API key's text",
			"GET apikeys.googleapis.com/v2/projects/acme-rooms/locations/global/keys/k/keyString",
			undefined,
		],
	])("is refused, whoever says: %s", (_name, line, body) => {
		expect(verdict(line, body)).toMatchObject({
			pass: false,
			refused: expect.any(String),
		});
	});

	it("refuses a seated account's token asked for with a body it didn't read", () => {
		const asked = judgeCloudRequest(
			{
				...request(`POST ${TOKENS}/${SEATED}:generateAccessToken`),
				unread: true,
			},
			judgement,
		);
		expect(asked).toMatchObject({ pass: false, refused: expect.any(String) });
	});
});

describe("a request the door and Google could read two ways", () => {
	it.each([
		["another host", "GET example.com/compute/v1/projects/acme-rooms"],
		[
			"a host that only ends like Google's",
			"GET evilgoogleapis.com/v1/projects/acme-rooms",
		],
		[
			"a dot segment",
			`DELETE ${COMPUTE}/acme-rooms/../acme-prod/zones/z/instances/i`,
		],
		[
			"a dot segment escaped",
			`DELETE ${COMPUTE}/acme-rooms/%2e%2E/acme-prod/zones/z/instances/i`,
		],
		["an empty segment", `DELETE ${COMPUTE}/acme-rooms/zones//instances/i`],
		[
			"an escape of an escape",
			`DELETE ${COMPUTE}/acme-rooms%252Fx/zones/z/instances/i`,
		],
		[
			"a project that holds a slash",
			`DELETE ${COMPUTE}/acme-rooms%2F..%2Facme-prod/zones/z/instances/i`,
		],
		["a bucket that holds a slash", `DELETE ${STORAGE}/room-scratch%2Fo/o/a`],
		[
			"a slash escaped before any project",
			"POST cloudresourcemanager.googleapis.com/v1/projects%2Facme-prod:setIamPolicy",
		],
		[
			"a method said in the query",
			`GET ${COMPUTE}/acme-prod/zones/z/instances/i?$httpMethod=DELETE`,
		],
		[
			"a method override said in the query",
			`GET ${COMPUTE}/acme-prod/zones/z/instances/i?a=1&X-HTTP-Method-Override=DELETE`,
		],
		["a backslash", `DELETE ${COMPUTE}/acme-rooms/zones\\z/instances/i`],
	])("is refused: %s", (_name, line) => {
		expect(verdict(line)).toMatchObject({
			pass: false,
			refused: expect.any(String),
		});
	});

	it("takes the graver of a method and the one a header puts in its place", () => {
		const base = request(`POST ${COMPUTE}/acme-prod/zones/z/instances`);
		const listed = judgeCloudRequest({ ...base, override: "GET" }, judgement);
		expect(listed).toMatchObject({
			pass: true,
			recorded: [{ production: true }],
		});
		const read = judgeCloudRequest(
			{ ...base, method: "GET", override: "get" },
			judgement,
		);
		expect(read).toEqual({ pass: true, recorded: [] });
	});
});

describe("a batch", () => {
	const batch = (parts: readonly CloudRequest[] | undefined): CloudRequest => ({
		...request("POST compute.googleapis.com/batch/compute/v1"),
		...(parts === undefined ? {} : { parts }),
	});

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

	it("isn't sent where one request it holds wouldn't be", () => {
		const asked = judgeCloudRequest(
			batch([
				request(`GET ${COMPUTE}/acme-prod/zones/z/instances`),
				request(`DELETE ${COMPUTE}/acme-prod/zones/z/instances/i`),
			]),
			judgement,
		);
		expect(asked).toMatchObject({ pass: false, ask: { project: "acme-prod" } });
	});

	it.each([
		["it wasn't split", batch(undefined)],
		["it holds a batch", batch([batch([])])],
		[
			"it holds more than Google takes",
			batch(Array.from({ length: 1001 }, () => request(`GET ${COMPUTE}/a`))),
		],
	])("is refused where %s", (_name, held) => {
		expect(judgeCloudRequest(held, judgement)).toMatchObject({
			pass: false,
			refused: expect.any(String),
		});
	});
});

describe("what a change is recorded as", () => {
	it("says both methods where a header puts one in another's place", () => {
		const sent = judgeCloudRequest(
			{
				...request(`POST ${COMPUTE}/acme-rooms/zones/z/instances`),
				override: "PATCH",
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

	it("reads a body's keys and a long list within it", () => {
		const long = Array.from({ length: 200_000 }, () => 0);
		const asked = verdict(`POST ${COMPUTE}/acme-prod/zones/z/instances`, {
			long,
			"ssh-keys": 1,
		});
		expect(asked).toMatchObject({ pass: false, ask: { production: true } });
	});
});
