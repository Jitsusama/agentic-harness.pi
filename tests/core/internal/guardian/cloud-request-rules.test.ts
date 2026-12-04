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

function verdict(
	line: string,
	body?: unknown,
	rest: Partial<CloudRequest> = {},
) {
	return judgeCloudRequest({ ...request(line, body), ...rest }, judgement);
}

/** The verdict that asks about one change, for this reason. */
function asks(production: boolean, why: string) {
	return { pass: false, ask: [{ production, why }], recorded: [] };
}

/** The verdict that sends one change of `project`'s, and records it. */
function records(project: string) {
	return { pass: true, recorded: [{ project, production: false }] };
}

const READ = { pass: true, recorded: [] };
const CREDENTIAL = { pass: false, refused: "it yields a credential" };
const THING = "example.googleapis.com/v1/projects/acme-prod/things/t";
const ROOMS = "example.googleapis.com/v1/projects/acme-rooms/things";
const INSTANCES = "compute.googleapis.com/compute/v1/projects";
const INSTANCE = `${INSTANCES}/acme-prod/zones/z/instances/i`;
const ROOM_INSTANCES = `${INSTANCES}/acme-rooms/zones/z/instances`;
const ACCOUNTS = "iam.googleapis.com/v1/projects/-/serviceAccounts";
const TOKENS = "iamcredentials.googleapis.com/v1";
const TOKEN = `${TOKENS}/projects/-/serviceAccounts/${SEATED}:generateAccessToken`;
const BIGQUERY = "bigquery.googleapis.com/bigquery/v2/projects";
const PRODUCTIONS = "it is production's";
const NO_PROJECT = "its path names no project";
const ACCESS = "it changes identities, keys or secrets";
const LOGS_IN = "it sets who may log in, or lets anyone in";

describe("a POST whose path ends in a verb that reads", () => {
	it.each([
		"cloudresourcemanager.googleapis.com/v1/projects/acme-prod:getAncestry",
		`${THING}:getEffectiveFirewalls`,
		`${THING}:testIamPermissions`,
		`${THING}:searchAll`,
		"datastore.googleapis.com/v1/projects/acme-prod:lookup",
		`${THING}/documents:batchGet`,
		`${THING}/documents:runQuery`,
		`${THING}/documents:runAggregationQuery`,
		`${THING}/sessions/s:read`,
		`${THING}/sessions/s:streamingRead`,
		"logging.googleapis.com/v2/entries:tail",
		`${THING}:analyzeIamPolicy`,
		`${THING}:getEffectiveOrgPolicy`,
		`${THING}:searchAllResources`,
		`${THING}:listen`,
		`${THING}:lookupEntry`,
		`${THING}:batchGetDocuments`,
		`${INSTANCE}/getIamPolicy`,
		"example.googleapis.com/v1/b/x/o/y:searchAll",
		`${ACCOUNTS}/${SEATED}/keys:list`,
	])("is sent and not recorded: %s", (url) => {
		expect(verdict(`POST ${url}`)).toEqual(READ);
	});

	it.each<[string, string, unknown?]>([
		["by another method", `PUT ${THING}:testIamPermissions`],
		["in one reading of two", `POST ${ROOM_INSTANCES}/t%2FgetIamPolicy`],
		[
			"by a verb that starts as one",
			`POST ${ROOMS}/t:analyzeIamPolicyLongrunning`,
		],
		["by a verb that ends as one", `POST ${ROOMS}/t:relist`],
		["by a query that runs what it names", `POST ${ROOMS}/t:query`],
		["by a word after a slash, off compute", `POST ${ROOMS}/t/getIamPolicy`],
		["by a verb whose colon came escaped", `POST ${ROOMS}/t%3AsearchAll`],
		[
			"where its SQL reads and its path reads two ways",
			`POST ${BIGQUERY}/acme-rooms%2Fx/queries`,
			{ query: "SELECT 1" },
		],
		[
			"where its SQL reads under another verb",
			`POST ${BIGQUERY}/acme-rooms/queries:cancel`,
			{ query: "SELECT 1" },
		],
		[
			"where a job's SQL reads and it isn't a job",
			`POST ${BIGQUERY}/acme-rooms/datasets`,
			{ configuration: { query: { query: "SELECT 1" } } },
		],
	])("is recorded as a change %s", (_name, line, body) => {
		expect(verdict(line, body)).toMatchObject({
			pass: true,
			recorded: [{ what: expect.any(String) }],
		});
	});

	it("is asked about where its SQL reads and more wasn't read", () => {
		const query = `POST ${BIGQUERY}/acme-rooms/queries`;

		expect(
			verdict(query, { query: "SELECT 1" }, { unread: true }),
		).toMatchObject(
			asks(
				false,
				"the door didn't read its body; what it names is in the body",
			),
		);
	});
});

