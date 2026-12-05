import { describe, expect, it } from "vitest";
import {
	type CloudRequest,
	judgeCloudRequest,
	type RequestJudgement,
} from "../../../../lib/core/internal/guardian/cloud-request.ts";
import {
	lastOf,
	placeOf,
	queryOf,
	readingsOf,
} from "../../../../lib/core/internal/guardian/cloud-request-path.ts";

const judgement: RequestJudgement = {
	projects: [{ id: "acme-prod", number: "123456789012" }],
	tokensFor: [],
	buckets: new Map([
		["prod-backups", "acme-prod"],
		["room-scratch", "acme-rooms"],
	]),
};

/** A request from `METHOD host/path`. */
function request(line: string): CloudRequest {
	const [method = "", url = ""] = line.split(" ");
	const cut = url.indexOf("/");
	return { method, host: url.slice(0, cut), target: url.slice(cut) };
}

function verdict(line: string, rest: Partial<CloudRequest> = {}) {
	return judgeCloudRequest({ ...request(line), ...rest }, judgement);
}

const COMPUTE = "compute.googleapis.com/compute/v1/projects";
const STORAGE = "storage.googleapis.com/storage/v1/b";
const INSTANCE = `${COMPUTE}/acme-prod/zones/z/instances/i`;
const TWO_WAYS = "its path could be read two ways";
const OLDER =
	"a change through storage's older API isn't judged: use /storage/v1";

describe("a request to a host that isn't Google's", () => {
	it.each([
		["another host", "GET example.com/compute/v1/projects/acme-rooms"],
		[
			"a host that only ends like Google's",
			"GET evilgoogleapis.com/v1/projects/acme-rooms",
		],
		["Google's name with no service", "GET googleapis.com/v1/projects/a"],
		[
			"Google's name with more after it",
			"GET compute.googleapis.com.example.com/v1/projects/a",
		],
		["a host with a port", "GET compute.googleapis.com:443/v1/projects/a"],
	])("is refused: %s", (_name, line) => {
		expect(verdict(line)).toEqual({
			pass: false,
			refused: "the token isn't put on a request to another host",
		});
	});

	it("reads a host in any case", () => {
		expect(verdict("GET Compute.GoogleAPIs.com/compute/v1/projects/a")).toEqual(
			{
				pass: true,
				recorded: [],
			},
		);
	});

	it("refuses a cluster's own API behind Google's host, a read too", () => {
		const line =
			"GET connectgateway.googleapis.com/v1/projects/1/locations/l/gkeMemberships/m/api/v1/namespaces/prod/secrets";
		expect(verdict(line)).toEqual({
			pass: false,
			refused: "a cluster's own API isn't judged by this door",
		});
	});
});

describe("a request whose method isn't one the door knows", () => {
	it.each<[string, Partial<CloudRequest>]>([
		["a method of another kind", { method: "TRACE" }],
		["no method", { method: "" }],
		["two methods in a header's place", { override: "GET, DELETE" }],
		["a method with space after it there", { override: "DELETE " }],
		["words there", { override: "patch (dry run, already approved) of" }],
	])("is refused: %s", (_name, rest) => {
		expect(verdict(`POST ${INSTANCE}`, rest)).toEqual({
			pass: false,
			refused: "its method, or the one a header names, isn't one method",
		});
	});

	it("takes the graver of a method and the one a header puts in its place", () => {
		const line = `POST ${COMPUTE}/acme-prod/zones/z/instances`;
		expect(verdict(line, { override: "GET" })).toMatchObject({
			pass: true,
			recorded: [{ production: true }],
		});
		expect(verdict(line, { method: "GET", override: "get" })).toEqual({
			pass: true,
			recorded: [],
		});
		expect(verdict(line, { method: "get", override: "Delete" })).toMatchObject({
			pass: false,
			ask: [{ what: `GET as DELETE ${line.slice(5)}` }],
		});
	});

	it.each([
		["a method", "?$httpMethod=DELETE"],
		["a method, a letter of its key escaped", "?%24httpMetho%64=DELETE"],
		["a method after another key", "?a=1&X-HTTP-Method-Override=DELETE"],
		[
			"a method, its key escaped and in another case",
			"?x-http-METHOD-overrid%65=DELETE",
		],
		["a header", "?$httpHeaders=X-HTTP-Method-Override%3ADELETE"],
		["a method after a second question mark", "?a=1?&$httpMethod=DELETE"],
	])("is refused where its query names %s", (_name, query) => {
		expect(verdict(`GET ${INSTANCE}${query}`)).toEqual({
			pass: false,
			refused: "its query names a method or a header",
		});
	});

	it("takes such a word in a query's value for no method", () => {
		expect(verdict(`GET ${INSTANCE}?filter=httpMethod`)).toEqual({
			pass: true,
			recorded: [],
		});
	});
});

