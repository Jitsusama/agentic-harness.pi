import { describe, expect, it } from "vitest";
import {
	remoteIsFolder,
	repoElsewhere,
} from "../../../lib/core/review/elsewhere.ts";

describe("telling a checkout apart from the repo in play", () => {
	it("says nothing when the remote names the same repo", () => {
		expect(
			repoElsewhere("git@github.com:quay/world.git", "github:quay/world"),
		).toBeUndefined();
	});

	it("reports both names when they differ", () => {
		const out = repoElsewhere(
			"git@github.com:Jitsusama/agentic-harness.pi.git",
			"github:quay/world",
		);

		expect(out).toEqual({
			checkout: "git@github.com:Jitsusama/agentic-harness.pi",
			repo: "github:quay/world",
		});
	});

	it("treats a trailing .git and slash as spellings, not differences", () => {
		expect(
			repoElsewhere("https://github.com/quay/world/", "github:quay/world"),
		).toBeUndefined();
	});

	it("ignores case, since a remote and a key need not agree on it", () => {
		expect(
			repoElsewhere("git@github.com:Quay/World.git", "github:quay/world"),
		).toBeUndefined();
	});

	it("says nothing about a local repo, which names no remote to compare", () => {
		// A local range is reviewed where it sits, so there is no second
		// place it could have meant.
		expect(
			repoElsewhere("git@github.com:quay/world.git", "local:/tmp/x"),
		).toBeUndefined();
	});

	it("says nothing when there is no remote to compare against", () => {
		expect(repoElsewhere(undefined, "github:quay/world")).toBeUndefined();
		expect(repoElsewhere("", "github:quay/world")).toBeUndefined();
	});

	it("says nothing when the key carries no slug", () => {
		expect(repoElsewhere("git@github.com:quay/world.git", "github:")).toBe(
			undefined,
		);
	});

	it("names the remote without the credential it authenticates with", () => {
		// The pair exists to be said out loud, and this one was said with a
		// live token in it: a refusal about the wrong repo printed the
		// checkout's remote verbatim, token and all, into the transcript.
		const apart = repoElsewhere(
			"https://x-access-token:gho_secret@github.com/owner/repo.git",
			"meteorite:quay/world",
		);

		expect(apart).toEqual({
			checkout: "https://github.com/owner/repo",
			repo: "meteorite:quay/world",
		});
	});

	it("still recognizes its own repo behind a credential", () => {
		// The credential goes before the comparison, so a remote that
		// authenticates inline is not mistaken for a different repo.
		expect(
			repoElsewhere(
				"https://x-access-token:gho_secret@github.com/quay/world.git",
				"github:quay/world",
			),
		).toBeUndefined();
	});

	it("keeps a slug containing a colon whole", () => {
		// A key is provider:slug, and a slug may itself contain a colon, so
		// splitting on the first one and rejoining the rest is the rule.
		expect(
			repoElsewhere("https://host/a:b/c", "meteorite:a:b/c"),
		).toBeUndefined();
	});
});

describe("a remote that is a folder on this machine", () => {
	it.each([
		"/srv/clones/world",
		"/srv/my clones/world",
		"./world",
		"../world",
		"~/src/world",
		"file:///srv/clones/world",
		"clones/world",
		// A colon further in makes none of these a host's address.
		"/srv/a:b/world",
		"./a:b/world",
		"../a:b/world",
		"~/a:b/world",
	])("is %s", (address) => {
		expect(remoteIsFolder(address), address).toBe(true);
	});

	it.each([
		"git@github.com:quay/world.git",
		"https://github.com/quay/world.git",
		"ssh://git@example.com/quay/world",
		"example.com:quay/world",
		"w:world",
	])("is not %s", (address) => {
		expect(remoteIsFolder(address), address).toBe(false);
	});
});