describe("a request that yields a credential, whatever it is called", () => {
	it.each([
		["a token refreshed", "GET securetoken.googleapis.com/v1/token"],
		[
			"a sign-in",
			"POST identitytoolkit.googleapis.com/v1/accounts:signInWithPassword",
		],
		[
			"a read of the service that makes tokens",
			`GET ${TOKENS}/projects/-/serviceAccounts/${SEATED}/allowedLocations`,
		],
		["a token with more after it", `POST ${TOKEN}/more`],
		[
			"a token for what isn't a service account",
			`POST ${TOKENS}/projects/-/others/${SEATED}:generateAccessToken`,
		],
		[
			"a token under a folder",
			`POST ${TOKENS}/folders/-/serviceAccounts/${SEATED}:generateAccessToken`,
		],
		[
			"a seated account's token from another service",
			`POST ${ACCOUNTS}/${SEATED}:generateAccessToken`,
		],
	])("refuses %s", (_name, line) => {
		expect(verdict(line)).toEqual(CREDENTIAL);
	});

	it("refuses a token whose lifetime isn't text", () => {
		expect(verdict(`POST ${TOKEN}`, { lifetime: ["600s"] })).toEqual({
			pass: false,
			refused: "a token lives an hour at most",
		});
	});

	it("refuses a method it doesn't know under one it does", () => {
		expect(verdict(`BREW ${THING}`, undefined, { override: "GET" })).toEqual({
			pass: false,
			refused: "its method, or the one a header names, isn't one method",
		});
	});
});

describe("a grave change to production, by each of its marks", () => {
	it.each<[string, string, unknown?]>([
		["its path ends in bulkDelete", `POST ${THING}/bulkDelete`],
		["its path ends in destroy", `POST ${THING}:destroy`],
		["its path ends in truncate", `POST ${THING}:truncate`],
		["its path ends in wipe", `POST ${THING}:wipe`],
		["its path ends in erase", `POST ${THING}:erase`],
		["it sets defaultObjectAcl", `PATCH ${THING}`, { defaultObjectAcl: [] }],
		["it sets bindings", `PATCH ${THING}`, { policy: { bindings: [] } }],
		["it sets iamConfiguration", `PATCH ${THING}`, { iamConfiguration: {} }],
		[
			"it sets deleteAllDataFromTable",
			`PATCH ${THING}`,
			{ deleteAllDataFromTable: true },
		],
		[
			"it sets deleteFromRow",
			`PATCH ${THING}`,
			{ mutations: [{ deleteFromRow: {} }] },
		],
		[
			"it sets deleteFromFamily",
			`PATCH ${THING}`,
			{ mutations: [{ deleteFromFamily: { familyName: "f" } }] },
		],
		[
			"it sets deleteFromColumn",
			`PATCH ${THING}`,
			{ mutations: [{ deleteFromColumn: { familyName: "f" } }] },
		],
		[
			"it sets predefinedDefaultObjectAcl",
			`PATCH ${THING}?predefinedDefaultObjectAcl=publicRead`,
		],
		[
			"it sets destinationPredefinedAcl",
			`POST ${THING}?destinationPredefinedAcl=publicRead`,
		],
		[
			LOGS_IN,
			`PATCH ${THING}`,
			{ items: [{ key: "enable-oslogin", value: "FALSE" }] },
		],
		[LOGS_IN, `PATCH ${THING}`, { members: ["allUsers"] }],
		[LOGS_IN, `PATCH ${THING}`, { members: ["allAuthenticatedUsers"] }],
		[
			ACCESS,
			"POST apikeys.googleapis.com/v2/projects/acme-prod/locations/global/keys",
		],
		[ACCESS, "PATCH iap.googleapis.com/v1/projects/acme-prod/brands/b"],
	])("asks, since %s: %s", (why, line, body) => {
		expect(verdict(line, body)).toMatchObject(
			asks(true, `${why}; ${PRODUCTIONS}`),
		);
	});

	it("asks about a change to who may reach anything, under no project", () => {
		const levels =
			"POST accesscontextmanager.googleapis.com/v1/accessPolicies/p/accessLevels";

		expect(verdict(levels)).toMatchObject(
			asks(false, `${ACCESS}; ${NO_PROJECT}`),
		);
	});
});