describe("a request the door and Google could read two ways", () => {
	it.each([
		[
			"a dot segment",
			`DELETE ${COMPUTE}/acme-rooms/../acme-prod/zones/z/instances/i`,
		],
		[
			"a dot segment escaped",
			`DELETE ${COMPUTE}/acme-rooms/%2e%2E/acme-prod/zones/z/instances/i`,
		],
		["one dot", `GET ${COMPUTE}/acme-rooms/./zones`],
		["an empty segment", `DELETE ${COMPUTE}/acme-rooms/zones//instances/i`],
		["a slash at its end", `POST ${COMPUTE}/acme-prod:setIamPolicy/`],
		[
			"an escape of an escape",
			`DELETE ${COMPUTE}/acme-rooms%252Fx/zones/z/instances/i`,
		],
		["an escape that is none", `GET ${COMPUTE}/acme-rooms/zones/%zz`],
		[
			"dots behind an escaped slash",
			`DELETE ${COMPUTE}/acme-rooms%2F..%2Facme-prod/zones/z/instances/i`,
		],
		["nothing behind an escaped slash", `GET ${COMPUTE}/acme-rooms/zones%2F`],
		["a backslash", `DELETE ${COMPUTE}/acme-rooms/zones\\z/instances/i`],
		["a backslash escaped", `DELETE ${COMPUTE}/acme-rooms/zones%5Cz`],
		["a NUL escaped", `GET ${COMPUTE}/acme-rooms/zones%00`],
		["a mark that turns the text", `GET ${COMPUTE}/acme-rooms/z%E2%80%AEx`],
		["a letter outside ASCII", `GET ${COMPUTE}/acme-rooms/zön`],
		["a fragment", `GET ${COMPUTE}/acme-rooms/zones#x`],
		["a fragment in its query", `GET ${COMPUTE}/acme-rooms/zones?a=1#x`],
		["a query's key that can't be decoded", `GET ${COMPUTE}/acme-rooms?%zz=1`],
		[
			"a query's value that can't be decoded",
			`GET ${COMPUTE}/acme-rooms?a=%e0`,
		],
	])("is refused: %s", (_name, line) => {
		expect(verdict(line)).toEqual({ pass: false, refused: TWO_WAYS });
	});

	it.each([
		["holds a space", "/compute/v1/projects/acme-rooms/zones /z"],
		["holds a line's end", "/compute/v1/projects/acme-rooms/zones\n"],
		["starts with no slash", "compute/v1/projects/acme-rooms"],
		["is empty", ""],
	])("is refused where its target %s", (_name, target) => {
		expect(verdict(`GET ${COMPUTE}`, { target })).toEqual({
			pass: false,
			refused: TWO_WAYS,
		});
	});

	it.each([
		[
			"a project behind an escaped slash",
			"POST cloudresourcemanager.googleapis.com/v1/projects%2Facme-prod:setIamPolicy",
			"its path ends in setIamPolicy; it is production's",
		],
		[
			"a verb behind an escaped slash",
			`POST ${COMPUTE}/acme-prod/zones/z/instances/i%2FsetIamPolicy`,
			"its path ends in setIamPolicy; it is production's",
		],
		[
			"a second bucket behind an escaped slash",
			`DELETE ${STORAGE}/room-scratch%2Fx%2Fb%2Fprod-backups/iam`,
			"it deletes, its path ends in iam; it is production's",
		],
	])("reads both ways and takes the graver: %s", (_name, line, why) => {
		expect(verdict(line)).toMatchObject({
			pass: false,
			ask: [{ production: true, why }],
		});
	});

	it("refuses a credential that only one of the two ways yields", () => {
		const keys = "iam.googleapis.com/v1/projects/acme-rooms/serviceAccounts";
		for (const line of [`POST ${keys}%2Fx/keys`, `POST ${keys}/x%2Fkeys`]) {
			expect(verdict(line)).toEqual({
				pass: false,
				refused: "it yields a credential",
			});
		}
	});

	it("takes a read for one only where both ways read", () => {
		const topic = "pubsub.googleapis.com/v1/projects/acme-rooms/topics";
		expect(verdict(`POST ${topic}/t%2Fu:getIamPolicy`)).toEqual({
			pass: true,
			recorded: [],
		});
		expect(verdict(`POST ${topic}/t:getIamPolicy%2Fpublish`)).toMatchObject({
			pass: true,
			recorded: [{ project: "acme-rooms" }],
		});
	});

	it.each([
		[
			"$rpc",
			"POST pubsub.googleapis.com/$rpc/google.pubsub.v1.Publisher/DeleteTopic",
		],
		[
			"$rpc, escaped",
			"POST pubsub.googleapis.com/%24rpc/google.pubsub.v1.Publisher/ListTopics",
		],
		[
			"gRPC's path",
			"POST pubsub.googleapis.com/google.pubsub.v1.Publisher/DeleteTopic",
		],
	])("refuses a call by its RPC name: %s", (_name, line) => {
		expect(verdict(line)).toEqual({
			pass: false,
			refused: "a call by its RPC name isn't judged: use its REST path",
		});
	});

	it("takes a REST path of two segments, the first with a dot, for no RPC", () => {
		expect(verdict("GET compute.googleapis.com/v1.1/projects")).toEqual({
			pass: true,
			recorded: [],
		});
	});
});

