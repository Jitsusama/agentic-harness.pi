/**
 * lent-check-gate.sh as merge-gate.sh hands it a commit, and lent-check.sh
 * as a session runs it: bash running each script as it stands, in a clone
 * of a bare origin. Each case commits a change on a branch and has a
 * stand-in nix-offload say what its keeper kept as passed at that commit,
 * the way `nix-offload passed ran` does, or say it runs no keeper. The
 * bash the words name comes from a profile of the test's own.
 */

import { execFile } from "node:child_process";
import {
	chmodSync,
	mkdirSync,
	realpathSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { isRecord } from "../../lib/internal/record.ts";
import {
	bareOrigin,
	cloneAt,
	folder,
	removeAll,
} from "../lib/internal/carry/support/machines.ts";
import { git } from "../support/git-fixture.ts";
// Imported only to be named, so `--changed` runs this file when a script
// it runs changes alone; it runs them from their paths below.
import "../../scripts/lent-check.sh";
import "../../scripts/lent-check-gate.sh";
import "../../scripts/lent-check-run.sh";
import "../../scripts/lent-check-words.sh";

const run = promisify(execFile);
const ROOT = join(import.meta.dirname, "..", "..");
const SCRIPTS = join(ROOT, "scripts");
const GATE = join(SCRIPTS, "lent-check-gate.sh");
const RUNNER = join(SCRIPTS, "lent-check.sh");
/** What nix-offload exits with where the machine runs no keeper. */
const NO_KEEPER = 69;
/** What lent-check.sh exits with when nothing ran. */
const NOTHING_RAN = 75;

const made: string[] = [];
afterEach(() => {
	removeAll(made);
});

/** A stand-in nix-offload saying what `keeper` holds for each commit. */
const OFFLOAD = `#!/usr/bin/env bash
[[ "$1 $2" == "passed ran" ]] || exit 64
[[ -e "$FAKE_KEEPER/none" ]] && exit ${NO_KEEPER}
cat "$FAKE_KEEPER/$3" 2> /dev/null
exit 0
`;

/**
 * A harness clone, a state folder, a profile holding a bash in a store
 * folder, and a stand-in nix-offload whose keeper's record is a folder.
 */
async function harness() {
	const origin = await bareOrigin(made);
	const checkout = await cloneAt(origin, join(folder(made, "clone"), "h"));
	const state = folder(made, "state");
	const store = folder(made, "store");
	const profile = folder(made, "profile");
	const shell = join(store, "0000-bash", "bin");
	mkdirSync(shell, { recursive: true });
	writeFileSync(join(shell, "bash"), "");
	chmodSync(join(shell, "bash"), 0o755);
	symlinkSync(join(shell, "bash"), join(profile, "bash"));
	const bash = realpathSync(join(store, "0000-bash"));
	const bin = folder(made, "bin");
	writeFileSync(join(bin, "nix-offload"), OFFLOAD);
	chmodSync(join(bin, "nix-offload"), 0o755);
	// No cloud room, where the gate would run the check itself
	// (gate-here.test.ts), whatever machine runs this.
	writeFileSync(join(bin, "hostname"), "#!/bin/sh\necho optimus\n");
	chmodSync(join(bin, "hostname"), 0o755);
	const keeper = folder(made, "keeper");
	const home = folder(made, "home");
	return { checkout, state, profile, bash, bin, keeper, home };
}

type Harness = Awaited<ReturnType<typeof harness>>;

/** Commits `files` on a branch of its own, answering the commit. */
async function change(on: Harness, ...files: string[]): Promise<string> {
	await git(on.checkout, "checkout", "-q", "-B", "work", "origin/main");
	for (const file of files) {
		const path = join(on.checkout, file);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, `${file}\n`);
	}
	await git(on.checkout, "add", ...files);
	await git(on.checkout, "commit", "-q", "-m", `change ${files.join(" ")}`);
	return git(on.checkout, "rev-parse", "HEAD");
}

/** The words the check runs against `base`, after `--`. */
function checked(on: Harness, base: string): string[] {
	return [`${on.bash}/bin/bash`, "scripts/lent-check-run.sh", base];
}

/** Keeps a passing run of `words` at `sha`, as nix-offload's keeper does. */
function kept(on: Harness, sha: string, words: string[]): void {
	const line = JSON.stringify({
		copies: [on.bash],
		dir: null,
		ended: 1_700_000_000,
		ran: words,
	});
	writeFileSync(join(on.keeper, sha), `${line}\n`, { flag: "a" });
}

/** What `script` answers in `on`'s checkout: its exit code and what it said. */
async function answer(
	on: Harness,
	script: string,
	words: string[],
): Promise<{ code: number; out: string; said: string }> {
	const env: NodeJS.ProcessEnv = {
		PATH: `${on.bin}:${process.env.PATH ?? ""}`,
		HOME: on.home,
		XDG_STATE_HOME: on.state,
		HOST_TEST_PROFILES: on.profile,
		FAKE_KEEPER: on.keeper,
	};
	try {
		const { stdout, stderr } = await run("bash", [script, ...words], {
			cwd: on.checkout,
			env,
		});
		return { code: 0, out: stdout, said: stdout + stderr };
	} catch (error) {
		if (!isRecord(error)) throw error;
		const { code, stdout, stderr } = error;
		const out = typeof stdout === "string" ? stdout : "";
		return {
			code: typeof code === "number" ? code : -1,
			out,
			said: `${out}${typeof stderr === "string" ? stderr : ""}`,
		};
	}
}

