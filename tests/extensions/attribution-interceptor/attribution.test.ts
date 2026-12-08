import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { attributeGh } from "../../../extensions/attribution-interceptor/attribution.ts";
import { bodyFiles } from "../../../lib/internal/github/body-files.ts";

function rewrittenCommand(command: string, entity: "pr" | "issue"): string {
	const result = attributeGh(command, entity, null);
	if (result.kind !== "rewritten") {
		throw new Error(`expected rewritten, got ${result.kind}`);
	}
	return result.command;
}

describe("attributeGh", () => {
	it("splices the footer into a heredoc pr body and keeps the delimiter", () => {
		const command =
			"gh pr create --title \"T\" --body-file - <<'EOF'\nThe body.\nEOF";
		const result = rewrittenCommand(command, "pr");
		expect(result).toContain("The body.");
		expect(result).toContain("Co-Authored-By AI");
		expect(result).toContain("<<'EOF'");
		expect(result).toContain("\nEOF");
	});

	it("leaves the leading cd and env assignment untouched", () => {
		const command =
			"cd /repo && GH_HOST=github.com gh pr create -R o/r --body-file - <<'EOF'\nThe body.\nEOF";
		const result = rewrittenCommand(command, "pr");
		expect(result).toContain("cd /repo &&");
		expect(result).toContain("GH_HOST=github.com");
		expect(result).toContain("-R o/r");
		expect(result).toContain("Co-Authored-By AI");
	});

	it("leaves shell tokens after the closing delimiter untouched", () => {
		const command =
			"gh pr create --title \"T\" --body-file - <<'EOF'\nThe body.\nEOF\n && git push";
		const result = rewrittenCommand(command, "pr");
		expect(result).toContain("Co-Authored-By AI");
		expect(result).toContain("&& git push");
	});

	it("leaves opener-line trailing tokens on a piped command untouched", () => {
		const command =
			"gh pr edit 42 --body-file - <<'EOF' 2>&1 | tail -5\nThe body.\nEOF";
		const result = rewrittenCommand(command, "pr");
		expect(result).toContain("Co-Authored-By AI");
		expect(result).toContain("<<'EOF' 2>&1 | tail -5\n");
	});

	it("attributes issue commands and keeps trailing tokens", () => {
		const command =
			"gh issue create --title \"T\" --body-file - <<'EOF'\nThe body.\nEOF\n && echo done";
		const result = rewrittenCommand(command, "issue");
		expect(result).toContain("Co-Authored-By AI");
		expect(result).toContain("&& echo done");
	});

	it("sends a body file from a footed copy and leaves the file as it was", () => {
		const cwd = mkdtempSync(join(tmpdir(), "body-files-"));
		mkdirSync(join(cwd, "docs"));
		writeFileSync(join(cwd, "docs", "pr.md"), "The body.\n");

		const result = attributeGh(
			"gh pr create --draft --title 'T' --body-file docs/pr.md",
			"pr",
			null,
			bodyFiles({ cwd }),
		);

		if (result.kind !== "rewritten") throw new Error(result.kind);
		const copy = /--body-file '([^']+)'$/.exec(result.command)?.[1] ?? "";
		expect(copy).not.toBe(join(cwd, "docs", "pr.md"));
		expect(readFileSync(copy, "utf8")).toMatch(
			/^The body\.\n\n---\n\*Co-Authored-By AI via .*\*\n$/,
		);
		expect(statSync(copy).mode & 0o777).toBe(0o600);
		expect(readFileSync(join(cwd, "docs", "pr.md"), "utf8")).toBe(
			"The body.\n",
		);
	});

	it("blocks a gh entity command in an unsupported shape", () => {
		const result = attributeGh(
			"x=$(gh pr create --body-file - <<'EOF'\nbody\nEOF\n)",
			"pr",
			null,
		);
		expect(result.kind).toBe("blocked");
	});
});
