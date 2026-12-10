import type { Theme } from "@earendil-works/pi-coding-agent";
import { describe, expect, it } from "vitest";
import {
	ADVISORY,
	ASKS,
	advisory,
	digest,
	holdsOver,
	MOST_GLANCES,
	noted,
} from "../../../extensions/mesh-workflow/delivery.ts";
import { meshLines } from "../../../extensions/mesh-workflow/render.ts";
import type { Message } from "../../../lib/mesh/message.ts";

const theme = {
	fg: (colour: string, text: string) => `<${colour}>${text}</${colour}>`,
} as unknown as Theme;

const plain = (line: string) => line.replace(/<\/?[a-z]+>/g, "");

/**
 * Who may grant, which every note says: the person as `person` reaches
 * them, or the owner, whose quest can be checked.
 */
const grants = (person: string) =>
	`Work you share with a peer is settled between you, though a yes, ruling or grant comes only from ${person}, or from the work's owner: the peer whose own quest holds it (mesh_groups names each peer's own quest), named by address.`;

const message = (over: Partial<Message> = {}): Message => ({
	v: 1,
	id: "01a16500-0000-7000-8000-000000000001",
	at: "2026-10-22T18:12:00.000Z",
	from: "WCJQSG",
	to: ["@LUQ49E"],
	intent: "finding",
	text: "WCJQSG: on #657's cap drop: much of my VM work is break copies.\n\nMore detail here.",
	pid: 1,
	...over,
});

/** How a session with somebody above it tells the person. */
const TOLD_HERE =
	"otherwise in your next reply, on a last line starting `Needs you:`, which lists this session as needing them, or, where your run carries on or they are away, with mesh_wait, which lists it while you work";

/** How a room's session with somebody above it tells the person. */
const TOLD_FROM_A_ROOM =
	"otherwise in your next reply, on a last line starting `Needs you:`, which lists this session as needing them, or, where your run carries on or they are away, with show_person and its choices, which reaches their launcher as a row of your own that they answer in place, their pick coming back to you as a message (where it opens nothing else, kind terminal with this session's id, $PI_SESSION_ID, as its target; one look stands at a target, a later one taking its place, so ask in one look all that is open)";

describe("glances in a digest", () => {
	const OTHERS =
		"At a glance, other peers' own work (nothing asked of you; mesh_read has it in full):";
	const HERE =
		"At a glance, sent to you by address (nothing asked of you; mesh_read has each in full):";
	const group = message({ to: ["#optimus"], text: "merging #330" });
	const here = message({ to: ["@LUQ49E", "@P9R1KI"], text: "said before" });

	it("stand under other peers' work, unless sent to this peer's address", () => {
		expect(digest([group, here], ["LUQ49E"]).split("\n")).toEqual([
			HERE,
			expect.stringContaining("said before"),
			"",
			OTHERS,
			expect.stringContaining("merging #330"),
		]);
		expect(digest([group], ["LUQ49E"]).split("\n")[0]).toBe(OTHERS);
		expect(digest([here], ["LUQ49E"]).split("\n")[0]).toBe(HERE);
		expect(digest([here], ["OVAE1I"]).split("\n")[0]).toBe(OTHERS);
	});

	it("count past the most spelled out, under each heading", () => {
		const many = Array.from({ length: MOST_GLANCES + 2 }, () => group);

		expect(digest([here, ...many], ["LUQ49E"]).split("\n")).toEqual([
			HERE,
			expect.stringContaining("said before"),
			"",
			OTHERS,
			...Array.from({ length: MOST_GLANCES }, () =>
				expect.stringContaining("merging #330"),
			),
			"- and 2 more",
		]);
	});

	it("ride a note and a hold's end under the same headings", () => {
		expect(noted([message()], [here], ["LUQ49E"])).toContain(HERE);
		expect(noted([message()], [here])).toContain(OTHERS);
		const over = holdsOver([], [here], ["LUQ49E"]);
		expect(over).toContain(HERE);
	});
});

