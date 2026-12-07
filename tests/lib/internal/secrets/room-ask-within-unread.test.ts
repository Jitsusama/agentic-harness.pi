/**
 * Where a second reading of a room's ask costs more than is read,
 * the ask is held to the change the first reading found: an unread
 * reading is never taken for one that found none.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import {
	reachesProduction,
	saidAhead,
} from "../../../../lib/internal/secrets/room-ask-production.ts";

/** The text a command holds that this test has read as costing more. */
const unread = vi.hoisted(() => ({ holding: undefined as string | undefined }));

vi.mock(
	"../../../../lib/internal/secrets/room-ask-within.ts",
	async (original) => {
		const real =
			await original<
				typeof import("../../../../lib/internal/secrets/room-ask-within.ts")
			>();
		return {
			...real,
			changeWithin: (
				...asked: Parameters<typeof real.changeWithin>
			): boolean | undefined =>
				unread.holding !== undefined && asked[0].includes(unread.holding)
					? undefined
					: real.changeWithin(...asked),
		};
	},
);

const JUDGED = { projects: [{ id: "prod-project", number: "123456789012" }] };
const CHANGES = "its command would change a production project";
const COPY = ["gcloud", "storage", "cp", "folders/5", "gs://bucket/x"];
// httpie's words, which the guard is asked of as the curl call they send.
const GET = [
	"http",
	"GET",
	"https://compute.googleapis.com/compute/v1/projects/prod-project/zones/z/instances/i",
	"--ignore-netrc",
];

afterEach(() => {
	unread.holding = undefined;
});

describe("a second reading of an ask that costs more than is read", () => {
	it("leaves a name that may be a file's as a change, no way out said", () => {
		expect(saidAhead(COPY, JUDGED, "SECRET")).toContain(
			"is a file of its own, that is written with ./ before it",
		);

		unread.holding = "./folders/5";

		expect(saidAhead(COPY, JUDGED, "SECRET")).toEqual(CHANGES);
	});

	it("holds a call sent to production as a change, read or not", () => {
		expect(reachesProduction(GET, JUDGED, "SECRET")).toBeUndefined();

		unread.holding = "curl -X GET";

		expect(reachesProduction(GET, JUDGED, "SECRET")).toEqual(CHANGES);
	});
});
