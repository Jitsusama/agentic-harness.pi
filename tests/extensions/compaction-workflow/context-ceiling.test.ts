/** Tests for the context ceiling's reading of the environment and its switch file. */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	ceilingSwitch,
	ceilingTokens,
} from "../../../extensions/compaction-workflow/context-ceiling.ts";

let home: string;

beforeEach(() => {
	home = mkdtempSync(join(tmpdir(), "context-ceiling-"));
	vi.stubEnv("XDG_STATE_HOME", home);
	vi.stubEnv("PI_COMPACTION_CEILING_TOKENS", undefined);
});

afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(home, { recursive: true, force: true });
});

/** Write `text` into the switch file. */
function switchSays(text: string): void {
	mkdirSync(dirname(ceilingSwitch()), { recursive: true });
	writeFileSync(ceilingSwitch(), text);
}

describe("the context ceiling", () => {
	it("is none with no environment and no switch", () => {
		expect(ceilingTokens()).toBe(0);
	});

	it("reads digits from the switch, and none once it is removed", () => {
		switchSays("120000\n");
		expect(ceilingTokens()).toBe(120_000);
		rmSync(ceilingSwitch());
		expect(ceilingTokens()).toBe(0);
	});

	it.each(["120k", "1.2e5", "120,000", "120_000", "-5", "", "lots"])(
		"reads %j in the switch as no ceiling, never its leading digits",
		(text) => {
			switchSays(text);
			expect(ceilingTokens()).toBe(0);
		},
	);

	it("takes the environment's ceiling over the switch's", () => {
		vi.stubEnv("PI_COMPACTION_CEILING_TOKENS", "200000");
		switchSays("120000");
		expect(ceilingTokens()).toBe(200_000);
	});

	it("lets the switch lower a session started with a zero", () => {
		vi.stubEnv("PI_COMPACTION_CEILING_TOKENS", "0");
		switchSays("120000");
		expect(ceilingTokens()).toBe(120_000);
	});

	it("reads a malformed environment as none, leaving the switch in charge", () => {
		vi.stubEnv("PI_COMPACTION_CEILING_TOKENS", "200k");
		switchSays("120000");
		expect(ceilingTokens()).toBe(120_000);
	});
});
