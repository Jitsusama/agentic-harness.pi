/**
 * An ask from another machine that the cloud guard reads as a change
 * over every project, for a word that may be a file of the room's
 * own: `folders/5` is a folder of Google's to the guard, and a
 * room copying its own folder of that name is told how to say so.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fileRoomAsk } from "../../../../lib/internal/secrets/room-ask.ts";

let runtime: string;
beforeEach(() => {
	runtime = mkdtempSync(join(tmpdir(), "room-ask-way-out-"));
});
afterEach(() => {
	rmSync(runtime, { recursive: true, force: true });
});

/** Why `argv` is refused before Joel sees it, with a made-up production project listed. */
async function refusal(argv: readonly string[]): Promise<string | undefined> {
	const body = JSON.stringify({
		kind: "secret-ask",
		item: "op://Work/Registry/token",
		argv,
		why: "To read the registry's list.",
		given: "TOKEN",
		minutes: 2,
	});
	const filed = await fileRoomAsk(body, {
		machine: "room-8",
		session: "ABC123",
		runtimeDir: runtime,
		projects: [{ id: "prod-project", number: "123456789012" }],
		signal: new AbortController().signal,
		waitsMs: 5_000,
	});
	return filed.why;
}

const CHANGES = "its command would change a production project";
const NOT_FROM_AWAY =
	", and nothing that may reach production is asked for from another machine";

describe("an ask the guard reads as a change over every project", () => {
	// Above to the room's reading alone, which named the first only:
	// a room that mended it was refused again for the next.
	it("names each word that stands over every project to the room's reading", async () => {
		const argv = ["gcloud", "storage", "cp", "folders/5:a", "folders/6:b"];

		expect(await refusal([...argv, "gs://b/x"])).toContain(
			"its command names folders/5:a and folders/6:b in a call of gcloud's that is no read",
		);
		expect(await refusal([...argv, "gs://b/x"])).toContain(
			"; a file of any of those names is written with ./ before it",
		);
		const noFile = await refusal([...argv, "folders/7:a,b", "gs://b/x"]);
		expect(noFile).toContain(
			"its command names folders/5:a, folders/6:b and folders/7:a,b in a call of gcloud's that is no read",
		);
		expect(noFile).not.toContain("is written with ./ before it");
		expect(
			await refusal([
				"gcloud",
				"storage",
				"cp",
				"folders/5:a",
				"--source=folders/5:a",
				"gs://b/x",
			]),
		).toContain(
			"its command names folders/5:a in a call of gcloud's that is no read",
		);
	});

	it.each([
		[["gcloud", "storage", "cp", "folders/5", "gs://bucket/x"], "folders/5"],
		[["gcloud", "builds", "submit", "--source=folders/5"], "folders/5"],
	])("says the way out where %j may name a file", async (argv, word) => {
		expect(await refusal(argv)).toContain(
			`${CHANGES}; if ${word} is a file of its own, that is written with ./ before it${NOT_FROM_AWAY}`,
		);
	});

	it.each([
		[["gcloud", "logging", "sinks", "delete", "a,folders/1/sinks/s"]],
		[
			[
				"gcloud",
				"asset",
				"feeds",
				"delete",
				"//cloudasset.googleapis.com/organizations/1/feeds/f",
			],
		],
		[["gcloud", "projects", "delete", "prod-project"]],
	])("says no way out where %j names no file", async (argv) => {
		expect(await refusal(argv)).toContain(`${CHANGES}${NOT_FROM_AWAY}`);
	});

	// Written as a file's, each is a change over every project still:
	// the name is not why.
	it.each([
		[["gcloud", "organizations", "delete", "1", "--log-file=folders/5"]],
		[
			[
				"gcloud",
				"scc",
				"findings",
				"update-marks",
				"organizations/1/sources/2/findings/3",
				"--security-marks=a=b",
			],
		],
		[
			[
				"gcloud",
				"iam",
				"roles",
				"delete",
				"r",
				"--organization=1",
				"--description=organizations/1/roles/r",
			],
		],
	])("says no way out where the name in %j is not why", async (argv) => {
		expect(await refusal(argv)).toContain(`${CHANGES}${NOT_FROM_AWAY}`);
	});

	it.each([
		[
			["sh", "-c", "gcloud storage cp folders/5 gs://bucket/x"],
			"if folders/5 is a file of its own, that is written with ./ before it",
		],
		[
			["sh", "-c", "gcloud storage cp 'folders/5' gs://bucket/x"],
			"if folders/5 is a file of its own, that is written with ./ before it",
		],
		[
			["sh", "-c", 'gcloud storage cp "folders/5" gs://bucket/x'],
			"if folders/5 is a file of its own, that is written with ./ before it",
		],
		[
			["gcloud", "storage", "cp", "-r", "folders/5", "folders/6", "gs://b/x"],
			"if folders/5 and folders/6 are files of their own, each is written with ./ before it",
		],
		[
			[
				"gcloud",
				"storage",
				"cp",
				"folders/5",
				"folders/6",
				"--log=folders/7",
				"gs://b/x",
			],
			"if folders/5, folders/6 and folders/7 are files of their own, each is written with ./ before it",
		],
		[
			["gcloud", "storage", "cp", "folders/5", "folders/5", "gs://bucket/x"],
			"if folders/5 is a file of its own, that is written with ./ before it",
		],
		// The round on the mend of 6 December: said twice, and said or
		// not by which of the two stood first.
		[
			["gcloud", "storage", "cp", "folders/7", "--log=folders/7", "gs://b/x"],
			"if folders/7 is a file of its own, that is written with ./ before it",
		],
		[
			[
				"gcloud",
				"storage",
				"cp",
				"folders/5",
				"organizations/1/folders/5",
				"gs://b/x",
			],
			"if folders/5 and organizations/1/folders/5 are files of their own, each is written with ./ before it",
		],
	])("says the way out of %j for each name that is why", async (argv, way) => {
		expect(await refusal(argv)).toContain(`${CHANGES}; ${way}${NOT_FROM_AWAY}`);
	});

	it.each([
		[["gcloud", "storage", "cp", "folders/5", "folders/1,folders/2", "gs://b"]],
		[["sh", "-c", "gcloud storage cp fold''ers/5 gs://bucket/x"]],
		[["sh", "-c", "gcloud storage cp folders/5 fold''ers/5 gs://bucket/x"]],
	])(
		"says no way out where a name in %j can't be a file's as written",
		async (argv) => {
			expect(await refusal(argv)).toContain(`${CHANGES}${NOT_FROM_AWAY}`);
		},
	);

	it.each([
		[["gcloud", "storage", "cp", "./folders/5", "gs://bucket/x"]],
		[["gcloud", "builds", "submit", "--source=./folders/5"]],
	])("lets %j by, its folder said as the room's own", async (argv) => {
		expect(await refusal(argv)).toBe(
			"refused before it reached Joel: nothing answers asks on the machine it was sent to",
		);
	});
});
