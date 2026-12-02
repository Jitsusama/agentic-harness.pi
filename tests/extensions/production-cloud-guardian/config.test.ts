import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	parseProductionProjects,
	productionProjectsNow,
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
		expect(parseProductionProjects({ projects: [{ number: "1" }] }).ok).toBe(
			false,
		);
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