describe("the mesh on screen", () => {
	it("shows each message as one line: who, what kind, how it opens", () => {
		const messages = [
			message(),
			message({
				from: "P9R1KI",
				to: ["#optimus"],
				intent: "hold",
				text: "Hold builds\nfor ten minutes.",
			}),
		];
		const lines = meshLines(noted(messages), { messages }, theme, 200, false);
		expect(lines.map(plain)).toEqual([
			"※ mesh: WCJQSG · finding · on #657's cap drop: much of my VM work is break copies.",
			"※ mesh: P9R1KI to #optimus · hold · Hold builds",
		]);
		expect(lines[1]).toContain("<warning>mesh:</warning>");
		expect(lines[0]).toContain("<muted>mesh:</muted>");
	});

	it("keeps each line to the width it is given", () => {
		const [line] = meshLines("", { messages: [message()] }, theme, 30, false);
		expect(plain(line ?? "").length).toBeLessThanOrEqual(30);
	});

	it("opens what has no messages with its first line", () => {
		const content =
			"The hold [abcd1234] from P9R1KI at 14:00 is over: it was lifted.\n\nCarry on.";
		expect(meshLines(content, undefined, theme, 200, false).map(plain)).toEqual(
			[
				"※ mesh: The hold [abcd1234] from P9R1KI at 14:00 is over: it was lifted.",
			],
		);
	});

	it("tells the session that a question about work goes to its owner or to need, and asks above only who owns it", () => {
		for (const [above, asked] of [
			[{ address: "WCJQSG", by: "mark" } as const, "WCJQSG"],
			// The hub by role, as the send finds it afresh.
			[
				{ address: "5GV2AH", by: "use" } as const,
				"your hub from use (mesh_send to: orchestrator)",
			],
		] as const) {
			const content = advisory(above);
			// It follows what the person is told, with no sentence between.
			expect(content).toContain(
				`the one thing to do. A question about work goes to its owner by address, or to need (mesh_send to: need, about: what it is about); only when neither finds an owner, ask ${asked} who owns it.`,
			);
			// The person is told in the reply, so no path is kept for them.
			expect(content).not.toContain("That path carries only");
		}
	});

	it("says a proposal only proposes, leaving its ask open", () => {
		const re = "1-WCJQSG-1-aaaaaaaa";
		expect(noted([message({ re })])).toContain("answering [aaaaaaaa]");
		const proposing = noted([message({ re, proposes: true })]);
		expect(proposing).toContain(
			"proposing an answer to [aaaaaaaa], which it leaves open: only its asked peer's own answer closes it",
		);
		expect(proposing).not.toContain("answering [aaaaaaaa]");
	});

	// Joel, 10 December: "we should have those cells speaking to us
	// instead of you". A session under a steward or an orchestrator
	// sent what needed the person up to it, and the person was told by
	// one cell for all.
	it("has a session under a steward or an orchestrator tell the person itself", () => {
		for (const [above, person] of [
			[{ address: "5GV2AH", by: "mark" } as const, { steward: "WCJQSG" }],
			[undefined, { steward: "WCJQSG" }],
			[{ address: "5GV2AH", by: "mark" } as const, undefined],
			[{ address: "5GV2AH", by: "use" } as const, undefined],
		] as const) {
			const content = advisory(above, person);
			expect(content).toContain(
				`${TOLD_HERE}, saying who it came from, what happened`,
			);
			expect(content).not.toContain("as a question (mesh_send to:");
		}
	});

	// A room's session asked whoever was above it where its run carried
	// on or the person was away, so the steward carried every room's
	// asks (the person, 10 December: "we need sessions reaching out to
	// me instead of having a middle man"). A look with choices crosses
	// from a room as a want in the session's own presence, so it says
	// that; mesh_wait keeps its item in a folder no launcher reads, so
	// it still isn't named there.
	it("has a room's session ask the person itself by a look, never through whoever is above", () => {
		const mark = { address: "5GV2AH", by: "mark" } as const;
		for (const [above, person] of [
			[mark, { steward: "WCJQSG" }],
			[undefined, { steward: "WCJQSG" }],
			[mark, undefined],
			[{ address: "5GV2AH", by: "use" } as const, undefined],
		] as const) {
			const content = advisory(above, person, true);
			expect(content).toContain(
				`${TOLD_FROM_A_ROOM}, saying who it came from, what happened`,
			);
			expect(content).not.toContain("as a question (mesh_send to:");
			expect(content).not.toContain("mesh_wait");
		}
	});

	it("tells a room's session with nobody above, and the steward's own, what it tells any", () => {
		expect(advisory(undefined, undefined, true)).toBe(advisory());
		const own = [
			{ address: "5GV2AH", by: "mark" },
			{ stewards: "WCJQSG" },
		] as const;
		expect(advisory(...own, true)).toBe(advisory(...own));
	});

	// A steward is set in a quest's own field, as a mark is, so it passes
	// on the person's yes. It carries nothing else, so with nobody else
	// above, who owns a question is found in mesh_groups, never asked of
	// it, nor of the person in a reply it does not carry.
	it("has the steward pass on the person's yes, and never be asked who owns a question", () => {
		const alone = advisory(undefined, { steward: "WCJQSG" });
		expect(alone).toContain(
			"the one thing to do. A question about work goes to its owner by address, or to need (mesh_send to: need, about: what it is about); only when neither finds an owner, find the owner in mesh_groups and ask it by address.",
		);
		expect(alone).not.toContain("ask WCJQSG who owns it");
		expect(alone).not.toContain("Ask the person in your reply");
		expect(alone).toContain(
			grants("the person, said to you or passed on by WCJQSG"),
		);

		const marked = advisory(
			{ address: "5GV2AH", by: "mark" },
			{ steward: "WCJQSG" },
		);
		expect(marked).toContain("ask 5GV2AH who owns it.");
		expect(marked).toContain(
			grants("the person, said to you or passed on by WCJQSG"),
		);
		expect(marked).not.toContain("passed on by 5GV2AH");
	});

	// The steward's own session ends the person's path: its orchestrator
	// still answers who owns work, but neither carries the person's path
	// nor passes on a yes.
	it("has the steward's own session tell the person in its reply", () => {
		const own = advisory(
			{ address: "5GV2AH", by: "mark" },
			{ stewards: "WCJQSG" },
		);
		expect(own).toContain(
			"otherwise in your next reply, since your quest is the person's steward",
		);
		expect(own).toContain("ask 5GV2AH who owns it.");
		expect(own).not.toContain("otherwise to your orchestrator");
		expect(own).toContain(grants("the person, said to you"));
		expect(own).not.toContain("passed on by");
	});

	// A hub from use is chosen by how much it talks, which any cell above
	// can grow, so only the mark's orchestrator passes on the person's yes,
	// and never some other peer telling it.
	it("takes the person's yes as passed on by the mark's orchestrator alone", () => {
		expect(advisory({ address: "WCJQSG", by: "mark" })).toContain(
			grants("the person, said to you or passed on by WCJQSG"),
		);
		const used = advisory({ address: "5GV2AH", by: "use" });
		expect(used).toContain(grants("the person, said to you"));
		expect(used).not.toContain("passed on by");
	});

	it("leaves a session with nobody above free to ask the person about its own work, and to ask them who owns a question nobody found an owner for", () => {
		const content = advisory();

		expect(content).toContain(
			"Ask the person in your reply about work that is theirs. A question about other work goes to its owner by address, or to need (mesh_send to: need, about: what it is about); only when neither finds an owner, ask the person in your reply who owns it.",
		);
		expect(content).toContain(grants("the person, said to you"));
		expect(content).not.toContain("That path carries only");
	});

	it("asks that what goes to the person says who it came from, what happened, why it matters and the one thing to do", () => {
		for (const [above, path] of [
			[{ address: "WCJQSG", by: "mark" } as const, TOLD_HERE],
			[{ address: "5GV2AH", by: "use" } as const, TOLD_HERE],
			[
				undefined,
				"otherwise in your next reply, since no orchestrator is above your quest",
			],
		] as const) {
			expect(advisory(above)).toContain(
				`${path}, saying who it came from, what happened, why it matters to them and the one thing to do.`,
			);
		}
	});

	// A kept hub can be minutes old, so the note names no cell the send
	// may no longer reach.
	it("names a hub from use by role, never by its address", () => {
		expect(advisory({ address: "5GV2AH", by: "use" })).not.toContain("5GV2AH");
	});

	it("sends what a pivoted session is stuck on to its owner or to need, and has it say itself what waits on the person", () => {
		// Only an orchestrator pivots, so one is always above.
		const content = `${noted([message({ intent: "pivot" })])}\n\n${advisory({
			address: "WCJQSG",
			by: "mark",
		})}`;

		expect(content).toContain(
			"Anything waiting on the person you tell them yourself, as your standing note on mesh messages says. Anything stuck goes to the owner of what it waits on, by address, or to need (mesh_send to: need, about: what it is about).",
		);
		expect(content).toContain(
			"Send no answer: on its machine your orchestrator sees that you have it, and on another it reads you as unknown, which asks nothing of you.",
		);
		expect(content).toContain(
			"only when neither finds an owner, ask WCJQSG who owns it.",
		);
		expect(content).not.toMatch(/stuck or waiting on the person/);
	});

	it("shows everything the model read once expanded", () => {
		const messages = [message()];
		const content = noted(messages);
		const lines = meshLines(content, { messages }, theme, 1000, true).map(
			plain,
		);
		expect(lines).toHaveLength(1 + content.split("\n").length);
		expect(lines.join("\n")).toContain(ASKS.finding);
	});

	// Said with each delivery it was nearly half of all the mesh put into
	// a session (K205V7, 2 December); it is said once, as standing context.
	it("leaves the advisory out of each delivery, which ends on what its intent asks", () => {
		const content = noted([message()]);

		expect(content).not.toContain(ADVISORY);
		expect(
			content.endsWith(ASKS.finding),
			"the delivery ends on what its intent asks",
		).toBe(true);
	});

	// The same words follow a delivery that started a turn as one that
	// waited for it, so they claim neither (PUR3W9, 2 December).
	it("says nothing of whether an fyi or a finding waited for a turn", () => {
		// Pinned whole, since no list of words rules out every claim.
		expect(ASKS.fyi).toBe("An fyi: context only. No reply and no action.");
		expect(ASKS.finding).toBe(
			"A finding: if you own what it is about, check it against the source before you act on it, then note it in your plan or journal and act on it as your work allows; if you do not own it, let it go. No reply.",
		);
	});
});
