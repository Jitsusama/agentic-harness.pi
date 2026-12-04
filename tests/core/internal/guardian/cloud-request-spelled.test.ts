import { describe, expect, it } from "vitest";
import {
	type CloudRequest,
	judgeCloudRequest,
	type RequestJudgement,
} from "../../../../lib/core/internal/guardian/cloud-request.ts";

// The third round on the door's judge: what Google may take under
// another spelling, and a name the lists didn't hold.

const SEATED = "pi-agents@acme-rooms.iam.gserviceaccount.com";

const judgement: RequestJudgement = {
	projects: [{ id: "acme-prod", number: "123456789012" }],
	tokensFor: [SEATED],
	buckets: new Map<string, string | undefined>([
		["prod-backups", "acme-prod"],
		["room-scratch", "acme-rooms"],
	]),
};

/** The verdict on `METHOD host/path`, with a body where one is given. */
function verdict(line: string, body?: unknown) {
	const [method = "", url = ""] = line.split(" ");
	const cut = url.indexOf("/");
	const request: CloudRequest = {
		method,
		host: url.slice(0, cut),
		target: url.slice(cut),
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	};
	return judgeCloudRequest(request, judgement);
}

/** The verdict that asks about one change, for this reason. */
function asks(why: string, project = "acme-prod") {
	return {
		pass: false,
		ask: [{ project, production: true, why: `${why}; it is production's` }],
		recorded: [],
	};
}

/** The verdict that sends one change, and records it so. */
function records(production: boolean, project: string) {
	return { pass: true, recorded: [{ project, production }] };
}

const READ = { pass: true, recorded: [] };
const CREDENTIAL = { pass: false, refused: "it yields a credential" };
const TWO_WAYS = { pass: false, refused: "its path could be read two ways" };
const STORAGE = "storage.googleapis.com/storage/v1/b";
const QUERIES =
	"bigquery.googleapis.com/bigquery/v2/projects/acme-prod/queries";
const ROOMS = "bigquery.googleapis.com/bigquery/v2/projects/acme-rooms/queries";
const JOBS = "bigquery.googleapis.com/bigquery/v2/projects/acme-prod/jobs";
const ROW =
	"bigtable.googleapis.com/v2/projects/acme-prod/instances/i/tables/t:mutateRow";
const IAM = "iam.googleapis.com/v1/projects";
const TOKEN = `iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${SEATED}:generateAccessToken`;
const SQL = "its SQL deletes or grants";
const UNREAD = "the door didn't read its body";

describe("the object a move names as its destination", () => {
	it.each([
		`POST ${STORAGE}/prod-backups/o/dump.sql/moveTo/o/x:list`,
		`POST ${STORAGE}/prod-backups/o/dump.sql/moveTo/o/x:getIamPolicy`,
	])("is an object's name, so the move is no read: %s", (line) => {
		expect(verdict(line)).toMatchObject(records(true, "acme-prod"));
	});

	it("is no object's name where the move's source is none", () => {
		const line = `POST ${STORAGE}/prod-backups/moveTo/o/x:setIamPolicy`;

		expect(verdict(line, {})).toMatchObject(
			asks("its path ends in setIamPolicy"),
		);
	});

	it("is no object's name after any other word", () => {
		const line = `POST ${STORAGE}/prod-backups/o/a/other/o/x:setIamPolicy`;

		expect(verdict(line, {})).toMatchObject(
			asks("its path ends in setIamPolicy"),
		);
	});
});

