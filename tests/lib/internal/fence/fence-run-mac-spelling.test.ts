/**
 * pi-fence's run on a Mac with a home given otherwise than its volume
 * spells it (lib/internal/fence/fence-run.ts): strict's folder grant is
 * still withheld in another quest's scratch. A Mac volume that folds
 * case is stood in for by `onDisk` spelling one folder of the path
 * otherwise. No link joins the two names, since `realpath` would follow
 * it back, where on a Mac it keeps the case it was given.
 */

import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { fenceRunText } from "../../../../lib/internal/fence/fence-run.ts";
import { questWorkspacesRoot } from "../../../../lib/internal/quest/workspace/workspace-root.ts";
import { deciding } from "./mac-profile.ts";

/** The folder the volume spells `Vol` where the home names `vol`. */
const spelled = vi.hoisted(() => ({ given: "", onDisk: "" }));

vi.mock(
	"../../../../lib/internal/sandbox/unfenced-folder.ts",
	async (actual) => {
		const module =
			await actual<
				typeof import("../../../../lib/internal/sandbox/unfenced-folder.ts")
			>();
		return {
			...module,
			onDisk: (path: string) =>
				spelled.given !== "" && path.startsWith(`${spelled.given}/`)
					? `${spelled.onDisk}${path.slice(spelled.given.length)}`
					: module.onDisk(path),
		};
	},
);

describe("the fence on a Mac, with a home spelled otherwise", () => {
	let base: string;
	let home: string;
	beforeAll(() => {
		base = realpathSync(mkdtempSync(join(tmpdir(), "fs-")));
		spelled.given = join(base, "vol");
		spelled.onDisk = join(base, "Vol");
		mkdirSync(spelled.given);
		home = join(spelled.given, "home");
		mkdirSync(home);
	});
	afterAll(() => {
		spelled.given = "";
		rmSync(base, { recursive: true, force: true });
	});

	// The judge compares names, so a scratch root spelled as the home
	// was given never holds a folder spelled as the volume spells it,
	// and the grant came back (#2563's light round, A).
	it("writes nothing in another quest's scratch when strict", () => {
		vi.stubEnv("XDG_CACHE_HOME", join(home, ".cache"));
		try {
			const root = questWorkspacesRoot();
			mkdirSync(join(root, "QEST-1", "tmp"), { recursive: true });
			const folder = join(root, "OTHER", "tmp", "probe");
			mkdirSync(join(folder, "bare.git", "hooks"), { recursive: true });
			const made = fenceRunText(
				{ kind: "strict", folder, words: ["true"] },
				{
					env: { TMPDIR: join(root, "QEST-1", "tmp") },
					home,
					platform: "darwin",
					sandboxExec: "/usr/bin/sandbox-exec",
				},
			);
			if (!("text" in made)) throw new Error(JSON.stringify(made));
			// The grant is laid on the folder as the volume spells it, and
			// none may be; the model compares names exactly, so it reads the
			// grant's own rule, not what the volume would make of the name.
			const onDisk = `${spelled.onDisk}${folder.slice(spelled.given.length)}`;
			for (const refused of ["bare.git/config", "bare.git/hooks/pre-commit"]) {
				expect(
					deciding(made.text, join(onDisk, refused), "file-write*") ?? "",
					refused,
				).not.toMatch(/^\(allow /);
			}
		} finally {
			vi.unstubAllEnvs();
		}
	});
});