/** What the gate answers for `sha`. */
function gate(on: Harness, sha: string) {
	return answer(on, GATE, [sha]);
}

/** The commit main is at in `on`'s origin. */
function main(on: Harness): Promise<string> {
	return git(on.checkout, "rev-parse", "origin/main");
}

describe("lent-check-gate.sh", () => {
	it("asks a change of markdown alone for its check, since the package rules read it", async () => {
		const on = await harness();
		const sha = await change(on, "docs/notes.md", "skills/x/SKILL.md");

		const answered = await gate(on, sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said).toContain(`nothing checked it at ${sha}`);
		expect(answered.said).not.toContain("host-gate:");
	});

	it("takes the check against the change's merge base, not main's tip since", async () => {
		const on = await harness();
		const base = await main(on);
		const sha = await change(on, "lib/tidy.ts");
		await git(on.checkout, "checkout", "-q", "-B", "ahead", base);
		await git(on.checkout, "commit", "-q", "--allow-empty", "-m", "main moves");
		await git(on.checkout, "push", "-q", "origin", "HEAD:main");
		const tip = await git(on.checkout, "rev-parse", "HEAD");
		kept(on, sha, checked(on, tip));

		const againstTip = await gate(on, sha);
		kept(on, sha, checked(on, base));
		const againstBase = await gate(on, sha);

		expect(againstTip.code, againstTip.said).toBe(1);
		expect(againstTip.said).toContain(`isn't the check against ${base}`);
		expect(againstBase.code, againstBase.said).toBe(0);
		expect(againstBase.said).toContain(
			`the check passed at ${sha} against ${base}`,
		);
	});

	it("refuses a change of code with no check, naming what clears it", async () => {
		const on = await harness();
		const sha = await change(on, "lib/tidy.ts", "docs/notes.md");

		const answered = await gate(on, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain(`nothing checked it at ${sha}`);
		expect(answered.said).toContain("changes 2 path(s), such as docs/notes.md");
		expect(answered.said).toContain(`bash ${RUNNER}`);
		expect(answered.said).not.toContain("host-gate:");
	});

	it("lets a change through to host-gate once its check passed at the commit", async () => {
		const on = await harness();
		const sha = await change(on, "lib/tidy.ts");
		kept(on, sha, checked(on, await main(on)));

		const answered = await gate(on, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said).toContain(`the check passed at ${sha}`);
		expect(answered.said).toContain(`host-gate: ${sha} touches nothing`);
	});

	it("refuses a check kept at another commit", async () => {
		const on = await harness();
		const earlier = await change(on, "lib/tidy.ts");
		const base = await main(on);
		kept(on, earlier, checked(on, base));
		await git(on.checkout, "commit", "-q", "--allow-empty", "-m", "later");
		const sha = await git(on.checkout, "rev-parse", "HEAD");

		const answered = await gate(on, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain(`nothing checked it at ${sha}`);
	});

	it("refuses a check against another base, which chose other tests", async () => {
		const on = await harness();
		const base = await main(on);
		const sha = await change(on, "lib/tidy.ts");
		kept(on, sha, checked(on, sha));
		kept(on, sha, ["/bin/true"]);
		kept(on, sha, [...checked(on, base), "tests/one.test.ts"]);

		const answered = await gate(on, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain(
			`isn't the check against ${base} with this machine's bash`,
		);
	});

	it("refuses a check run with a bash this machine's profiles don't hold", async () => {
		const on = await harness();
		const sha = await change(on, "lib/tidy.ts");
		kept(on, sha, [
			"/nix/store/0001-bash/bin/bash",
			"scripts/lent-check-run.sh",
			await main(on),
		]);

		const answered = await gate(on, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("isn't the check against");
	});

	it("refuses where the machine runs no keeper, saying where to merge it", async () => {
		const on = await harness();
		const sha = await change(on, "lib/tidy.ts");
		writeFileSync(join(on.keeper, "none"), "");

		const answered = await gate(on, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("runs no nix-offload keeper");
		expect(answered.said).toContain("Merge it from a machine that runs one");
		expect(answered.said, "names who mends an outage").toContain(
			"holds every harness merge until 80ECO2 mends it",
		);
	});
});

describe("lent-check.sh", () => {
	it("prints the call the gate takes inside the fence, against the change's base", async () => {
		const on = await harness();
		const base = await main(on);
		const sha = await change(on, "lib/tidy.ts");
		await git(on.checkout, "push", "-q", "origin", "HEAD:main");
		await git(on.checkout, "reset", "-q", "--hard", base);
		await git(on.checkout, "commit", "-q", "--allow-empty", "-m", "beside");
		const beside = await git(on.checkout, "rev-parse", "HEAD");

		const answered = await answer(on, RUNNER, []);

		expect(answered.code, answered.said).toBe(NOTHING_RAN);
		expect(answered.out.trim()).toBe(
			`cd ${realpathSync(on.checkout)} && nix-offload there --never-ask --run --copy ${on.bash} --longest 3600 -- ${checked(on, base).join(" ")}`,
		);
		expect(answered.out).not.toContain(sha);
		expect(answered.out).not.toContain(beside);
	});

	it("refuses a checkout with changes not committed", async () => {
		const on = await harness();
		await change(on, "lib/tidy.ts");
		writeFileSync(join(on.checkout, "lib/tidy.ts"), "changed\n");

		const answered = await answer(on, RUNNER, []);

		expect(answered.code).toBe(2);
		expect(answered.said).toContain("commit them first");
	});
});
