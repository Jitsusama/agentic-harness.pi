import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import {
	createProductionCloudGuardian,
	explain,
	explainUnread,
} from "../../../extensions/production-cloud-guardian/review.ts";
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

const folder = mkdtempSync(join(tmpdir(), "pi-cloud-unread-cut-"));
for (let at = 0; at < 26; at += 1)
	writeFileSync(join(folder, `s${at}.sh`), "true\n");
writeFileSync(
	join(folder, "update.sh"),
	"gcloud run deploy web --project acme-prod\n",
);
const runs = (count: number): string =>
	Array.from({ length: count }, (_, at) => `bash s${at}.sh`).join("; ");

/** What the list of the unread says where it may be cut. */
const CUT = "No more than 8 are named: more may have gone unread.";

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

describe("the unread files a production cloud report names", () => {
	it("says the list may be cut where more went unread than it names", () => {
		// Twenty-six files: sixteen read, ten unread, eight of them named.
		const parsed = guardian.parse(runs(26), here);
		if (!parsed) throw new Error("nothing said of the files unread");

		const said = explainUnread(parsed);

		expect(said).toContain("```\ns16.sh\n```");
		expect(said).toContain("```\ns23.sh\n```");
		expect(said, "the ninth unread file is not named").not.toContain(
			"```\ns24.sh\n```",
		);
		expect(said).toContain(CUT);
	});

	it("says so of a held command's unread files too", () => {
		const parsed = guardian.parse(`${DELETE}; ${runs(26)}`, here);
		if (!parsed) throw new Error("nothing found");

		expect(explain(parsed)).toContain(CUT);
	});

	it("says nothing of a cut where every unread file is named", () => {
		// Twenty-three files: seven unread, each named.
		const parsed = guardian.parse(runs(23), here);
		if (!parsed) throw new Error("nothing said of the files unread");

		const said = explainUnread(parsed);

		expect(said).toContain("```\ns22.sh\n```");
		expect(said).not.toContain("are named");
	});

	it("names each limit a file may be past, its reading among them", () => {
		const parsed = guardian.parse(runs(17), here);
		if (!parsed) throw new Error("nothing said of the file unread");

		expect(explainUnread(parsed)).toContain(
			"Not read, past a limit on how many files, how deep or how much is read:\n\n```\ns16.sh\n```",
		);
	});

	it("runs the command though the word of its unread files can't be said", async () => {
		declareGuards(GUARDS.productionCloud);
		setGuardReportSink(() => {
			throw new Error("no transcript to write to");
		});
		const parsed = guardian.parse(runs(17), here);
		if (!parsed) throw new Error("nothing said of the file unread");

		expect(await guardian.review(parsed, here)).toBeUndefined();
		expect(recorded, "no change is recorded, none being found").toEqual([]);
	});

	it("fails as before where a change found can't be said", async () => {
		declareGuards(GUARDS.productionCloud);
		setGuardReportSink(() => {
			throw new Error("no transcript to write to");
		});
		const parsed = guardian.parse("bash update.sh", here);
		if (!parsed) throw new Error("nothing found");

		await expect(guardian.review(parsed, here)).rejects.toThrow(
			"no transcript to write to",
		);
		expect(recorded, "the change found is recorded all the same").toHaveLength(
			1,
		);
	});
});