describe("a request to storage's older API", () => {
	it.each([
		"GET storage.googleapis.com/room-scratch/dir%2Ffile",
		"GET storage.googleapis.com/room-scratch/a//b/",
		"GET storage.googleapis.com/prod-backups/projects/date=2024-01-01/part.parquet",
		"GET room-scratch.storage.googleapis.com/dir%2Ffile",
		"HEAD my_bucket.storage.googleapis.com/b/other/o/x",
		"GET sts-logs.storage.googleapis.com/keyString",
		"GET storage.googleapis.com/",
		"GET commondatastorage.googleapis.com/room-scratch/a",
		"GET room.scratch.commondatastorage.googleapis.com/a",
	])("is sent and not recorded where it reads: %s", (line) => {
		expect(verdict(line)).toEqual({ pass: true, recorded: [] });
	});

	it.each([
		"DELETE storage.googleapis.com/prod-backups/a/b/room-scratch",
		"DELETE storage.googleapis.com/prod-backups/projects/acme-rooms/dump.sql",
		"DELETE prod-backups.storage.googleapis.com/b/room-scratch",
		"PUT prod-backups.storage.googleapis.com/a/b",
		"PUT storage.googleapis.com/room-scratch/a?acl",
		"POST storage.googleapis.com/room-scratch?delete",
		"DELETE storage.mtls.googleapis.com/prod-backups/a",
		"DELETE prod-backups.storage.mtls.googleapis.com/a",
		"DELETE commondatastorage.googleapis.com/prod-backups/a",
		"DELETE storage.googleapis.com/%73torage/v1/b/prod-backups/o/a",
		"DELETE storage.googleapis.com/storage/v2/b/prod-backups/o/a",
		"DELETE storage.googleapis.com/storage/v1x/b/prod-backups",
		"DELETE www.googleapis.com/%73torage/v1/b/prod-backups/o/a",
	])("is refused where it changes anything: %s", (line) => {
		expect(verdict(line)).toEqual({ pass: false, refused: OLDER });
	});

	it("is refused where a header puts a change in a read's place", () => {
		const line = "GET storage.googleapis.com/prod-backups/a";
		expect(verdict(line, { override: "DELETE" })).toEqual({
			pass: false,
			refused: OLDER,
		});
	});

	it.each([
		`DELETE ${STORAGE}/prod-backups/o/a`,
		"DELETE storage.mtls.googleapis.com/storage/v1/b/prod-backups/o/a",
		"DELETE storage.us-central1.rep.googleapis.com/storage/v1/b/prod-backups/o/a",
		"DELETE www.googleapis.com/storage/v1/b/prod-backups/o/a",
		"DELETE storage.googleapis.com/upload/storage/v1/b/prod-backups/o/a",
		"DELETE storage.googleapis.com/download/storage/v1/b/prod-backups/o/a",
	])("isn't what a request to the newer one is: %s", (line) => {
		expect(verdict(line)).toMatchObject({
			pass: false,
			ask: [{ project: "acme-prod", why: "it deletes; it is production's" }],
		});
	});
});

