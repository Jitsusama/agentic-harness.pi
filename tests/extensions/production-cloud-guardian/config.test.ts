import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	parseProductionProjects,
	productionProjectsNow,
	productionProjectsProblem,
} from "../../../extensions/production-cloud-guardian/config.ts";

let folder = "";
let path = "";

const settings = (projects: unknown) =>
	JSON.stringify({ sections: { "production-cloud": { projects } } });

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "production-cloud-config-"));
	path = join(folder, "config.json");
});

afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

describe("the production-cloud settings", () => {
	it("parses projects by id and number, and none when absent", () => {
		expect(
			parseProductionProjects({
				projects: [{ id: "acme-prod", number: "1" }, { id: "acme-two" }],
			}),
		).toEqual({
			ok: true,
			value: [{ id: "acme-prod", number: "1" }, { id: "acme-two" }],
		});
		expect(parseProductionProjects(undefined)).toEqual({ ok: true, value: [] });
		expect(parseProductionProjects({ projects: "acme-prod" })).toMatchObject({
			ok: false,
		});
	});

	it("drops only a bad entry, naming it, and takes a number as written", () => {
		expect(
			parseProductionProjects({
				projects: [
					{ number: "1" },
					{ id: "acme-prod", number: 111122223333 },
					{ id: "acme-two", number: true },
				],
			}),
		).toEqual({
			ok: true,
			value: [{ id: "acme-prod", number: "111122223333" }, { id: "acme-two" }],
			dropped: "entry 1 has no id; acme-two's number isn't a project number",
		});
	});

	it("says what it dropped, and that a file won't parse", () => {
		writeFileSync(path, settings([{ id: "acme-prod" }, {}]));
		expect(productionProjectsNow(path)).toEqual([{ id: "acme-prod" }]);
		expect(productionProjectsProblem()).toBe(
			"some projects were left out: entry 2 has no id",
		);
		writeFileSync(path, "{ half");
		productionProjectsNow(path);
		expect(productionProjectsProblem()).toMatch(/isn't JSON/);
	});

	it("reads the list from the file, and none with no file", () => {
		expect(productionProjectsNow(path)).toEqual([]);
		writeFileSync(path, settings([{ id: "acme-prod" }]));
		expect(productionProjectsNow(path)).toEqual([{ id: "acme-prod" }]);
	});

	it("keeps the last good list while the file won't parse", () => {
		writeFileSync(path, settings([{ id: "acme-prod" }]));
		expect(productionProjectsNow(path)).toEqual([{ id: "acme-prod" }]);
		writeFileSync(path, "{ half saved");
		expect(productionProjectsNow(path)).toEqual([{ id: "acme-prod" }]);
	});
});
