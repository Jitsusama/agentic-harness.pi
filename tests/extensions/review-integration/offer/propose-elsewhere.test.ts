/**
 * Proposing to a repo you are not in.
 *
 * The repo a proposal goes to comes from the attached change, because nothing
 * resolves the repo you are standing in to the system hosting it: `fromLocal`
 * mints a `local:` key, which the plain git provider claims and which has no
 * authoring facet. The branch, meanwhile, comes from the checkout. So the two
 * can disagree, and the result is a proposal offering a branch to a repo that
 * does not have it.
 *
 * Found by driving: with a Meteorite change attached and a public checkout in
 * front of me, `propose` would have offered the local branch to the
 * attached change's repository,
 * and the gate named a head and a base and never a repo.
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { proposingElsewhere } from "../../../../extensions/review-integration/tools/offer-checkout.ts";
import {
	disposeRepo,
	freshRepo,
	git,
	withoutGitSettings,
} from "../../../support/git-fixture.ts";

const execFileAsync = promisify(execFile);

/** A pi whose `exec` answers one origin URL, or fails. */
function inCheckout(origin: string | undefined) {
	return withRemotes(origin === undefined ? {} : { origin }).pi;
}

/** The folder every case names as its checkout. */
const FOLDER = "/anywhere";

/**
 * A pi whose `exec` answers a checkout's remotes as git does, and
 * nothing else: one remote's address where it is asked by name, and
 * every name where the remotes are listed. What it was asked is kept,
 * so a case can hold the guard to the calls it makes.
 */
function withRemotes(remotes: Readonly<Record<string, string>>) {
	const asked: string[] = [];
	const no = { code: 2, stdout: "", stderr: "error: No such remote" };
	const exec = async (command: string, args: readonly string[]) => {
		asked.push([command, ...args].join(" "));
		const [flag, folder, ...rest] = args;
		if (command !== "git" || flag !== "-C" || folder !== FOLDER) return no;
		if (rest.join(" ") === "remote") {
			return {
				code: 0,
				stdout: Object.keys(remotes)
					.map((name) => `${name}\n`)
					.join(""),
				stderr: "",
			};
		}
		const [remote, getUrl, name, ...more] = rest;
		const url = name === undefined ? undefined : remotes[name];
		if (remote !== "remote" || getUrl !== "get-url" || more.length > 0)
			return no;
		return url === undefined ? no : { code: 0, stdout: `${url}\n`, stderr: "" };
	};
	return {
		pi: { exec } as unknown as Parameters<typeof proposingElsewhere>[0],
		asked,
	};
}

/** A pi whose `exec` runs the real git, under none of the person's settings. */
const REAL = {
	exec: async (command: string, args: readonly string[]) => {
		try {
			const { stdout, stderr } = await execFileAsync(command, [...args], {
				env: withoutGitSettings(process.env),
			});
			return { code: 0, stdout, stderr };
		} catch (error) {
			return { code: 1, stdout: "", stderr: String(error) };
		}
	},
} as unknown as Parameters<typeof proposingElsewhere>[0];