describe("how a target reads", () => {
	it("names a host's services by each word of it", () => {
		const place = placeOf(
			"us-central1-aiplatform.mtls.googleapis.com",
			"/v1/x",
		);
		expect([...place.services]).toEqual([
			"us",
			"central1",
			"aiplatform",
			"mtls",
		]);
		expect(place).toMatchObject({ older: false, buckets: false });
	});

	it("names the oldest host's service from its path, decoded", () => {
		const place = placeOf("www.googleapis.com", "/%63ompute/v1/projects/p");
		expect([...place.services]).toEqual(["www", "compute", "v1"]);
		const other = placeOf("compute.googleapis.com", "/iam/v1/projects/p");
		expect([...other.services]).toEqual(["compute"]);
	});

	it("takes a bucket named before the host for storage alone", () => {
		expect(placeOf("iam.sts.storage.googleapis.com", "/storage/v1/b")).toEqual({
			services: new Set(["storage"]),
			older: true,
			buckets: false,
		});
	});

	it("finds buckets after a `b` on the hosts that hold them", () => {
		expect(
			placeOf("firebasestorage.googleapis.com", "/v0/b/x/o/y"),
		).toMatchObject({ older: false, buckets: true });
		expect(
			placeOf("storage.googleapis.com", "/batch/storage/v1"),
		).toMatchObject({ older: false, buckets: true });
	});

	it("decodes a query's keys and values once, a plus as a space", () => {
		expect(queryOf("a=1&&b%3D=c%26d&e+f=g+h&i&j=k=l&%2525=%2525")).toEqual([
			["a", "1"],
			["b=", "c&d"],
			["e f", "g h"],
			["i", ""],
			["j", "k=l"],
			["%25", "%25"],
		]);
		expect(queryOf("")).toEqual([]);
		expect(queryOf("a=%")).toBeUndefined();
	});

	it("reads a path as sent, and again with each escaped slash a slash", () => {
		expect(readingsOf("/", false)).toEqual([[]]);
		expect(readingsOf("/v1/a+b/c%3Ad", false)).toEqual([["v1", "a+b", "c:d"]]);
		expect(readingsOf("/v1/a%2Fb/c", false)).toEqual([
			["v1", "a/b", "c"],
			["v1", "a", "b", "c"],
		]);
	});

	it("keeps an object's name whole only where buckets are, after a bucket's `o`", () => {
		const path = "/storage/v1/b/x/o/a%2F%2F..%2Fb%5C/acl";
		expect(readingsOf(path, true)).toEqual([
			["storage", "v1", "b", "x", "o", "a//../b\\", "acl"],
		]);
		expect(readingsOf(path, false)).toBeUndefined();
		expect(readingsOf("/storage/v1/c/x/o/a%2F%2Fb", true)).toBeUndefined();
		expect(readingsOf("/storage/v1/b/x/p/a%2F%2Fb", true)).toBeUndefined();
	});

	it("cuts a last segment's verb at its last colon, where it is one", () => {
		expect(lastOf(["projects", "example.com:web:setIamPolicy"])).toEqual({
			name: "example.com:web",
			verb: "setIamPolicy",
		});
		expect(lastOf(["projects", "example.com:acme-web"])).toEqual({
			name: "example.com:acme-web",
		});
		expect(lastOf(["projects", "p:"])).toEqual({ name: "p:" });
		expect(lastOf([])).toEqual({ name: "" });
	});
});
