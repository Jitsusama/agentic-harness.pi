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

/** The verdict that sends one change, and records it so. */
function records(production: boolean, project?: string) {
	const change = project === undefined ? {} : { project };
	return { pass: true, recorded: [{ ...change, production }] };
}

const READ = { pass: true, recorded: [] };
const CREDENTIAL = { pass: false, refused: "it yields a credential" };
const OLDER = {
	pass: false,
	refused: "a change through storage's older API isn't judged: use /storage/v1",
};
const TWO_WAYS = { pass: false, refused: "its path could be read two ways" };
const COMPUTE = "compute.googleapis.com/compute/v1/projects";
const BIGQUERY = "bigquery.googleapis.com/bigquery/v2/projects";
const STORAGE = "storage.googleapis.com/storage/v1/b";
const IAM = "iam.googleapis.com/v1/projects";
const SPANNER =
	"spanner.googleapis.com/v1/projects/acme-prod/instances/i/databases/d/sessions/s";
const TOKEN = `iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${SEATED}:generateAccessToken`;
const PRODUCTIONS = "it is production's";
const ACCESS = "it changes identities, keys or secrets";
const UNPLACED = "its service account shows no project of its own";
const UNREAD = "the door didn't read its body";

describe("an object's name that spells a verb", () => {
	const copy = `POST ${STORAGE}/room-scratch/o/x/copyTo/b/prod-backups/o`;

	it.each([
		`${copy}/y:list`,
		`${copy}/y:getIamPolicy`,
		`POST ${STORAGE}/room-scratch/o/x/rewriteTo/b/prod-backups/o/y:searchAll`,
	])("is no read, so the copy is recorded as production's: %s", (line) => {
		expect(verdict(line)).toMatchObject(records(true, "acme-rooms"));
	});

	it("leaves a grave field beside it to be asked about", () => {
		const open = `${copy}/public:list?destinationPredefinedAcl=publicRead`;

		expect(verdict(open)).toMatchObject(
			asks(true, `it sets destinationPredefinedAcl; ${PRODUCTIONS}`),
		);
	});

	it.each([
		`GET ${STORAGE}/room-scratch/o/keyString`,
		`GET ${STORAGE}/room-scratch/o/report:signBlob`,
		`GET ${STORAGE}/room-scratch/o/x:generateAccessToken`,
	])("is no credential's, so the read is sent: %s", (line) => {
		expect(verdict(line)).toEqual(READ);
	});

	// In production's bucket, where a grave verb would be asked about.
	it.each([
		`PATCH ${STORAGE}/prod-backups/o/x:setIamPolicy`,
		`PATCH ${STORAGE}/prod-backups/o/x:delete`,
	])("is no grave verb, so the change is sent and recorded: %s", (line) => {
		expect(verdict(line, {})).toMatchObject(records(true, "acme-prod"));
	});
});

describe("a service account that shows no project of its own", () => {
	const id = "104447772229990001111";

	it.each([
		[`DELETE ${IAM}/acme-rooms/serviceAccounts/${id}`, "it deletes"],
		[
			`POST ${IAM}/acme-rooms/serviceAccounts/${id}:setIamPolicy`,
			"its path ends in setIamPolicy",
		],
		[`DELETE ${IAM}/acme-rooms/serviceAccounts/${id}/keys/k`, "it deletes"],
	])("is asked about under a room's project: %s", (line, grave) => {
		expect(verdict(line, {})).toMatchObject(
			asks(false, `${grave}, ${ACCESS}; ${UNPLACED}`),
		);
	});

	it("is production's where its address says so in capitals", () => {
		const account = "x@ACME-PROD.IAM.GSERVICEACCOUNT.COM";
		const line = `DELETE ${IAM}/acme-rooms/serviceAccounts/${account}`;

		expect(verdict(line)).toMatchObject(
			asks(true, `it deletes, ${ACCESS}; ${PRODUCTIONS}`),
		);
	});

	it("is the room's where its address says so", () => {
		const line = `DELETE ${IAM}/acme-rooms/serviceAccounts/${SEATED}`;

		expect(verdict(line)).toMatchObject(records(false, "acme-rooms"));
	});
});

