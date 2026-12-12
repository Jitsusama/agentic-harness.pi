import { describe, expect, it } from "vitest";
import type { RepoLocator } from "../../../lib/core/review/index.ts";
import { treeSource } from "../../../lib/core/work/tree.ts";

describe("treeSource", () => {
	it("uses a checkout the substrate already found", () => {
		const repo: RepoLocator = {
			key: "github:Harbour/world",
			localPath: "/Users/someone/src/github.com/Harbour/world",
			remoteUrl: "https://github.com/Harbour/world.git",
		};

		expect(treeSource(repo)).toEqual({
			kind: "checkout",
			path: "/Users/someone/src/github.com/Harbour/world",
		});
	});

	it("asks for a clone when only the remote is known", () => {
		const repo: RepoLocator = {
			key: "github:Harbour/world",
			remoteUrl: "https://github.com/Harbour/world.git",
		};

		expect(treeSource(repo)).toEqual({
			kind: "clone",
			remoteUrl: "https://github.com/Harbour/world.git",
		});
	});

	it("refuses rather than guessing when it knows neither", () => {
		expect(treeSource({ key: "meteorite:quay/world" })).toEqual({
			kind: "unknown",
			repoKey: "meteorite:quay/world",
		});
	});

	it("never invents a filesystem path for a repo it cannot place", () => {
		// The failure this exists to prevent: the old provider
		// resolved a source repo as ~/src/github.com/{owner}/{repo},
		// which is correct on GitHub and silently wrong everywhere
		// else. A repo we cannot place is unknown, not guessed, so
		// the answer carries no path at all rather than a plausible
		// one. Echoing the repo's own key back is fine; deriving a
		// directory from it is not.
		const source = treeSource({ key: "meteorite:quay/world" });

		expect(source).not.toHaveProperty("path");
		expect(JSON.stringify(source)).not.toContain("/src/");
		expect(JSON.stringify(source)).not.toContain("github.com");
	});

	it("prefers the checkout even when a remote is also known, since a local repo is the cheaper source", () => {
		const repo: RepoLocator = {
			key: "meteorite:quay/world",
			localPath: "/Users/someone/quay/trees/root/src",
			remoteUrl: "https://longshore.example/quay/world.git",
		};

		expect(treeSource(repo)).toEqual({
			kind: "checkout",
			path: "/Users/someone/quay/trees/root/src",
		});
	});

	it("treats an empty local path as no local path", () => {
		const repo: RepoLocator = {
			key: "github:Harbour/world",
			localPath: "",
			remoteUrl: "https://github.com/Harbour/world.git",
		};

		expect(treeSource(repo)).toEqual({
			kind: "clone",
			remoteUrl: "https://github.com/Harbour/world.git",
		});
	});

	it("treats an empty remote as no remote", () => {
		expect(treeSource({ key: "git:local", remoteUrl: "" })).toEqual({
			kind: "unknown",
			repoKey: "git:local",
		});
	});
});
