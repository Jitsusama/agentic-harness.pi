/**
 * pi-fence's run on a Mac with a home given otherwise than its volume
 * spells it (lib/internal/fence/fence-run.ts): strict's folder grant is
 * still withheld in another quest's scratch or share, and still laid in
 * its own scratch. A Mac volume that folds case is stood in for by
 * `onDisk` spelling one folder of the path otherwise. No link joins the
 * two names, since `realpath` would follow it back, where on a Mac it
 * keeps the case it was given.
 *
 * Each case reads whether strict lays its write grant on the folder,
 * which is all the fix decides; what else keeps strict from writing
 * there is the profile's other rules. The home's own spelling has no
 * case here: every folder in it the fence keeps from writes (`~/src`,
 * `~/world`, `~/.config`, `~/.ssh`, `~/.local/bin`) is refused before
 * the grant is judged, so that spelling is held only in case one isn't.
 */

import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { fenceRunText } from "../../../../lib/internal/fence/fence-run.ts";
import {
	questSharesRoot,
	questWorkspacesRoot,
} from "../../../../lib/internal/quest/workspace/workspace-root.ts";
import { deciding } from "./support/mac-profile.ts";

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

/** `path` as the volume spells it. */
const asVolume = (path: string): string =>
	`${spelled.onDisk}${path.slice(spelled.given.length)}`;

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

	/**
	 * How strict's profile decides a write of `inside` the folder, run
	 * from the folder `at` names, under the home's own quest roots, by
	 * quest QEST-1, under each spelling of the name.
	 */
	function grantsIn(at: () => string, inside: string): (string | undefined)[] {
		vi.stubEnv("XDG_CACHE_HOME", join(home, ".cache"));
		try {
			const folder = at();
			const own = join(questWorkspacesRoot(), "QEST-1", "tmp");
			mkdirSync(own, { recursive: true });
			mkdirSync(join(folder, "bare.git", "hooks"), { recursive: true });
			const made = fenceRunText(
				{ kind: "strict", folder, words: ["true"] },
				{
					env: { TMPDIR: own },
					home,
					platform: "darwin",
					sandboxExec: "/usr/bin/sandbox-exec",
				},
			);
			if (!("text" in made)) throw new Error(JSON.stringify(made));
			// The model compares names exactly, so each spelling is read on
			// its own rule, not on what the volume would make of the name.
			return [folder, asVolume(folder)].map((spelling) =>
				deciding(made.text, join(spelling, inside), "file-write*"),
			);
		} finally {
			vi.unstubAllEnvs();
		}
	}

	// The judge compares names, so a scratch root spelled as the home
	// was given never holds a folder spelled as the volume spells it,
	// and the grant came back (#2563's light round, A).
	it("lays no write grant in another quest's scratch when strict", () => {
		const folder = () => join(questWorkspacesRoot(), "OTHER", "tmp", "probe");
		for (const refused of ["bare.git/config", "bare.git/hooks/pre-commit"]) {
			for (const decided of grantsIn(folder, refused)) {
				expect(decided ?? "", refused).not.toMatch(/^\(allow /);
			}
		}
	});

	it("lays no write grant in another quest's share when strict", () => {
		const folder = () => join(questSharesRoot(), "OTHER", "probe");
		for (const decided of grantsIn(folder, "bare.git/config")) {
			expect(decided ?? "").not.toMatch(/^\(allow /);
		}
	});

	it("still lays its write grant in its own quest's scratch when strict", () => {
		const folder = () => join(questWorkspacesRoot(), "QEST-1", "tmp", "probe");
		const [, onVolume] = grantsIn(folder, "notes.md");
		expect(onVolume ?? "").toMatch(/^\(allow /);
	});
});
