/**
 * pi's file tools in a fenced session on a Mac are kept from the
 * folders the node keeps its holds in, as its commands' seatbelt keeps
 * them: a file written there names a command the node runs outside
 * the fence.
 */

import {
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fileToolRefusal } from "../../../../lib/internal/sandbox/sandbox-files.ts";

describe("pi's file tools on a Mac, of the node's folders", () => {
	let base: string;
	let home: string;
	let work: string;
	let node: string;

	beforeAll(() => {
		base = realpathSync(mkdtempSync(join(tmpdir(), "nf-")));
		home = join(base, "home");
		work = join(home, "work");
		node = join(base, "T", "mycelium");
		mkdirSync(work, { recursive: true });
		mkdirSync(join(node, "work.held"), { recursive: true });
		symlinkSync(join(node, "work.held"), join(work, "holds"));
	});

	afterAll(() => rmSync(base, { recursive: true, force: true }));

	const said = (
		toolName: "read" | "write",
		path: string,
		kind = "fence",
		mac = true,
	) =>
		fileToolRefusal(
			{ toolName, input: { path, content: "x" } },
			{
				cwd: work,
				env: { PI_SANDBOX: kind },
				home,
				mac,
				nodeFolders: [node],
			},
		);

	const GIVES = "a file there names a command the node runs outside the fence";

	it.each(["fence", "strict"])(
		"neither write nor read a hold's file under %s",
		(kind) => {
			const next = join(node, "work.held", "a.next");

			expect(said("write", next, kind)).toContain(GIVES);
			expect(said("read", next, kind)).toContain(GIVES);
			expect(said("write", next, kind)).toContain("write didn't run");
		},
	);

	it("nor through a link that leads there, nor in other case", () => {
		expect(said("write", "holds/a.next")).toContain(GIVES);
		expect(said("write", join(base, "t", "MYCELIUM", "x"))).toContain(GIVES);
	});

	it("are not kept from it for a file beside the folder, nor off a Mac", () => {
		const next = join(node, "work.held", "a.next");

		expect(said("write", join(base, "T", "other")) ?? "").not.toContain(GIVES);
		expect(said("write", next, "fence", false) ?? "").not.toContain(GIVES);
	});
});