describe("a production project under another spelling", () => {
	it.each([
		["its number with a zero before it", "0123456789012", "123456789012"],
		["its id in capitals", "ACME-PROD", "acme-prod"],
	])("is production's by %s", (_name, written, project) => {
		const line = `DELETE ${COMPUTE}/${written}/zones/z/instances/i`;

		expect(verdict(line)).toMatchObject({
			pass: false,
			ask: [{ project, production: true }],
		});
	});

	it("is production's by its number written as one in a body", () => {
		const line = `PATCH ${COMPUTE}/acme-rooms/zones/z/instances/i`;

		expect(verdict(line, { projectNumber: 123456789012 })).toMatchObject(
			records(true, "acme-rooms"),
		);
	});

	it("is production's by a bucket made there, however its query spells it", () => {
		expect(verdict(`POST ${STORAGE}?project=ACME-PROD`, {})).toMatchObject(
			records(true, "acme-prod"),
		);
	});
});

describe("a host that names its bucket, or its service, another way", () => {
	it.each([
		"prod-backups.storage.mtls.googleapis.com",
		"prod-backups.storage.us-central1.rep.googleapis.com",
		"prod.backups.storage.googleapis.com",
		"prod-backups.content-storage.googleapis.com",
		"storage.storage.googleapis.com",
	])("refuses a change at %s, whatever its path spells", (host) => {
		const line = `DELETE ${host}/storage/v1/b/room-scratch/o/x`;

		expect(verdict(line)).toEqual(OLDER);
	});

	it("judges storage's own other names by the path", () => {
		const host = "storage.mtls.googleapis.com";

		expect(
			verdict(`DELETE ${host}/storage/v1/b/prod-backups/o/x`),
		).toMatchObject(asks(true, `it deletes; ${PRODUCTIONS}`));
	});

	it.each([
		"GET secretmanager-storage.p.googleapis.com/v1/projects/acme-prod/secrets/s/versions/latest:access",
		"GET iamcredentials-storage.p.googleapis.com/v1/x",
		"GET storage-iam.p.googleapis.com/v1/x",
	])("refuses a host that names storage and another service: %s", (line) => {
		expect(verdict(line)).toEqual({
			pass: false,
			refused: "a host that names storage and another service isn't judged",
		});
	});

	it.each([
		"GET www.googleapis.com/storage/../oauth2/v3/tokeninfo",
		"GET www.googleapis.com/storage/%2e%2E/oauth2/v3/tokeninfo",
		"GET prod-backups.storage.googleapis.com/a/./b",
	])("refuses a dot segment in the older API's path: %s", (line) => {
		expect(verdict(line)).toEqual(TWO_WAYS);
	});

	it("names the service in the path at the content host, as at www", () => {
		const host = "content.googleapis.com";

		expect(verdict(`POST ${host}/oauth2/v4/token`, {})).toEqual(CREDENTIAL);
		expect(
			verdict(`PATCH ${host}/storage/v1/b/prod-backups/o/a`, {}),
		).toMatchObject(records(true, "acme-prod"));
	});

	it("names the service in the path where its slash came escaped", () => {
		const host = "www.googleapis.com";

		expect(verdict(`POST ${host}/oauth2%2Fv4/token`, {})).toEqual(CREDENTIAL);
		expect(
			verdict(`PATCH ${host}/storage%2Fv1/b/prod-backups/o/a`, {}),
		).toEqual(OLDER);
	});
});

describe("a bucket the door didn't place", () => {
	it("is asked about where a grave change names it by address", () => {
		const line = `DELETE ${COMPUTE}/acme-rooms/zones/z/disks/d?source=gs://lost/a`;

		expect(verdict(line)).toMatchObject(
			asks(false, "it deletes; a bucket's project wasn't found"),
		);
	});

	it("is looked up no more than sixteen times for a whole batch", () => {
		const names = Array.from({ length: 24 }, (_, at) => `bucket-${at}`);
		const parts = [0, 8, 16].map((from) =>
			request(`PATCH ${STORAGE}/room-scratch/o/a`, {
				note: names
					.slice(from, from + 8)
					.map((name) => `gs://${name}/o`)
					.join(" "),
			}),
		);
		const batch = {
			...request("POST storage.googleapis.com/batch/storage/v1"),
			parts,
		};
		const known = (count: number) => ({
			...judgement,
			buckets: new Map<string, string | undefined>([
				...judgement.buckets,
				...names.slice(0, count).map((name): [string, string] => [name, "x"]),
			]),
		});

		expect(judgeCloudRequest(batch, known(14))).toEqual({
			pass: false,
			bucket: "bucket-14",
		});
		expect(judgeCloudRequest(batch, known(15))).toMatchObject({
			pass: true,
			recorded: [
				{ project: "acme-rooms" },
				{ project: "acme-rooms" },
				{ unsure: "it names more buckets than are looked up" },
			],
		});
	});
});

