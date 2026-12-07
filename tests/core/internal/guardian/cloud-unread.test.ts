/**
 * What the production cloud gate says of a call it couldn't read for
 * sure: of the first such call among those found, in one clause for
 * a room and a session alike.
 */

import { describe, expect, it } from "vitest";
import { unreadSaid } from "../../../../lib/core/internal/guardian/cloud-unread.ts";
import { cloudCallsFound } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

const ZONES =
	"https://compute.googleapis.com/compute/v1/projects/acme-prod/zones";
const said = (command: string) => unreadSaid(cloudCallsFound(command));
const clause = (cause: string) =>
	`its command ${cause}, so what it would do can't be read`;

describe("what is said of a call that isn't read for sure", () => {
	it("is the cause, as a clause that stands alone", () => {
		expect(said(`curl --sile ${ZONES}`)).toBe(
			clause(
				"gives curl a word opening --sile that is no option of curl 8.23's",
			),
		);
	});

	it("is said of the first such call, past each that is read", () => {
		expect(said(`curl -s ${ZONES}; curl -K f ${ZONES}; curl --sile x`)).toBe(
			clause("has curl take options or headers from a file (-K)"),
		);
	});

	it("is nothing where each call is read", () => {
		expect(said(`curl -s ${ZONES}`)).toBeUndefined();
		expect(
			said(`curl -X DELETE ${ZONES}/a; gcloud projects list`),
		).toBeUndefined();
	});

	it("is nothing of a program that is no fetch", () => {
		expect(said("gcloud --sile projects list")).toBeUndefined();
	});
});
