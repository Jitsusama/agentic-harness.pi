import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import {
	createProductionCloudGuardian,
	explain,
} from "../../../extensions/production-cloud-guardian/review.ts";
import {
	MOST_SCRIPT_BYTES,
	scriptReader,
} from "../../../extensions/production-cloud-guardian/scripts.ts";
import type { ProductionFindings } from "../../../lib/core/internal/guardian/production-cloud-gate.ts";
import { setGuardReportSink } from "../../../lib/guardian/report.ts";
import { resetAway } from "../../../lib/internal/away/state.ts";
import {
	declareGuards,
	GUARDS,
} from "../../../lib/internal/guardian/guards.ts";
import { clear } from "../../../lib/internal/guardian/registry.ts";

// A made-up production project, as the person's settings would name one.
const DELETE = "gcloud compute instances delete cp-1 --project acme-prod";

const folder = mkdtempSync(join(tmpdir(), "pi-cloud-scripts-"));
mkdirSync(join(folder, "ops"));
writeFileSync(join(folder, "deploy.sh"), `#!/bin/bash\n${DELETE}\n`);
writeFileSync(join(folder, "ops", "deploy.sh"), `${DELETE}\n`);
writeFileSync(join(folder, "ops", "only-there.sh"), `${DELETE}\n`);
writeFileSync(
	join(folder, "update.sh"),
	"gcloud run deploy web --project acme-prod\n",
);
writeFileSync(join(folder, "list.sh"), "gcloud projects list\n");
writeFileSync(
	join(folder, "huge.sh"),
	`${DELETE}\n${"# padding\n".repeat(MOST_SCRIPT_BYTES / 10)}`,
);
writeFileSync(join(folder, "compiled"), `\u0000ELF ${DELETE}\n`);

const recorded: ProductionFindings[] = [];
const guardian = createProductionCloudGuardian(
	() => ({ projects: [{ id: "acme-prod", number: "111122223333" }] }),
	(findings) => recorded.push(findings),
);

type Ctx = Parameters<typeof guardian.review>[1];
const here = { hasUI: false, cwd: folder } as unknown as Ctx;

afterEach(() => {
	recorded.length = 0;
	setGuardReportSink(undefined);
	resetAway();
	clear();
});

afterAll(() => {
	rmSync(folder, { recursive: true, force: true });
});

describe("a command that runs a script file", () => {
	it("is detected for the file alone, since detect is told no folder", () => {
		expect(guardian.detect("bash deploy.sh"), "a script run").toBe(true);
		expect(guardian.detect("ls -la"), "no script, no cloud call").toBe(false);
	});

	it("isn't detected where no production project is listed", () => {
		const none = createProductionCloudGuardian(() => ({ projects: [] }));

		expect(none.detect("bash deploy.sh"), "with nothing listed").toBe(false);
	});

	it.each([
		"bash deploy.sh",
		"./deploy.sh",
		"ops/deploy.sh",
		`bash ${join(folder, "deploy.sh")}`,
	])(
		"is refused with no screen for the delete in the file: `%s`",
		async (command) => {
			declareGuards(GUARDS.productionCloud);
			const parsed = guardian.parse(command, here);
			if (!parsed) throw new Error("nothing found");

			expect(parsed.grave).toEqual([DELETE]);
			expect(await guardian.review(parsed, here)).toMatchObject({
				block: true,
				reason: expect.stringContaining("Not run: this deletes"),
			});
		},
	);

	it("is recorded and runs where the file changes production without a grave call", async () => {
		declareGuards(GUARDS.productionCloud);
		const parsed = guardian.parse("bash update.sh", here);
		if (!parsed) throw new Error("nothing found");

		expect(await guardian.review(parsed, here)).toBeUndefined();
		expect(recorded.map((one) => one.writes)).toEqual([
			["gcloud run deploy web --project acme-prod"],
		]);
	});

	it("shows the person which files were read with the command", () => {
		const parsed = guardian.parse("bash deploy.sh", here);
		if (!parsed) throw new Error("nothing found");

		expect(explain(parsed)).toContain(
			"Read with it, the script files it runs:\n\n```\ndeploy.sh\n```",
		);
	});

	it("says nothing of script files where the command runs none", () => {
		const parsed = guardian.parse(DELETE, here);
		if (!parsed) throw new Error("nothing found");

		expect(explain(parsed)).not.toContain("script files");
	});

	it.each([
		["bash list.sh", "the file reaches no production project"],
		["bash gone.sh", "there is no such file"],
		["bash ops", "the path is a folder"],
		["bash huge.sh", "the file is larger than a script is read at"],
		["./compiled", "the file is a compiled program"],
		["cd ops && bash only-there.sh", "a folder changed to isn't followed"],
	])("finds nothing in `%s`, where %s", (command) => {
		expect(guardian.parse(command, here)).toBeNull();
	});

	it("is judged by its own words alone where parse is told no folder", () => {
		expect(guardian.parse("bash deploy.sh")).toBeNull();
	});
});

describe("the reader of script files", () => {
	it("reads a file at the size limit and none past it", () => {
		const at = join(folder, "at.sh");
		writeFileSync(at, "x".repeat(MOST_SCRIPT_BYTES));
		const past = join(folder, "past.sh");
		writeFileSync(past, "x".repeat(MOST_SCRIPT_BYTES + 1));

		expect(scriptReader(folder)("at.sh")).toHaveLength(MOST_SCRIPT_BYTES);
		expect(scriptReader(folder)("past.sh")).toBeUndefined();
	});

	it("reads nothing that isn't a file, though it could be opened", () => {
		expect(scriptReader(folder)("/dev/null")).toBeUndefined();
	});

	it("finds a relative path from the folder it was given", () => {
		expect(scriptReader(join(folder, "ops"))("../list.sh")).toBe(
			"gcloud projects list\n",
		);
	});
});