describe("a body the door and Google could read two ways", () => {
	const twice = (body: string, line = `POST ${BIGQUERY}/acme-prod/queries`) =>
		judgeCloudRequest({ ...request(line), body }, judgement);

	it.each([
		["as it is", '{"query":"DROP TABLE ds.t","query":"SELECT 1"}'],
		["escaped", '{"query":"DROP TABLE ds.t","quer\\u0079":"SELECT 1"}'],
		[
			"far from its colon",
			`{"query"${" ".repeat(100)}:"DROP TABLE ds.t","query":"SELECT 1"}`,
		],
		["in a record it holds", '{"query":"SELECT 1","a":[{"b":1,"b":2}]}'],
		["after a list", '{"query":"DROP TABLE ds.t","a":[],"query":"SELECT 1"}'],
	])("is not read where it writes a key twice, %s", (_name, body) => {
		expect(twice(body)).toMatchObject(asks(true, `${UNREAD}; ${PRODUCTIONS}`));
	});

	it("is read where two records hold the same key", () => {
		const body = '{"query":"SELECT 1","a":{"k":":"},"b":{"k":"{"}}';

		expect(twice(body)).toEqual(READ);
		expect(twice('{"query":"SELECT 1","a":{"k":1},"k":2}')).toEqual(READ);
	});

	it("makes no token where its lifetime is written twice", () => {
		const body = '{"lifetime":"43200s","lifetime":"600s"}';

		expect(twice(body, `POST ${TOKEN}`)).toEqual({
			pass: false,
			refused: "a token is asked for with a body the door can read",
		});
	});

	it.each(["lifetime=43200s", "Lifetime=43200s", "scope=x", "delegates=x"])(
		"makes no token where a field of it is in the query: %s",
		(query) => {
			expect(verdict(`POST ${TOKEN}?${query}`, {})).toEqual({
				pass: false,
				refused: "a token is asked for with its fields in the body",
			});
		},
	);

	it.each([
		"$req=%7B%22access%22%3A%5B%5D%7D",
		"$ct=application/x-protobuf",
		"%24req=x",
	])("is refused where the query may hold it: %s", (query) => {
		const line = `PATCH ${COMPUTE}/acme-rooms/zones/z/instances/i?${query}`;

		expect(verdict(line, {})).toEqual({
			pass: false,
			refused: "its query holds a key of Google's own the door doesn't know",
		});
	});

	it("is sent with the keys of Google's own that change nothing", () => {
		const line = `GET ${COMPUTE}/acme-prod/zones?$alt=json&$.xgafv=2&$fields=items&$prettyPrint=false`;

		expect(verdict(line)).toEqual(READ);
	});
});

