import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { doorVerdict } from "../../../extensions/production-cloud-guardian/door.ts";

// A grave refusal names a grant as the way past only where a grant can
// be the way past: at a door that takes them, for a call one is taken
// for. Anywhere else the promise would send its reader after a yes
// that changes nothing.

let folder = "";
let list = "";
let granted = "";

const NOW = new Date("2026-12-05T12:00:00Z");
const DELETE = "gcloud compute instances delete old-1 --project=acme-prod";
const GRANT = "The way past is a grant: the person's yes for these exact words";
const NONE = "No grant is taken for this call at this door.";

/** Lays a yes for `call` as the granted list's only grant. */
function lay(call: string): void {
	const [program, ...words] = call.split(" ");
	const grant = {
		program,
		words,
		project: "acme-prod",
		said: "2026-12-05T09:00:00Z",
		until: "2026-12-06T00:00:00Z",
		why: "retiring old-1, said on 5 December",
	};
	writeFileSync(granted, JSON.stringify({ granted: [grant] }));
}

/** Why the door stopped `call`, with a granted list or without one. */
function why(call: string, takesGrants = true): string {
	const answer = doorVerdict(
		call.split(" "),
		list,
		{},
		takesGrants ? { granted, now: NOW } : undefined,
	);
	if (answer.run) throw new Error(`${call} runs`);
	if (answer.stop !== "grave") throw new Error(`stopped as ${answer.stop}`);
	return answer.why;
}

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "production-cloud-way-past-"));
	list = join(folder, "config.json");
	granted = join(folder, "granted.json");
	// A made-up project: which are production is the person's to say.
	const projects = [{ id: "acme-prod", number: 111122223333 }];
	writeFileSync(
		list,
		JSON.stringify({ sections: { "production-cloud": { projects } } }),
	);
	writeFileSync(granted, JSON.stringify({ granted: [] }));
});

afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

describe("the way past a grave refusal", () => {
	it("is a grant, at a door that takes them, for a call one is taken for", () => {
		const said = why(DELETE);

		expect(said).toContain(GRANT);
		expect(said).not.toContain(NONE);
	});

	it("is no grant at a door that takes none", () => {
		const said = why(DELETE, false);

		expect(said).toContain(NONE);
		expect(said).not.toContain(GRANT);
	});

	it("is no grant for a call that prints a token of the sign-in's", () => {
		const prints = "gcloud sql generate-login-token delete --project=acme-prod";
		lay(prints);

		const said = why(prints);

		expect(said).toContain(NONE);
		expect(said).not.toContain(GRANT);
	});

	it.each([
		["a yes laid for it", true],
		["none laid", false],
	])(
		"is no grant for a call that acts on more than its words, with %s",
		(_, laid) => {
			const elsewhere = `${DELETE} --configuration=other`;
			if (laid) lay(elsewhere);

			const said = why(elsewhere);

			expect(said).toContain(NONE);
			expect(said).not.toContain(GRANT);
		},
	);

	it("never hands the call back to the person to run", () => {
		for (const said of [why(DELETE), why(DELETE, false)]) {
			expect(said).not.toContain("the person runs it themselves");
			expect(said).toContain("If you only need to look, use ");
		}
	});
});