describe("whose a grave change is", () => {
	it.each([
		[
			"a service account's, by its address",
			`DELETE ${ACCOUNTS}/deployer@acme-rooms.iam.gserviceaccount.com`,
			"acme-rooms",
		],
		[
			"a service account's, by the number it starts with",
			`DELETE ${ACCOUNTS}/999-compute@developer.gserviceaccount.com`,
			"999",
		],
		[
			"an app's, at the service that holds apps",
			"DELETE appengine.googleapis.com/v1/apps/acme-rooms/services/s",
			"acme-rooms",
		],
		[
			"a new bucket's, by the project its query names",
			"DELETE storage.googleapis.com/storage/v1/b?project=acme-rooms",
			"acme-rooms",
		],
	])("is %s", (_name, line, project) => {
		expect(verdict(line)).toMatchObject(records(project));
	});

	it("is a service agent's project, by its number", () => {
		const agent = "service-123456789012@gcp-sa-thing.iam.gserviceaccount.com";

		expect(verdict(`DELETE ${ACCOUNTS}/${agent}`)).toMatchObject({
			ask: [{ project: "123456789012", production: true }],
		});
	});

	it.each([
		[
			"a service account named by its id alone",
			`DELETE ${ACCOUNTS}/104447772229990001111`,
			`it deletes, ${ACCESS}`,
		],
		[
			"an app's, at a service that holds none",
			"DELETE example.googleapis.com/v1/apps/acme-rooms/services/s",
			"it deletes",
		],
		[
			"a bucket's, at a service that holds none",
			"DELETE example.googleapis.com/v1/b/room-scratch/things/t",
			"it deletes",
		],
		[
			"the project a query names, where no bucket is made",
			"DELETE storage.googleapis.com/storage/v1/notifications/n?project=acme-rooms",
			"it deletes",
		],
		[
			"the project a query names, at a service that holds no buckets",
			"DELETE example.googleapis.com/v1/b?project=acme-rooms",
			"it deletes",
		],
	])("is nobody's the door can see: %s", (_name, line, why) => {
		expect(verdict(line)).toMatchObject(asks(false, `${why}; ${NO_PROJECT}`));
	});

	it("is production's where the path names it and holds no project", () => {
		const named = "DELETE example.googleapis.com/v1/things/acme-prod";

		expect(verdict(named)).toMatchObject(
			asks(true, `it deletes; ${PRODUCTIONS}`),
		);
	});

	it("is a bucket's project at storage's other name", () => {
		const object =
			"DELETE commondatastorage.googleapis.com/storage/v1/b/prod-backups/o/x";

		expect(verdict(object)).toMatchObject(
			asks(true, `it deletes; ${PRODUCTIONS}`),
		);
	});

	it("is shown where the body is blank", () => {
		const blank = verdict(`DELETE ${ROOMS}/t`, undefined, { body: " \n" });

		expect(blank).toMatchObject(records("acme-rooms"));
	});
});

describe("a request the door reads in storage's and RPC's own ways", () => {
	it("refuses a change to a bucket named in the older host", () => {
		const host = "prod-backups.commondatastorage.googleapis.com";

		expect(verdict(`DELETE ${host}/storage/v1/b/room-scratch/o/x`)).toEqual({
			pass: false,
			refused:
				"a change through storage's older API isn't judged: use /storage/v1",
		});
	});

	it("sends a read the older API calls a Get", () => {
		const read = "GET storage.googleapis.com/?Action=GetObjectThing";

		expect(verdict(read)).toEqual(READ);
	});

	it("asks for the first bucket a batch needs", () => {
		const part = (bucket: string) =>
			request(`DELETE storage.googleapis.com/storage/v1/b/${bucket}/o/x`);
		const batch = {
			...request("POST storage.googleapis.com/batch/storage/v1"),
			parts: [part("unknown-one"), part("unknown-two")],
		};

		expect(judgeCloudRequest(batch, judgement)).toEqual({
			pass: false,
			bucket: "unknown-one",
		});
	});

	it.each([
		["%E2%80%A8", "a line separator"],
		["%E2%80%A9", "a paragraph separator"],
	])("refuses a segment that holds %s, %s", (escaped) => {
		expect(verdict(`GET ${THING}${escaped}x`)).toEqual({
			pass: false,
			refused: "its path could be read two ways",
		});
	});

	it.each([
		["a dotted start and more than two segments", "v1.1/Things/t"],
		["two segments and no dot", "v1/Things"],
	])("sends a read with %s as no RPC", (_name, path) => {
		expect(verdict(`GET example.googleapis.com/${path}`)).toEqual(READ);
	});
});