describe("a POST that runs SQL", () => {
	const queries = `POST ${BIGQUERY}/acme-prod/queries`;

	it.each([
		[
			"a change after a WITH",
			"WITH a AS (SELECT 1) UPDATE ds.t SET x = 1 WHERE true",
		],
		[
			"an insert after a WITH",
			"WITH a AS (SELECT 1) INSERT ds.t (x) SELECT * FROM a",
		],
		[
			"a change in small letters",
			"with a as (select 1) update ds.t set x = 1 where true",
		],
		["a select into a table", "SELECT * INTO ds.u FROM ds.t"],
		["a comment that may end at a return", "--\rSELECT 1\nSELECT 2"],
		["a comment that may hold a comment", "/* /* */ SELECT 1 */ SELECT 2"],
	])("is recorded as a change for %s", (_name, query) => {
		expect(verdict(queries, { query })).toMatchObject(
			records(true, "acme-prod"),
		);
	});

	it.each([
		"SELECT update_time, created FROM ds.t",
		"-- a note\r\nSELECT 1",
		"/* a note */ (SELECT 1)",
	])("is a read still: %s", (query) => {
		expect(verdict(queries, { query })).toEqual(READ);
	});

	it("is asked about where a drop hides behind a bare return", () => {
		const query = "DROP --\rTABLE ds.t\n";

		expect(verdict(queries, { query })).toMatchObject(
			asks(true, `its SQL deletes or grants; ${PRODUCTIONS}`),
		);
	});

	it("is recorded with no doubt where SQL that isn't grave holds a setting", () => {
		const query = "INSERT INTO ds.t (zone) VALUES (@@time_zone)";
		const sent = verdict(`POST ${BIGQUERY}/acme-rooms/queries`, { query });

		expect(sent).toMatchObject(records(false, "acme-rooms"));
		expect(sent.pass && sent.recorded[0]).not.toHaveProperty("unsure");
	});

	it("is asked about where grave SQL rides a session", () => {
		const body = {
			query: "DROP TABLE ds.t",
			connectionProperties: [{ key: "session_id", value: "abc" }],
		};

		expect(verdict(`POST ${BIGQUERY}/acme-rooms/queries`, body)).toMatchObject(
			asks(
				false,
				"its SQL deletes or grants; its SQL names what it changes by an escape, or as it runs",
			),
		);
	});

	it.each<[string, string, unknown]>([
		[
			"at a service that isn't BigQuery",
			"POST dataflow.googleapis.com/v1b3/projects/acme-prod/jobs",
			{ configuration: { query: { query: "SELECT 1" } } },
		],
		[
			"at a service that isn't Spanner",
			"POST example.googleapis.com/v1/projects/acme-prod/sessions/s:executeSql",
			{ sql: "SELECT 1" },
		],
		[
			"where the job holds another kind beside the query",
			`POST ${BIGQUERY}/acme-prod/jobs`,
			{ configuration: { query: { query: "SELECT 1" }, copy: {} } },
		],
		[
			"where the query names a table to write, spelled another way",
			`POST ${BIGQUERY}/acme-prod/jobs`,
			{
				configuration: { query: { query: "SELECT 1", destination_table: {} } },
			},
		],
		[
			"where the query names a table to write, in another case",
			`POST ${BIGQUERY}/acme-prod/jobs`,
			{
				configuration: { query: { query: "SELECT 1", DestinationTable: {} } },
			},
		],
		[
			"where the query says how to write",
			`POST ${BIGQUERY}/acme-prod/jobs`,
			{
				configuration: {
					query: { query: "SELECT 1", writeDisposition: "WRITE_TRUNCATE" },
				},
			},
		],
		[
			"where the query says whether to make its table",
			`POST ${BIGQUERY}/acme-prod/jobs`,
			{
				configuration: {
					query: { query: "SELECT 1", createDisposition: "CREATE_IF_NEEDED" },
				},
			},
		],
		[
			"where the query may change a table's columns",
			`POST ${BIGQUERY}/acme-prod/jobs`,
			{
				configuration: {
					query: { query: "SELECT 1", schemaUpdateOptions: [] },
				},
			},
		],
		[
			"where the request's query holds a key of Spanner's SQL",
			`POST ${SPANNER}:executeSql?sql=x`,
			{ sql: "SELECT 1" },
		],
		[
			"where the request's query holds a key of BigQuery's SQL",
			`POST ${BIGQUERY}/acme-prod/queries?query=x`,
			{ query: "SELECT 1" },
		],
		[
			"where the request's query holds a key of a job's",
			`POST ${BIGQUERY}/acme-prod/jobs?Configuration.query.query=x`,
			{ configuration: { query: { query: "SELECT 1" } } },
		],
	])("is recorded as a change %s", (_name, line, body) => {
		expect(verdict(line, body)).toMatchObject(records(true, "acme-prod"));
	});

	it("is a read where a job is a query alone", () => {
		const body = {
			configuration: {
				query: { query: "SELECT 1", useLegacySql: false },
				dryRun: true,
				jobType: "QUERY",
				labels: { team: "x" },
			},
		};

		expect(verdict(`POST ${BIGQUERY}/acme-prod/jobs`, body)).toEqual(READ);
	});
});

describe("a batch", () => {
	const part = request(`DELETE ${COMPUTE}/acme-prod/zones/z/instances/i`);
	const batch = (parts: readonly CloudRequest[], rest = {}): CloudRequest => ({
		...request("POST compute.googleapis.com/batch/compute/v1"),
		parts,
		...rest,
	});

	it("is refused where a header changes its method", () => {
		const read = request(`GET ${COMPUTE}/acme-prod/zones/z/instances/i`);
		const sent = batch([read], { override: "DELETE" });

		expect(judgeCloudRequest(sent, judgement)).toEqual({
			pass: false,
			refused: "a batch that isn't sent by POST alone",
		});
	});

	it("is refused where its own method isn't POST", () => {
		const read = request(`GET ${COMPUTE}/acme-rooms/zones/z/instances/i`);
		const sent = { ...batch([read]), method: "DELETE" };

		expect(judgeCloudRequest(sent, judgement)).toEqual({
			pass: false,
			refused: "a batch that isn't sent by POST alone",
		});
		expect(judgeCloudRequest(batch([read]), judgement)).toEqual(READ);
	});

	it("is refused where a part names another host", () => {
		const other = { ...part, host: "example.googleapis.com" };

		expect(judgeCloudRequest(batch([other]), judgement)).toEqual({
			pass: false,
			refused: "request 1 of its batch: it names another host than its batch",
		});
	});

	it.each(["", "COMPUTE.googleapis.com"])(
		"judges a part at the batch's host where it says %j",
		(host) => {
			const sent = batch([{ ...part, host }]);

			expect(judgeCloudRequest(sent, judgement)).toMatchObject(
				asks(true, `it deletes; ${PRODUCTIONS}`),
			);
		},
	);
});

