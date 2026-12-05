import { describe, expect, it } from "vitest";
import {
	SENT_VARIABLE,
	sentTo,
} from "../../../../lib/internal/priority/sent-to.ts";

describe("the machine a job's sender said its run was handed to", () => {
	it("is the one name its file holds", () => {
		expect(SENT_VARIABLE).toBe("PI_QUEUE_SENT");
		expect(sentTo("osprey\n")).toBe("osprey");
		expect(sentTo("  v2s-kestrel-17.wren_2 \n")).toBe("v2s-kestrel-17.wren_2");
	});

	it("is none where the file holds nothing, or anything but one name", () => {
		for (const said of [
			"",
			"\n",
			"osprey and tern\n",
			"osprey\ntern\n",
			"-osprey\n",
			"osprey/../tern\n",
			`${"a".repeat(254)}\n`,
		]) {
			expect(sentTo(said), JSON.stringify(said)).toBeNull();
		}
	});
});
