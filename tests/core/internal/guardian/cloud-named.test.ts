import { describe, expect, it } from "vitest";
import { namedProjects } from "../../../../lib/core/internal/guardian/cloud-named.ts";
import { judgeProductionCloud } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

// Made-up projects: which projects are production is the person's to
// say, in their own settings, never in this package.
const PROJECTS = [{ id: "acme-prod", number: "111122223333" }];

const named = (text: string) => namedProjects(text, PROJECTS);
const judged = (command: string) =>
	judgeProductionCloud(command, { projects: PROJECTS })?.projects;

const COMPUTE = "https://compute.googleapis.com/compute/v1/projects";
const LOGS = "https://logging.googleapis.com/v2/entries:write";

// The risk register's row of 5 December 2026: a name a server reads
// and the guard did not.
describe("a project's name as a server reads it", () => {
	it.each([
		["projects/acme%2Dprod/zones", "a coded dash"],
		["projects/acme%2dprod/zones", "in small letters"],
		["projects/acm%65-prod/zones", "a coded letter"],
		["projects/acme%252Dprod/zones", "coded twice"],
		['{"logName":"projects/acme\\u002dprod"}', "as JSON writes it"],
		['{"logName":"projects/acme\\u002Dprod"}', "JSON's in capitals"],
		['{"url":"/projects/acme\\u00252Dprod"}', "an address in JSON"],
		["p=%5Cu002d&x=acme%5Cu002dprod", "JSON in a form"],
		["projects/%31%31%31122223333/zones", "its number, coded"],
		["projects/acme-prod%41", "as written alone"],
		["projects/acme%2Dprod%2541", "read once alone"],
		["gsutil ls -pacme%2Dprod", "run on with gsutil's flag"],
		['{"q":"x\\nacme-prod"}', "after JSON's line end"],
		['{"q":"\\tacme-prod"}', "after JSON's tab"],
		['{"q":"100%acme\\u002dprod"}', "JSON beside a percent sign"],
		['{"b":"{\\"n\\":\\"acme\\\\u002dprod\\"}"}', "JSON inside JSON"],
		['{"q":"acme\\\\u002dprod"}', "a backslash and a code, read twice"],
		['{"q":"9%acme\\u002dprod\\\\u0041"}', "read as JSON once alone"],
	])("is found in `%s`, %s", (text) => {
		expect(named(text)).toEqual(["acme-prod"]);
	});

	it("is found once, however many readings name it", () => {
		expect(named("acme-prod acme%2Dprod acme%252Dprod")).toEqual(["acme-prod"]);
	});

	it.each([
		["projects/acme%2Dprod%2Dstaging", "a longer name, coded"],
		["projects/acme%2Dprod2", "a letter beside it"],
		["projects/acme%25252Dprod", "coded three times"],
		["projects/acme%2Gprod", "no code at all"],
		["projects/acme\\u02dprod", "a JSON code cut short"],
		["projects/1%31%31%31122223333", "a longer number, coded"],
		['{"q":"acme\\\\\\\\u002dprod"}', "a backslash written three deep"],
		['{"q":"x\\nacme-prod-staging"}', "a longer name after a line end"],
	])("isn't found in `%s`, %s", (text) => {
		expect(named(text)).toEqual([]);
	});
});

describe("a call that names a project its command as written doesn't", () => {
	it.each([
		[`curl -X DELETE ${COMPUTE}/acme%2Dprod/zones/z/instances/i`, "curl"],
		[`wget --method=DELETE ${COMPUTE}/acme%2Dprod/zones/z/disks/d`, "wget"],
		[`http DELETE ${COMPUTE}/acme%2Dprod/zones/z/instances/i`, "httpie"],
		[`curl --json '{"logName":"projects/acme\\u002dprod"}' ${LOGS}`, "JSON"],
		[`curl -X POST -d 'p=acme%2Dprod' ${LOGS}`, "a form"],
	])("is judged by the coded name: `%s`, %s", (command) => {
		expect(judged(command)).toEqual(["acme-prod"]);
	});

	it.each([
		['gcloud compute instances delete i --project acme-"prod"', "half quoted"],
		["gcloud compute instances delete i --project acme-pr''od", "a gap"],
		["gcloud compute instances delete i --project acme\\-prod", "escaped"],
		[`curl -X DELETE ${COMPUTE}/acme-"prod"/zones/z/instances/i`, "curl's"],
		['CLOUDSDK_CORE_PROJECT=acme-"prod" gcloud compute disks delete d', "set"],
		['export P=acme-"prod"; gcloud compute disks delete d', "said before"],
		['gcloud compute disks delete d --project "acme-\\\nprod"', "over lines"],
	])("is judged by its words as the shell hands them: `%s`, %s", (command) => {
		expect(judged(command)).toEqual(["acme-prod"]);
	});

	it.each([
		[`--json '{"logName":"projects/acme-' --json 'prod/logs/x"}'`, "json"],
		[`-d '{"logName":"projects/acme-' --json 'prod/logs/x"}'`, "mixed"],
		[`-d '{"logName":"projects/acme-' --data-raw 'prod/logs/x"}'`, "raw"],
		[`-d'{"logName":"projects/acme-' -d'prod/logs/x"}'`, "run on"],
	])("is judged by curl's body pieces run together: `%s`, %s", (body) => {
		expect(judged(`curl ${body} ${LOGS}`)).toEqual(["acme-prod"]);
	});

	it("is still judged by the command as written, quotes and all", () => {
		const command = "echo 'x'acme-prod; gcloud compute disks delete d";

		expect(judged(command)).toEqual(["acme-prod"]);
	});

	it("is judged by a coded name the program is pointed at", () => {
		const pointed = judgeProductionCloud("gcloud compute disks delete d", {
			projects: PROJECTS,
			ambient: { gcloudProject: "acme%2Dprod" },
		});

		expect(pointed?.projects).toEqual(["acme-prod"]);
	});

	it("is asked about for nothing where curl parts the pieces by an `&`", () => {
		expect(judged(`curl -d 'project=acme-' -d 'prod' ${LOGS}`)).toEqual([
			"acme-prod",
		]);
	});

	it("isn't judged by pieces of two transfers, which no server reads as one", () => {
		const command = `curl -d 'p=acme-' ${LOGS} --next -d 'prod' ${LOGS}`;

		expect(judged(command)).toBeUndefined();
	});

	it("isn't judged where no reading names it", () => {
		expect(
			judged(`curl --json '{"logName":"projects/dev-x"}' ${LOGS}`),
		).toBeUndefined();
	});
});

// A room's ask makes a server's readings itself and refuses on what
// it finds, so there a reading of a reading turns work away.
describe("a command judged as written", () => {
	const written = (command: string, gcloudProject?: string) =>
		judgeProductionCloud(command, {
			projects: PROJECTS,
			ambient: { gcloudProject },
			asWritten: true,
		})?.projects;

	it("names no project by a coded address, which the session's guard does", () => {
		const command = `curl -X DELETE ${COMPUTE}/acme%2Dprod/zones/z/instances/i`;

		expect([written(command), judged(command)]).toEqual([
			undefined,
			["acme-prod"],
		]);
	});

	it("is pointed at no project by a coded name where it says none", () => {
		expect(
			written("gcloud compute instances delete i", "acme%2Dprod"),
		).toBeUndefined();
	});

	it("still names the project it writes out", () => {
		const command = `curl -X DELETE ${COMPUTE}/acme-prod/zones/z/instances/i`;

		expect([
			written(command),
			written("gcloud compute instances delete i", "acme-prod"),
		]).toEqual([["acme-prod"], ["acme-prod"]]);
	});
});
