/**
 * pi-fence's run on a Mac (lib/internal/fence/fence-run.ts) hides the
 * folders the node keeps its holds in: a file written there names a
 * command the node runs outside the fence.
 */

import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
	type FenceRunAsk,
	fenceRunText,
} from "../../../../lib/internal/fence/fence-run.ts";
import { deciding } from "./support/mac-profile.ts";

describe("the fence on a Mac, of the node's folders", () => {
	let base: string;
	let home: string;
	let folder: string;
	/** The account's temporary folder, where the holds are kept. */
	let temp: string;
	/** The node's folder in it, which is there. */
	let held: string;
	/** The node's folder in the cache folder, which isn't there yet. */
	let moved: string;

	beforeAll(() => {
		base = realpathSync(mkdtempSync(join(tmpdir(), "fn-")));
		home = join(base, "home");
		folder = join(home, "work");
		temp = join(base, "T");
		held = join(temp, "mycelium");
		moved = join(base, "C", "mycelium");
		mkdirSync(folder, { recursive: true });
		mkdirSync(join(home, ".cache"), { recursive: true });
		mkdirSync(join(held, "work.held"), { recursive: true });
	});

	afterAll(() => rmSync(base, { recursive: true, force: true }));

	const onMac = (kind: FenceRunAsk["kind"], at: string = folder) => {
		const made = fenceRunText(
			{ kind, folder: at, words: ["true"] },
			{
				env: {},
				home,
				platform: "darwin",
				sandboxExec: "/usr/bin/sandbox-exec",
				nodeFolders: [held, moved],
			},
		);
		if (!("text" in made)) throw new Error(JSON.stringify(made));
		return made.text;
	};

	it.each(["fence", "strict"] as const)(
		"keeps a %s command from writing or reading a hold's files",
		(kind) => {
			const text = onMac(kind);

			for (const path of [
				join(held, "work.held", "a.next"),
				join(held, "work.held", "a.wake"),
				held,
				join(moved, "work.held", "a.next"),
				moved,
			]) {
				expect(deciding(text, path, "file-write*"), path).toMatch(/^\(deny /);
				expect(deciding(text, path, "file-read*"), path).toMatch(/^\(deny /);
			}
		},
	);

	it("leaves the rest of the temporary folder as it was", () => {
		const beside = join(temp, "other", "file");

		expect(deciding(onMac("fence"), beside, "file-write*")).toBe(
			deciding(onMac("fence"), join(base, "elsewhere"), "file-write*"),
		);
	});

	it("lets no folder above them be moved aside and a link left", () => {
		const text = onMac("fence");

		for (const above of [temp, join(base, "C"), base]) {
			expect(deciding(text, above, "file-write-unlink"), above).toBe(
				`(deny file-write-unlink (literal "${above}"))`,
			);
		}
	});
});
