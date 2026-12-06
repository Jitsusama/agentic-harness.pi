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
const SPANNER =
	"spanner.googleapis.com/v1/projects/acme-prod/instances/i/databases/d/sessions/s";
const PRODUCTIONS = "it is production's";

describe("a grave change", () => {
	it.each<{ name: string; line: string; why: string } & Partial<CloudRequest>>([
		{
			name: "a delete",
			line: `DELETE ${COMPUTE}/acme-prod/zones/z/instances/i`,
			why: "it deletes",
		},
		{
			name: "a delete by its number",
			line: `DELETE ${COMPUTE}/123456789012/zones/z/instances/i`,
			why: "it deletes",
		},
		{
			name: "a delete said in a header's place",
			line: `POST ${COMPUTE}/acme-prod/zones/z/instances/i?a=1`,
			override: "DELETE",
			why: "it deletes",
		},
		{
			name: "a delete among a group's",
			line: `POST ${COMPUTE}/acme-prod/zones/z/instanceGroupManagers/g/deleteInstances`,
			body: JSON.stringify({ instances: [] }),
			why: "its path ends in deleteInstances",
		},
		{
			name: "a policy set",
			line: "POST cloudresourcemanager.googleapis.com/v1/projects/acme-prod:setIamPolicy",
			body: JSON.stringify({ policy: {} }),
			why: "its path ends in setIamPolicy",
		},
		{
			name: "a policy set, its colon escaped",
			line: "POST pubsub.googleapis.com/v1/projects/acme-prod/topics/t%3AsetIamPolicy",
			why: "its path ends in setIamPolicy",
		},
		{
			name: "a policy set, a letter of it escaped",
			line: "POST pubsub.googleapis.com/v1/projects/acme-prod/topics/t:set%49amPolicy",
			why: "its path ends in setIamPolicy",
		},
		{
			name: "a policy set in another case",
			line: "POST pubsub.googleapis.com/v1/projects/acme-prod/topics/t:SETIAMPOLICY",
			why: "its path ends in SETIAMPOLICY",
		},
		{
			name: "a policy set the older way",
			line: `POST ${COMPUTE}/acme-prod/zones/z/instances/i/setIamPolicy`,
			why: "its path ends in setIamPolicy",
		},
		{
			name: "a machine's account changed",
			line: `POST ${COMPUTE}/acme-prod/zones/z/instances/i/setServiceAccount`,
			why: "its path ends in setServiceAccount",
		},
		{
			name: "a project's metadata set",
			line: `POST ${COMPUTE}/acme-prod/setCommonInstanceMetadata`,
			why: "its path ends in setCommonInstanceMetadata",
		},
		{
			name: "many deleted at once",
			line: "POST firestore.googleapis.com/v1/projects/acme-prod/databases/d/documents:batchDelete",
			why: "its path ends in batchDelete",
		},
		{
			name: "a queue purged",
			line: "POST cloudtasks.googleapis.com/v2/projects/acme-prod/locations/l/queues/q:purge",
			why: "its path ends in purge",
		},
		{
			name: "a table's rows dropped",
			line: "POST bigtableadmin.googleapis.com/v2/projects/acme-prod/instances/i/tables/t:dropRowRange",
			why: "its path ends in dropRowRange",
		},
		{
			name: "a rule taken off",
			line: `POST ${COMPUTE}/acme-prod/global/securityPolicies/p/removeRule`,
			why: "its path ends in removeRule",
		},
		{
			name: "a service switched off",
			line: "POST serviceusage.googleapis.com/v1/projects/acme-prod/services/compute.googleapis.com:disable",
			why: "its path ends in disable",
		},
		{
			name: "a bucket's policy",
			line: `PUT ${STORAGE}/prod-backups/iam`,
			why: "its path ends in iam",
		},
		{
			name: "an object's access list",
			line: `POST ${STORAGE}/prod-backups/o/a/acl`,
			why: "its path ends in acl",
		},
		{
			name: "one entry of a bucket's default access list",
			line: `PUT ${STORAGE}/prod-backups/defaultObjectAcl/allUsers`,
			why: "its path ends in defaultObjectAcl",
		},
		{
			name: "a database's login",
			line: "POST sqladmin.googleapis.com/v1/projects/acme-prod/instances/i/users",
			why: "its path ends in users",
		},
		{
			name: "a storage key switched off",
			line: "PUT storage.googleapis.com/storage/v1/projects/acme-prod/hmacKeys/k",
			why: "its path ends in hmacKeys",
		},
		{
			name: "a new role",
			line: "POST iam.googleapis.com/v1/projects/acme-prod/roles",
			why: "it changes identities, keys or secrets",
		},
		{
			name: "a secret's new version",
			line: "POST secretmanager.googleapis.com/v1/projects/acme-prod/secrets/s:addVersion",
			why: "it changes identities, keys or secrets",
		},
		{
			name: "a secret's new version at a regional host",
			line: "POST secretmanager.us-central1.rep.googleapis.com/v1/projects/acme-prod/locations/us-central1/secrets/s:addVersion",
			why: "it changes identities, keys or secrets",
		},
		{
			name: "a new role at the mtls host",
			line: "POST iam.mtls.googleapis.com/v1/projects/acme-prod/roles",
			why: "it changes identities, keys or secrets",
		},
		{
			name: "a key ring at a host named with a dash",
			line: "POST us-cloudkms.googleapis.com/v1/projects/acme-prod/locations/us/keyRings",
			why: "it changes identities, keys or secrets",
		},
		{
			name: "keys that may log in",
			line: `POST ${COMPUTE}/acme-prod/zones/z/instances/i/setMetadata`,
			body: JSON.stringify({
				items: [{ key: "ssh-keys", value: "a:ssh-ed25519 AAAA" }],
			}),
			why: "it sets who may log in, or lets anyone in",
		},
		{
			name: "a Windows login",
			line: `POST ${COMPUTE}/acme-prod/zones/z/instances/i/setMetadata`,
			body: JSON.stringify({ items: [{ key: "windows-keys", value: "{}" }] }),
			why: "it sets who may log in, or lets anyone in",
		},
		{
			name: "a bucket opened by its query",
			line: `PATCH ${STORAGE}/prod-backups?predefinedAcl=publicRead`,
			why: "it sets predefinedAcl",
		},
		{
			name: "a bucket opened by a key of its query, escaped",
			line: `PATCH ${STORAGE}/prod-backups?predefined%41cl=publicRead`,
			why: "it sets predefinedAcl",
		},
		{
			name: "a bucket's access list in its body",
			line: `PATCH ${STORAGE}/prod-backups`,
			body: JSON.stringify({ acl: [{ entity: "user-x", role: "OWNER" }] }),
			why: "it sets acl",
		},
		{
			name: "a bucket's rule that deletes its objects",
			line: `PATCH ${STORAGE}/prod-backups`,
			body: JSON.stringify({ lifecycle: { rule: [] } }),
			why: "it sets lifecycle",
		},
		{
			name: "a dataset shared",
			line: `PATCH ${BIGQUERY}/acme-prod/datasets/d`,
			body: JSON.stringify({ access: [{ role: "OWNER" }] }),
			why: "it sets access",
		},
		{
			name: "a document deleted in a write",
			line: "POST firestore.googleapis.com/v1/projects/acme-prod/databases/d/documents:commit",
			body: JSON.stringify({ writes: [{ delete: "projects/x/documents/y" }] }),
			why: "it sets delete",
		},
		{
			name: "a table dropped",
			line: `POST ${BIGQUERY}/acme-prod/queries`,
			body: JSON.stringify({ query: "DROP TABLE ds.t" }),
			why: "its SQL deletes or grants",
		},
		{
			name: "a delete that starts as a read does",
			line: `POST ${BIGQUERY}/acme-prod/queries`,
			body: JSON.stringify({
				query: "WITH a AS (SELECT 1) DELETE ds.t WHERE true",
			}),
			why: "its SQL deletes or grants",
		},
		{
			name: "a table dropped by Spanner",
			line: `POST ${SPANNER}:executeSql`,
			body: JSON.stringify({ sql: "DROP TABLE t" }),
			why: "its SQL deletes or grants",
		},
		{
			name: "a table dropped from another project",
			line: `POST ${BIGQUERY}/acme-rooms/queries`,
			body: JSON.stringify({ query: "DROP TABLE `acme-prod.ds.t`" }),
			why: "its SQL deletes or grants",
		},
		{
			name: "a drop hidden from a plain search",
			line: `POST ${BIGQUERY}/acme-prod/queries`,
			body: JSON.stringify({ query: "DROP\u0009TABLE ds.t" }),
			why: "its SQL deletes or grants",
		},
		{
			name: "a service account's delete",
			line: "DELETE iam.googleapis.com/v1/projects/-/serviceAccounts/x@acme-prod.iam.gserviceaccount.com",
			why: "it deletes, it changes identities, keys or secrets",
		},
		{
			name: "a production account's delete under a room's project",
			line: "DELETE iam.googleapis.com/v1/projects/acme-rooms/serviceAccounts/x@acme-prod.iam.gserviceaccount.com",
			why: "it deletes, it changes identities, keys or secrets",
		},
		{
			name: "a body it didn't read",
			line: `POST ${BIGQUERY}/acme-prod/jobs`,
			unread: true,
			why: "the door didn't read its body",
		},
		{
			name: "a body that isn't JSON",
			line: `POST ${BIGQUERY}/acme-prod/jobs`,
			body: "{",
			why: "the door didn't read its body",
		},
		{
			name: "a body that is JSON and no record",
			line: `POST ${BIGQUERY}/acme-prod/jobs`,
			body: '"DROP"',
			why: "the door didn't read its body",
		},
	])(
		"to production is for the person to say: $name",
		({ name: _name, line, why, ...rest }) => {
			const asked = judgeCloudRequest({ ...request(line), ...rest }, judgement);
			expect(asked).toMatchObject(asks(true, `${why}; ${PRODUCTIONS}`));
		},
	);

	it("says what it asks about with no query and no body, and why", () => {
		const asked = verdict(
			`DELETE ${COMPUTE}/acme-prod/zones/z/instances/i?requestId=1`,
		);
		expect(asked).toEqual({
			pass: false,
			ask: [
				{
					project: "acme-prod",
					production: true,
					what: "DELETE compute.googleapis.com/compute/v1/projects/acme-prod/zones/z/instances/i",
					why: "it deletes; it is production's",
				},
			],
			recorded: [],
		});
	});

	it.each([
		`DELETE ${COMPUTE}/acme-rooms/zones/z/instances/i`,
		`DELETE ${STORAGE}/room-scratch/o/a%2Fb`,
		`DELETE ${STORAGE}/room-scratch/o/100%25%5Cdone`,
		`DELETE ${STORAGE}/room-scratch/o/dir%2F`,
		"POST cloudresourcemanager.googleapis.com/v1/projects/acme-rooms:setIamPolicy",
		"DELETE firestore.googleapis.com/v1/projects/acme-rooms/databases/d/documents/organizations/org_42",
		"DELETE logging.googleapis.com/v2/projects/acme-rooms/logs/a%2Fb",
	])("outside production is sent and recorded: %s", (line) => {
		expect(verdict(line, {})).toMatchObject({
			pass: true,
			recorded: [{ project: "acme-rooms", production: false }],
		});
	});

	it("isn't grave for a field or a word that only holds a grave one", () => {
		const sent = verdict(`PATCH ${COMPUTE}/acme-prod/zones/z/instances/i`, {
			accessConfigs: [],
			autoDelete: true,
			note: "deleteme",
		});
		expect(sent).toMatchObject({
			pass: true,
			recorded: [{ production: true }],
		});
	});

	it.each([
		[
			"POST cloudresourcemanager.googleapis.com/v3/folders/123:setIamPolicy",
			"its path ends in setIamPolicy; a folder or an organisation holds every project",
		],
		[
			"DELETE cloudresourcemanager.googleapis.com/v3/organizations/9/tagKeys",
			"it deletes; a folder or an organisation holds every project",
		],
		[
			"DELETE cloudresourcemanager.googleapis.com/v3/folders/123?project=acme-rooms",
			"it deletes; a folder or an organisation holds every project",
		],
		[
			"POST oslogin.googleapis.com/v1/users/a@example.com:importSshPublicKey",
			"its path ends in users, it changes identities, keys or secrets; its path names no project",
		],
		[
			"DELETE compute.googleapis.com/compute/v1/things/x?project=acme-rooms",
			"it deletes; its path names no project",
		],
		[
			`DELETE ${STORAGE}/lost/o/a`,
			"it deletes; a bucket's project wasn't found",
		],
	])("that shows no project is for the person to say: %s", (line, why) => {
		expect(verdict(line, {})).toMatchObject(asks(false, why));
	});

	it("is asked about where its body wasn't read, though its path names a room's project", () => {
		const unread = {
			...request(`POST ${BIGQUERY}/acme-rooms/queries`),
			unread: true,
		};
		expect(judgeCloudRequest(unread, judgement)).toMatchObject(
			asks(
				false,
				"the door didn't read its body; what it names is in the body",
			),
		);
		const garbled = {
			...request(`POST ${BIGQUERY}/acme-rooms/queries`),
			body: "{",
		};
		expect(judgeCloudRequest(garbled, judgement)).toMatchObject({
			pass: false,
			ask: [{ production: false }],
		});
	});

	it.each([
		["an escape", "DROP TABLE `acme\\x2dprod.ds.t`"],
		[
			"text built as it runs",
			"EXECUTE IMMEDIATE CONCAT('DROP TABLE `acme-', 'prod.ds.t`')",
		],
		[
			"text built as it runs, a comment between the two words",
			"EXECUTE/**/IMMEDIATE CONCAT('DROP TABLE `acme-', 'prod.ds.t`')",
		],
		[
			"text built as it runs, lines between the two words",
			["EXECUTE", "IMMEDIATE CONCAT('DROP TABLE `acme-', 'prod.ds.t`')"].join(
				"\n".repeat(9),
			),
		],
		[
			"a name where a setting it builds leads",
			"DECLARE p STRING DEFAULT CONCAT('acme-', 'prod'); SET @@dataset_project_id = p; DROP TABLE ds.t",
		],
	])(
		"is asked about where its SQL names what it drops by %s",
		(_name, query) => {
			expect(
				verdict(`POST ${BIGQUERY}/acme-rooms/queries`, { query }),
			).toMatchObject(
				asks(
					false,
					"its SQL deletes or grants; its SQL names what it changes by an escape, or as it runs",
				),
			);
		},
	);

	it("reads SQL only as far as a door's call may be read, and asks past it", () => {
		const long = "/* a */ DROP x ".repeat(420_000);
		const asked = verdict(`POST ${BIGQUERY}/acme-prod/queries`, {
			query: long,
		});
		expect(asked).toMatchObject({ pass: false, ask: [{ production: true }] });
		const read = `SELECT ${"a, ".repeat(2_100_000)}1`;
		expect(
			verdict(`POST ${BIGQUERY}/acme-prod/queries`, { query: read }),
		).toMatchObject({ pass: false, ask: [{ production: true }] });
	});
});
