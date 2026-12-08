import { describe, expect, it } from "vitest";
import { insertGhBodyFooter } from "../../../lib/core/attribution/gh-footer.ts";

const FOOTER = "\n\n---\nattributed";
const never = () => false;

/** A session's folder as the footer reads it, and what it kept beside it. */
function folder(held: Record<string, string>) {
	const kept: string[] = [];
	const asked: [string, string | null][] = [];
	return {
		kept,
		asked,
		files: {
			cwd: "/work",
			read(path: string, dir: string | null) {
				asked.push([path, dir]);
				return held[path] ?? null;
			},
			keep(text: string) {
				kept.push(text);
				return "/kept/it's body.md";
			},
		},
	};
}

// A body in a file was refused outright, so "open the PR with the
// description in docs/pr.md" was turned down. The footer is why the
// refusal was thought needed: a file cannot be spliced in the command.
// A copy can carry it, and the file the person named stays as it was.
describe("a body the command names by path", () => {
	it("is sent from a copy that ends with the footer", () => {
		const { files, kept, asked } = folder({ "docs/pr.md": "The body.\n" });

		const result = insertGhBodyFooter(
			"cd repo && gh pr create --draft --title 'X' --body-file docs/pr.md",
			"pr",
			FOOTER,
			never,
			files,
		);

		expect(result).toEqual({
			kind: "rewritten",
			command:
				"cd repo && gh pr create --draft --title 'X' --body-file '/kept/it'\\''s body.md'",
		});
		expect(kept).toEqual(["The body.\n\n---\nattributed\n"]);
		expect(asked).toEqual([["docs/pr.md", "/work/repo"]]);
	});

	it("reads the short flag and a quoted path alike", () => {
		const { files, kept } = folder({ "notes/the issue.md": "An issue." });

		const result = insertGhBodyFooter(
			'gh issue edit 7 -F "notes/the issue.md" --add-label bug',
			"issue",
			FOOTER,
			never,
			files,
		);

		expect(result.kind).toBe("rewritten");
		expect(kept).toEqual(["An issue.\n\n---\nattributed\n"]);
	});

	it("is sent as it is once the file already says who wrote it", () => {
		const { files, kept } = folder({ "docs/pr.md": "body, attributed" });

		const result = insertGhBodyFooter(
			"gh pr create --body-file docs/pr.md",
			"pr",
			FOOTER,
			(body) => body.includes("attributed"),
			files,
		);

		expect(result).toEqual({ kind: "skip" });
		expect(kept).toEqual([]);
	});

	it("is turned down, naming the file, when it cannot be read from here", () => {
		const { files } = folder({});

		const result = insertGhBodyFooter(
			'gh pr create --body-file "$DRAFT"',
			"pr",
			FOOTER,
			never,
			files,
		);

		expect(result.kind).toBe("blocked");
		if (result.kind !== "blocked") return;
		expect(result.reason).toContain("$DRAFT");
		expect(result.reason).toContain("every pull request and issue");
	});

	it("is footed on the file when a heredoc sits beside the path, since gh sends the file", () => {
		const { files, kept } = folder({ "docs/pr.md": "The file." });

		const result = insertGhBodyFooter(
			"gh pr create --body-file docs/pr.md <<'EOF'\nThe heredoc.\nEOF",
			"pr",
			FOOTER,
			never,
			files,
		);

		expect(kept).toEqual(["The file.\n\n---\nattributed\n"]);
		expect(result.kind).toBe("rewritten");
		if (result.kind !== "rewritten") return;
		expect(result.command).toContain("The heredoc.\nEOF");
	});

	it("is turned down when the line runs anything but a cd before the gh, since the file is read before the line runs", () => {
		const { files, kept, asked } = folder({ "docs/pr.md": "Yesterday's." });

		const result = insertGhBodyFooter(
			"printf 'Today.' > docs/pr.md && gh pr create --body-file docs/pr.md",
			"pr",
			FOOTER,
			never,
			files,
		);

		expect(result.kind).toBe("blocked");
		if (result.kind !== "blocked") return;
		expect(result.reason).toContain(
			"the body file docs/pr.md is read before the line runs, and the line runs printf before the gh, so what the file holds by then could differ from the text that was checked and footed",
		);
		expect(result.reason).toContain("send the gh command in a call of its own");
		expect(kept).toEqual([]);
		expect(asked).toEqual([]);
	});

	it("is turned down, never guessed at, when the folder the line moves to cannot be told", () => {
		const { files, kept, asked } = folder({ "pr.md": "Another folder's." });

		const result = insertGhBodyFooter(
			'cd "$REPO" && gh pr create --body-file pr.md',
			"pr",
			FOOTER,
			never,
			files,
		);

		expect(result.kind).toBe("blocked");
		if (result.kind !== "blocked") return;
		expect(result.reason).toContain(
			"the body file pr.md sits in a folder that cannot be told from here",
		);
		expect(kept).toEqual([]);
		expect(asked).toEqual([]);
	});

	it("is read by its whole path whatever folder the line moves to", () => {
		const { files, kept } = folder({ "/drafts/pr.md": "The body." });

		const result = insertGhBodyFooter(
			'cd "$REPO" && gh pr create --body-file /drafts/pr.md',
			"pr",
			FOOTER,
			never,
			files,
		);

		expect(result.kind).toBe("rewritten");
		expect(kept).toEqual(["The body.\n\n---\nattributed\n"]);
	});

	it("is turned down, saying why, when the footed copy cannot be kept", () => {
		const { files } = folder({ "docs/pr.md": "The body." });
		files.keep = () => {
			throw new Error("ENOSPC: no space left on device");
		};

		const result = insertGhBodyFooter(
			"gh pr create --body-file docs/pr.md",
			"pr",
			FOOTER,
			never,
			files,
		);

		expect(result.kind).toBe("blocked");
		if (result.kind !== "blocked") return;
		expect(result.reason).toContain("docs/pr.md");
		expect(result.reason).toContain("ENOSPC: no space left on device");
	});

	it("leaves stdin to the heredoc that feeds it", () => {
		const { files, asked } = folder({});

		const result = insertGhBodyFooter(
			"gh pr create --body-file -",
			"pr",
			FOOTER,
			never,
			files,
		);

		expect(result).toEqual({ kind: "skip" });
		expect(asked).toEqual([]);
	});

	it("is left alone where nothing reads files", () => {
		expect(
			insertGhBodyFooter(
				"gh pr create --body-file docs/pr.md",
				"pr",
				FOOTER,
				never,
			),
		).toEqual({ kind: "skip" });
	});
});

