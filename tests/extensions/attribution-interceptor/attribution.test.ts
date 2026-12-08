import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { describe, expect, it } from "vitest";
import { attributeGh } from "../../../extensions/attribution-interceptor/attribution.ts";
import { bodyFiles } from "../../../lib/internal/github/body-files.ts";

/** A conversation in `cwd`, as the body reader asks who is calling. */
function conversation(cwd: string): ExtensionContext {
	return {
		cwd,
		sessionManager: { getSessionId: () => "a-session" },
	} as unknown as ExtensionContext;
}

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
			bodyFiles(conversation(cwd)),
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

	it("makes no copy of a file the fence hides, which a fenced command could then read", () => {
		const home = mkdtempSync(join(tmpdir(), "body-files-home-"));
		mkdirSync(join(home, ".ssh"));
		writeFileSync(join(home, ".ssh", "id_ed25519"), "a private key\n");
		const before = process.env.HOME;
		process.env.HOME = home;
		try {
			const result = attributeGh(
				`gh issue create --title 'T' --body-file ${join(home, ".ssh", "id_ed25519")}`,
				"issue",
				null,
				bodyFiles(conversation(join(home, "work"))),
			);

			expect(result.kind).toBe("blocked");
		} finally {
			process.env.HOME = before;
			rmSync(home, { recursive: true, force: true });
		}
	});

	it("reads a body named from the home folder where the shell would find it", () => {
		const home = mkdtempSync(join(tmpdir(), "body-files-home-"));
		mkdirSync(join(home, "work"));
		writeFileSync(join(home, "pr.md"), "The body.\n");
		const before = process.env.HOME;
		process.env.HOME = home;
		try {
			const result = attributeGh(
				"gh pr create --draft --title 'T' --body-file ~/pr.md",
				"pr",
				null,
				bodyFiles(conversation(join(home, "work"))),
			);

			if (result.kind !== "rewritten") throw new Error(result.kind);
			const copy = /--body-file '([^']+)'$/.exec(result.command)?.[1] ?? "";
			expect(readFileSync(copy, "utf8")).toMatch(/^The body\.\n\n---\n/);
		} finally {
			process.env.HOME = before;
			rmSync(home, { recursive: true, force: true });
		}
	});

	it("makes no copy of a file the conversation's own sandbox keeps its tools from", () => {
		const home = mkdtempSync(join(tmpdir(), "body-files-home-"));
		mkdirSync(join(home, "work"));
		mkdirSync(join(home, "elsewhere"));
		writeFileSync(join(home, "elsewhere", "pr.md"), "The body.\n");
		const before = { home: process.env.HOME, sandbox: process.env.PI_SANDBOX };
		process.env.HOME = home;
		process.env.PI_SANDBOX = "strict";
		try {
			const result = attributeGh(
				`gh pr create --draft --title 'T' --body-file ${join(home, "elsewhere", "pr.md")}`,
				"pr",
				null,
				bodyFiles(conversation(join(home, "work"))),
			);

			expect(result.kind).toBe("blocked");
		} finally {
			process.env.HOME = before.home;
			if (before.sandbox === undefined) delete process.env.PI_SANDBOX;
			else process.env.PI_SANDBOX = before.sandbox;
			rmSync(home, { recursive: true, force: true });
		}
	});

	it("reads no device as a body, which would read pi's own input or never end", () => {
		const result = attributeGh(
			"gh issue create --title 'T' --body-file /dev/null",
			"issue",
			null,
			bodyFiles(conversation(tmpdir())),
		);

		expect(result.kind).toBe("blocked");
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