describe("a request for a credential by a verb not listed by name", () => {
	it.each([
		"GET gkemulticloud.googleapis.com/v1/projects/p/locations/l/awsClusters/c:generateAwsAccessToken",
		"POST cloudbuild.googleapis.com/v2/projects/p/locations/l/connections/c/repositories/r:accessReadWriteToken",
		"POST developerconnect.googleapis.com/v1/projects/p/locations/l/connections/c/gitRepositoryLinks/g:fetchReadToken",
		"POST sqladmin.googleapis.com/v1/projects/acme-rooms/instances/i:generateEphemeralCert",
		"POST sqladmin.googleapis.com/sql/v1beta4/projects/acme-rooms/instances/i/createEphemeral",
		"POST sqladmin.googleapis.com/v1/projects/acme-rooms/instances/i/sslCerts",
		"POST oslogin.googleapis.com/v1beta/users/u/projects/p/locations/l:signSshPublicKey",
		"POST gkehub.googleapis.com/v1/projects/p/locations/l/memberships/m:generateCredentials",
		"POST alloydb.googleapis.com/v1/projects/p/locations/l/clusters/c:generateClientCertificate",
		"GET example.googleapis.com/v1/things/t/generateAccessToken",
		"GET example.googleapis.com/v1/things/t/generateIdToken",
		"GET example.googleapis.com/v1/things/t/signBlob",
		"GET example.googleapis.com/v1/things/t/SIGNJWT",
		"POST sqladmin.googleapis.com/v1/projects/acme-rooms/instances/i:GENERATEEPHEMERALCERT",
		"POST developerconnect.googleapis.com/v1/projects/p/locations/l/connections/c/gitRepositoryLinks/g:FetchReadTOKEN",
	])("is refused: %s", (line) => {
		expect(verdict(line, {})).toEqual(CREDENTIAL);
	});

	it.each([
		"GET sqladmin.googleapis.com/v1/projects/acme-rooms/instances/i/sslCerts",
		"GET secretmanager.googleapis.com/v1/projects/acme-rooms/secrets/token",
		"GET pubsub.googleapis.com/v1/projects/acme-rooms/topics/mytoken",
	])("leaves a read of what is only named so: %s", (line) => {
		expect(verdict(line)).toEqual(READ);
	});
});

describe("a change to who may reach something, at a service of identities", () => {
	it("is asked about for a group's new member, under no project", () => {
		const line = "POST cloudidentity.googleapis.com/v1/groups/g/memberships";

		expect(verdict(line, {})).toMatchObject(
			asks(false, `${ACCESS}; its path names no project`),
		);
	});

	it.each([
		"POST admin.googleapis.com/admin/directory/v1/groups/g/members",
		"POST privilegedaccessmanager.googleapis.com/v1/projects/acme-prod/locations/global/entitlements/e/grants",
		"POST privateca.googleapis.com/v1/projects/acme-prod/locations/l/caPools/p/certificates",
	])("is grave: %s", (line) => {
		expect(verdict(line, {})).toMatchObject({
			pass: false,
			ask: [{ why: expect.stringContaining(ACCESS) }],
		});
	});

	it("is asked about for a machine's login keys under their older name", () => {
		const line = `POST ${COMPUTE}/acme-prod/zones/z/instances/i/setMetadata`;
		const body = { items: [{ key: "sshKeys", value: "a:ssh-ed25519 AAAA" }] };

		expect(verdict(line, body)).toMatchObject(
			asks(true, `it sets who may log in, or lets anyone in; ${PRODUCTIONS}`),
		);
	});
});

describe("a path read two ways", () => {
	it("starts above every project where its folder's slash came escaped", () => {
		const line =
			"DELETE cloudresourcemanager.googleapis.com/v3/folders%2F123/projects/acme-rooms";

		expect(verdict(line)).toMatchObject(
			asks(
				false,
				"it deletes; a folder or an organisation holds every project",
			),
		);
	});

	it("yields a credential that only the path as sent does", () => {
		const line = `POST ${IAM}/acme-rooms/serviceAccounts/a%2Fb/keys`;

		expect(verdict(line, {})).toEqual(CREDENTIAL);
	});

	it("is grave where only the path as sent ends in access", () => {
		const line = `PUT ${STORAGE}/prod-backups/acl/user%2Fx`;

		expect(verdict(line, {})).toMatchObject(
			asks(true, `its path ends in acl; ${PRODUCTIONS}`),
		);
	});
});