describe("insertGhBodyFooter", () => {
	it("splices the footer into a heredoc body without touching cd, env or -R", () => {
		const source = [
			"cd /repo/src && GH_HOST=github.com gh pr create -R shop/world \\",
			"  --title \"My PR\" --body-file - <<'EOF'",
			"Initial body.",
			"EOF",
		].join("\n");

		const result = insertGhBodyFooter(source, "pr", FOOTER, never);

		expect(result.kind).toBe("rewritten");
		if (result.kind !== "rewritten") return;
		expect(result.command).toContain("cd /repo/src &&");
		expect(result.command).toContain("GH_HOST=github.com");
		expect(result.command).toContain("-R shop/world");
		expect(result.command).toContain("Initial body.\n\n---\nattributed\nEOF");
	});

	it("inserts into an inline double-quoted body before the closing quote", () => {
		const source = 'gh pr create -R shop/world --body "Hello there"';

		const result = insertGhBodyFooter(source, "pr", FOOTER, never);

		expect(result.kind).toBe("rewritten");
		if (result.kind !== "rewritten") return;
		expect(result.command).toBe(
			'gh pr create -R shop/world --body "Hello there\n\n---\nattributed"',
		);
	});

	it("blocks an unquoted inline body it cannot splice safely", () => {
		const result = insertGhBodyFooter(
			"gh pr create --body plain",
			"pr",
			FOOTER,
			never,
		);

		expect(result.kind).toBe("blocked");
	});

	it("skips a body that is already attributed", () => {
		const source = "gh pr create --body-file - <<'EOF'\nbody\nEOF";

		const result = insertGhBodyFooter(source, "pr", FOOTER, () => true);

		expect(result.kind).toBe("skip");
	});

	it("blocks a gh entity command in an unsupported shape", () => {
		const source = "x=$(gh pr create --body-file - <<'EOF'\nbody\nEOF\n)";

		const result = insertGhBodyFooter(source, "pr", FOOTER, never);

		expect(result.kind).toBe("blocked");
	});

	it("skips a command that is not a gh entity command", () => {
		expect(insertGhBodyFooter("git status", "pr", FOOTER, never).kind).toBe(
			"skip",
		);
	});
});