describe("a delete the session's reader of SQL doesn't find", () => {
	it.each([
		[
			"after a WITH, its table under another name",
			"WITH a AS (SELECT 1) DELETE ds.t AS x WHERE true",
		],
		["its table under another name", "DELETE ds.t x WHERE true"],
		["its table's name holding a space", "DELETE `ds.my table` WHERE true"],
		["comments about the name", "DELETE /* x */ ds.t /* y */ t WHERE true"],
		["in another case", "delete ds.t x where true"],
	])("is asked about, given %s", (_what, query) => {
		expect(verdict(`POST ${QUERIES}`, { query })).toMatchObject(asks(SQL));
	});

	it("is none where the word follows the WHERE, though the read is recorded", () => {
		const query = "SELECT * FROM ds.t WHERE action = 'delete'";

		expect(verdict(`POST ${QUERIES}`, { query })).toMatchObject(
			records(true, "acme-prod"),
		);
	});

	it.each([
		"MERGE",
		"TRUNCATE",
		"DROP",
		"ALTER",
		"CREATE",
		"GRANT",
		"REVOKE",
		"CALL",
		"DELETE",
	])("leaves a statement that opens with WITH and holds %s no read", (word) => {
		const query = `WITH a AS (SELECT 1) ${word} ds.t`;

		expect(verdict(`POST ${QUERIES}`, { query })).not.toEqual(READ);
		expect(
			verdict(`POST ${QUERIES}`, { query: "WITH a AS (SELECT 1) SELECT 2" }),
		).toEqual(READ);
	});
});

describe("a body's key spelled another way", () => {
	it.each([
		["in snake case", { delete_from_row: {} }, "delete_from_row"],
		["with a capital", { DeleteFromRow: {} }, "DeleteFromRow"],
	])("is the grave field it spells, %s", (_what, mutation, written) => {
		const body = { rowKey: "cm93", mutations: [mutation] };

		expect(verdict(`POST ${ROW}`, body)).toMatchObject(
			asks(`it sets ${written}`),
		);
	});

	it("is the grave field it spells in a query too", () => {
		const line = `POST ${STORAGE}/prod-backups/o?predefined_acl=publicRead`;

		expect(verdict(line, {})).toMatchObject(asks("it sets predefined_acl"));
	});

	it("is the SQL's own field", () => {
		expect(
			verdict(`POST ${QUERIES}`, { Query: "DROP TABLE ds.t" }),
		).toMatchObject(asks(SQL));
		expect(verdict(`POST ${QUERIES}`, { Query: "SELECT 1" })).toEqual(READ);
	});

	it.each([
		["a query", QUERIES, { query: "SELECT 1", Query: "DROP TABLE ds.t" }],
		[
			"a job",
			JOBS,
			{
				configuration: { query: { query: "SELECT 1" } },
				Configuration: { query: { query: "DROP TABLE ds.t" } },
			},
		],
		[
			"a job's query",
			JOBS,
			{ configuration: { query: { query: "SELECT 1", q_uery: "x" } } },
		],
	])("leaves %s unread where it is written twice", (_what, url, body) => {
		expect(verdict(`POST ${url}`, body)).toMatchObject(asks(UNREAD));
	});

	it("leaves a job a read where its own fields are in snake case", () => {
		const setup = {
			query: { query: "SELECT 1" },
			dry_run: true,
			job_type: "QUERY",
		};

		expect(verdict(`POST ${JOBS}`, { configuration: setup })).toEqual(READ);
		expect(
			verdict(`POST ${JOBS}`, { configuration: { ...setup, load: {} } }),
		).not.toEqual(READ);
	});

	it.each([
		["a capital", { Lifetime: "43200s" }, "a token lives an hour at most"],
		["a score", { life_time: "7200s" }, "a token lives an hour at most"],
		[
			"both spellings",
			{ lifetime: "600s", Lifetime: "43200s" },
			"a token is asked for with a body the door can read",
		],
	])("is a token's lifetime, written with %s", (_what, body, refused) => {
		expect(verdict(`POST ${TOKEN}`, body)).toEqual({ pass: false, refused });
	});

	it("is a token's field in the query under any part of its name", () => {
		expect(verdict(`POST ${TOKEN}?lifetime.seconds=43200`, {})).toEqual({
			pass: false,
			refused: "a token is asked for with its fields in the body",
		});
	});
});

