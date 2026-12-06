import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	changeName,
	recordChange,
	recordLine,
} from "../../../extensions/production-cloud-guardian/record.ts";

const dirs: string[] = [];

afterEach(() => {
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true });
});

// A made-up production project, as the person's settings would name one.
const FINDINGS = {
	command:
		"gcloud run services update api --project acme-prod --update-env-vars TOKEN=s3cret",
	projects: ["acme-prod"],
	pointed: [],
	writes: [
		"gcloud run services update api --project acme-prod --update-env-vars TOKEN=s3cret",
	],
	grave: [],
};

describe("the record of changes let through", () => {
	it("names a change by its words before any flag or value", () => {
		expect(changeName(FINDINGS.writes[0] ?? "")).toBe(
			"gcloud run services update api",
		);
		expect(changeName("curl -sSX POST https://x/a?key=s3cret")).toBe("curl");
		expect(changeName("TOKEN=s3cret gcloud compute ssh vm")).toBe(
			"gcloud compute ssh vm",
		);
		// Quotes are gone by now, so what a value holds is what stops it.
		expect(changeName("curl https://user:s3cret@x/a")).toBe("curl");
		expect(changeName("http POST x.example Authorization:Bearer s3cret")).toBe(
			"http POST x.example",
		);
	});

	it("keeps when, which projects and each change, never the command", () => {
		const line = recordLine(FINDINGS, new Date("2026-12-02T16:00:00Z"));
		expect(JSON.parse(line)).toEqual({
			at: "2026-12-02T16:00:00.000Z",
			projects: ["acme-prod"],
			pointed: [],
			changes: ["gcloud run services update api"],
		});
		expect(line).not.toContain("s3cret");
	});

	// The round on #2759: a script's loop made one line of thousands
	// of the same change.
	it("keeps a change once however often it is made", () => {
		const writes = Array.from({ length: 3 }, () => FINDINGS.writes[0] ?? "");
		const line = recordLine({ ...FINDINGS, writes }, new Date(0));

		expect(JSON.parse(line).changes).toEqual([
			"gcloud run services update api",
		]);
		expect(JSON.parse(line)).not.toHaveProperty("more");
	});

	it("keeps fifty changes and counts the rest", () => {
		const writes = Array.from(
			{ length: 53 },
			(_, at) => `gcloud run services update api${at} --project acme-prod`,
		);
		const line = JSON.parse(recordLine({ ...FINDINGS, writes }, new Date(0)));
		const fifty = JSON.parse(
			recordLine({ ...FINDINGS, writes: writes.slice(0, 50) }, new Date(0)),
		);

		expect(line.changes).toHaveLength(50);
		expect(line.more).toBe(3);
		expect(fifty.changes).toHaveLength(50);
		expect(fifty).not.toHaveProperty("more");
	});

	it("adds a line each, making the folder it needs", () => {
		const dir = mkdtempSync(join(tmpdir(), "cloud-record-"));
		dirs.push(dir);
		const path = join(dir, "state", "changes.jsonl");
		recordChange(FINDINGS, path);
		recordChange(FINDINGS, path);
		expect(readFileSync(path, "utf8").trim().split("\n")).toHaveLength(2);
	});

	it("stops nothing when the record can't be written", () => {
		// A folder that is a file, so making it fails at once and alike on
		// every machine.
		const dir = mkdtempSync(join(tmpdir(), "cloud-record-"));
		dirs.push(dir);
		const file = join(dir, "a-file");
		writeFileSync(file, "");
		expect(() =>
			recordChange(FINDINGS, join(file, "state", "changes.jsonl")),
		).not.toThrow();
	});
});