describe("refusing a proposal aimed at another repo", () => {
	it("refuses when the checkout and the change in play disagree", async () => {
		const refusal = await proposingElsewhere(
			inCheckout("https://github.com/Jitsusama/agentic-harness.pi.git"),
			FOLDER,
			{ repo: { key: "meteorite:quay/world" } },
		);

		expect(refusal).toContain("meteorite:quay/world");
		expect(refusal).toContain("Jitsusama/agentic-harness.pi");
	});

	it("says how to get out of it, both ways", async () => {
		// A refusal that names the collision without naming a door leaves a
		// caller stuck, since the attachment is the reason and is not
		// obviously connected to a proposal failing.
		const refusal = await proposingElsewhere(
			inCheckout("git@github.com:Jitsusama/agentic-harness.pi.git"),
			FOLDER,
			{ repo: { key: "meteorite:quay/world" } },
		);

		expect(refusal).toMatch(/detach/i);
		expect(refusal).toMatch(/repo/);
	});

	it("permits the ordinary case, where they are the same repo", async () => {
		const refusal = await proposingElsewhere(
			inCheckout("https://github.com/Jitsusama/agentic-harness.pi.git"),
			FOLDER,
			{ repo: { key: "github:Jitsusama/agentic-harness.pi" } },
		);

		expect(refusal).toBeUndefined();
	});

	it("treats ssh and https spellings of the same repo as the same", async () => {
		// Anything more exact would need a URL parser per backend, and this
		// only has to catch a disagreement rather than adjudicate a match.
		const refusal = await proposingElsewhere(
			inCheckout("git@github.com:Jitsusama/agentic-harness.pi.git"),
			FOLDER,
			{ repo: { key: "github:Jitsusama/agentic-harness.pi" } },
		);

		expect(refusal).toBeUndefined();
	});

	it("says nothing when there is no remote to compare against", async () => {
		// A clone with no origin is a legitimate place to propose from: the
		// work may be going up to a repo it has never spoken to.
		const refusal = await proposingElsewhere(inCheckout(undefined), FOLDER, {
			repo: { key: "github:Jitsusama/agentic-harness.pi" },
		});

		expect(refusal).toBeUndefined();
	});

	// 12 December 2026: a clone cut from a local clone, its host under
	// another remote's name, was refused with its repo named and nothing
	// attached, since origin alone was asked. An origin that is a folder
	// on this machine says nothing of the host, so the others are read.
	it("permits a checkout whose origin is a local clone and whose other remote is the repo", async () => {
		const { pi, asked } = withRemotes({
			origin: "/srv/clones/agentic-harness.pi",
			github: "git@github.com:Jitsusama/agentic-harness.pi.git",
		});

		const refusal = await proposingElsewhere(pi, FOLDER, {
			repo: { key: "github:Jitsusama/agentic-harness.pi" },
		});

		expect(refusal).toBeUndefined();
		expect(asked).toEqual([
			`git -C ${FOLDER} remote get-url origin`,
			`git -C ${FOLDER} remote`,
			`git -C ${FOLDER} remote get-url github`,
		]);
	});

	it("asks origin alone where origin is on a host", async () => {
		const { pi, asked } = withRemotes({
			origin: "https://github.com/Jitsusama/agentic-harness.pi.git",
			fork: "git@github.com:someone/agentic-harness.pi.git",
		});

		await proposingElsewhere(pi, FOLDER, {
			repo: { key: "github:Jitsusama/agentic-harness.pi" },
		});

		expect(asked).toEqual([`git -C ${FOLDER} remote get-url origin`]);
	});

	// Our council, 12 December 2026: a fork's checkout with a second
	// remote to the repo in play would offer a branch the repo lacks.
	it("refuses a fork's checkout though a second remote is the repo", async () => {
		const { pi } = withRemotes({
			origin: "git@github.com:someone/agentic-harness.pi.git",
			upstream: "https://github.com/Jitsusama/agentic-harness.pi.git",
		});

		const refusal = await proposingElsewhere(pi, FOLDER, {
			repo: { key: "github:Jitsusama/agentic-harness.pi" },
		});

		expect(refusal).toContain("someone/agentic-harness.pi");
		expect(refusal).toContain("github:Jitsusama/agentic-harness.pi");
	});

	it("says nothing where there is no origin, whatever else it names", async () => {
		const { pi } = withRemotes({
			fork: "git@github.com:someone/agentic-harness.pi.git",
		});

		const refusal = await proposingElsewhere(pi, FOLDER, {
			repo: { key: "meteorite:quay/world" },
		});

		expect(refusal).toBeUndefined();
	});

	it("refuses a local clone none of whose other remotes is the repo, naming the first on a host", async () => {
		const { pi } = withRemotes({
			origin: "/srv/clones/agentic-harness.pi",
			beside: "/srv/other/agentic-harness.pi",
			fork: "git@github.com:someone/agentic-harness.pi.git",
		});

		const refusal = await proposingElsewhere(pi, FOLDER, {
			repo: { key: "meteorite:quay/world" },
		});

		expect(refusal).toContain("meteorite:quay/world");
		expect(refusal).toContain("someone/agentic-harness.pi");
		expect(refusal).not.toContain("/srv/");
	});

	it("refuses a local clone with no other remote, naming its folder whole", async () => {
		const { pi } = withRemotes({ origin: "/srv/my clones/harness" });

		const refusal = await proposingElsewhere(pi, FOLDER, {
			repo: { key: "github:Jitsusama/agentic-harness.pi" },
		});

		expect(refusal).toContain("This checkout is /srv/my clones/harness,");
	});

	it("reads a remote whose address holds a blank whole", async () => {
		const { pi } = withRemotes({
			origin: "/srv/my clones/harness",
			github: "https://example.com/an owner/agentic-harness.pi.git",
		});

		const refusal = await proposingElsewhere(pi, FOLDER, {
			repo: { key: "github:an owner/agentic-harness.pi" },
		});

		expect(refusal).toBeUndefined();
	});

	describe("over a real checkout", () => {
		let repo: string | undefined;
		afterEach(() => {
			disposeRepo(repo);
			repo = undefined;
		});

		// Git's own reading of a remote spells a shortened address out,
		// where its settings file holds it as written.
		it("reads a shortened address as git spells it out", async () => {
			repo = await freshRepo("propose-elsewhere");
			await git(
				repo,
				"config",
				"url.https://example.com/quay/.insteadOf",
				"w:",
			);
			await git(repo, "remote", "add", "origin", "w:world");

			const refusal = await proposingElsewhere(REAL, repo, {
				repo: { key: "github:quay/world" },
			});

			expect(refusal).toBeUndefined();
		});

		it("reads a local clone's other remotes as git lists them", async () => {
			repo = await freshRepo("propose-elsewhere");
			await git(repo, "remote", "add", "origin", "/srv/clones/world");
			await git(
				repo,
				"remote",
				"add",
				"host.one",
				"https://example.com/quay/world",
			);

			const permitted = await proposingElsewhere(REAL, repo, {
				repo: { key: "github:quay/world" },
			});
			const refused = await proposingElsewhere(REAL, repo, {
				repo: { key: "github:quay/other" },
			});

			expect(permitted).toBeUndefined();
			expect(refused).toContain("https://example.com/quay/world");
		});
	});

	it("says nothing about an unhosted target", async () => {
		// A `local:` key is a range or a stack in a checkout, which is not
		// something anybody proposes to.
		const refusal = await proposingElsewhere(
			inCheckout("https://github.com/other/repo.git"),
			FOLDER,
			{ repo: { key: "local:/tmp/repo", localPath: "/tmp/repo" } },
		);

		expect(refusal).toBeUndefined();
	});
});