describe("a production project named where the path names another", () => {
	it("is production's by its id in capitals in a field", () => {
		const query = "DROP TABLE `ACME-PROD.ds.t`";

		expect(verdict(`POST ${ROOMS}`, { query })).toMatchObject(
			asks(SQL, "acme-rooms"),
		);
		expect(
			verdict(`POST ${ROOMS}`, { query: "DROP TABLE `acme-rooms.ds.t`" }),
		).toMatchObject(records(false, "acme-rooms"));
	});

	it.each([
		"project=acme-rooms&project=ACME-PROD",
		"project=acme-rooms&Project=acme-prod",
		"PROJECT=0123456789012&project=acme-rooms",
		"project=acme-rooms&project=0123456789012",
	])(
		"is production's where a new bucket's project is written twice: %s",
		(query) => {
			const line = `POST ${STORAGE}?${query}&predefinedAcl=publicRead`;

			expect(verdict(line, { name: "x" })).toMatchObject({
				pass: false,
				ask: [{ production: true }],
			});
		},
	);

	it("is the room's by an address in capitals, so the delete is sent", () => {
		const account = "x@ACME-ROOMS.IAM.GSERVICEACCOUNT.COM";
		const line = `DELETE ${IAM}/acme-rooms/serviceAccounts/${account}`;

		expect(verdict(line)).toMatchObject(records(false, "acme-rooms"));
	});

	it("is production's by the address of an account named as a service agent is", () => {
		const account = "service-1@ACME-PROD.IAM.GSERVICEACCOUNT.COM";
		const line = `DELETE ${IAM}/acme-rooms/serviceAccounts/${account}`;

		expect(verdict(line)).toMatchObject({
			pass: false,
			ask: [{ production: true }],
		});
	});

	it("is production's by the number a service agent's name opens with", () => {
		const agent = "service-123456789012@gcp-sa-x.iam.gserviceaccount.com";
		const other = "service-99@gcp-sa-x.iam.gserviceaccount.com";

		expect(
			verdict(`DELETE ${IAM}/acme-rooms/serviceAccounts/${agent}`),
		).toMatchObject({ pass: false, ask: [{ production: true }] });
		expect(
			verdict(`DELETE ${IAM}/acme-rooms/serviceAccounts/${other}`),
		).toMatchObject(records(false, "acme-rooms"));
	});
});

describe("a credential under a name the lists didn't hold", () => {
	it.each([
		"GET redis.googleapis.com/v1/projects/acme-prod/locations/l/instances/c/authString",
		"GET recaptchaenterprise.googleapis.com/v1/projects/acme-prod/keys/k:retrieveLegacySecretKey",
		"GET parametermanager.googleapis.com/v1/projects/acme-prod/locations/l/parameters/p/versions/v:render",
		// A host that names storage beside another service.
		"GET gkemulticloud-storage.p.googleapis.com/v1/projects/p/locations/l/awsClusters/c:generateAwsAccessToken",
		"GET example-storage.p.googleapis.com/v1/things/t/generateAccessToken",
	])("is refused: %s", (line) => {
		expect(verdict(line)).toEqual(CREDENTIAL);
	});

	it.each([
		"GET sts-logs.storage.googleapis.com/keyString",
		"GET storage.googleapis.com/room-scratch/x:generateAccessToken",
	])("is an object's name at storage's own host, and read: %s", (line) => {
		expect(verdict(line)).toEqual(READ);
	});
});

describe("dots behind an escaped slash in the older API's path", () => {
	it.each([
		"GET www.googleapis.com/storage/x/y%2F..%2F..%2F..%2Foauth2/v3/tokeninfo",
		"GET storage.googleapis.com/room-scratch/a%2f.%2Fb",
		"GET storage.googleapis.com/room-scratch/a%2F%2e%2e",
	])("are refused: %s", (line) => {
		expect(verdict(line)).toEqual(TWO_WAYS);
	});

	it("are none in a name that only holds dots", () => {
		expect(verdict("GET storage.googleapis.com/room-scratch/a%2F..b")).toEqual(
			READ,
		);
	});
});
