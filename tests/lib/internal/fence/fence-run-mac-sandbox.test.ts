/**
 * pi-fence's run on a Mac (lib/internal/fence/fence-run.ts) run by
 * sandbox-exec itself, not read: what strict may and may not read in the
 * home, past the profile's model in fence-run-mac.test.ts. Skipped where
 * no profile can be laid.
 */

import { spawnSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
	type FenceRunAsk,
	fenceRunText,
} from "../../../../lib/internal/fence/fence-run.ts";
import { macSandbox } from "../../../../lib/internal/sandbox/mac-sandbox.ts";

/**
 * Whether this machine has sandbox-exec and can lay a profile, so one
 * can be run, not only read: inside a sandbox, as a fenced Mac
 * session's commands run, macOS lays no second one. A trial that
 * couldn't tell runs them, so a busy Mac fails loudly, not silently.
 */
const sandboxes =
	process.platform === "darwin" &&
	existsSync("/usr/bin/sandbox-exec") &&
	macSandbox() !== "inside";

describe.skipIf(!sandboxes)(
	"strict's reads in the home, under sandbox-exec",
	() => {
		let home: string;
		beforeAll(() => {
			home = realpathSync(mkdtempSync(join(tmpdir(), "fx-")));
			mkdirSync(join(home, "work"), { recursive: true });
			mkdirSync(join(home, "other"), { recursive: true });
			writeFileSync(join(home, "work", "mine"), "mine\n");
			writeFileSync(join(home, "other", "notes"), "theirs\n");
		});
		afterAll(() => rmSync(home, { recursive: true, force: true }));

		const running = (words: string[], kind: FenceRunAsk["kind"] = "strict") => {
			const made = fenceRunText(
				{ kind, folder: join(home, "work"), words },
				{ env: { PATH: "/usr/bin:/bin" }, home, platform: "darwin" },
			);
			if (!("text" in made)) throw new Error(JSON.stringify(made));
			return spawnSync("/bin/sh", ["-c", made.text], { encoding: "utf8" });
		};

		it("reads its folder, but no other file in the home, though it may stat one", () => {
			expect(running(["/bin/cat", join(home, "work", "mine")]).stdout).toBe(
				"mine\n",
			);
			const other = join(home, "other", "notes");
			const refused = running(["/bin/cat", other]);
			expect(refused.status).not.toBe(0);
			expect(refused.stderr).toContain("Operation not permitted");
			expect(running(["/usr/bin/stat", "-f", "%z", other]).stdout).toBe("7\n");
			// Nor copied in through a clone or a hard link.
			expect(
				running(["/bin/cp", "-c", other, join(home, "work", "c")]).status,
			).not.toBe(0);
			expect(
				running(["/bin/ln", other, join(home, "work", "h")]).status,
			).not.toBe(0);
		});

		it("keeps the shell's history from a fenced command, and writes /tmp when strict", () => {
			const history = join(home, ".zsh_history");
			writeFileSync(history, "export TOKEN=not-a-token\n");
			// The same fence reads a file it doesn't hide, so a refusal below
			// is the hide, not a fence that never started.
			expect(
				running(["/bin/cat", join(home, "work", "mine")], "fence").stdout,
				"the fence ran",
			).toBe("mine\n");
			const read = running(["/bin/cat", history], "fence");
			expect(read.status, "the history read refused").not.toBe(0);
			expect(read.stderr, "refused by the profile").toContain(
				"Operation not permitted",
			);
			expect(read.stdout, "the history unread").not.toContain("TOKEN");
			const made = join(realpathSync("/tmp"), `fx-${process.pid}`);
			try {
				expect(
					running(["/usr/bin/touch", made]).status,
					"strict writes /tmp",
				).toBe(0);
			} finally {
				rmSync(made, { force: true });
			}
		});
	},
);
