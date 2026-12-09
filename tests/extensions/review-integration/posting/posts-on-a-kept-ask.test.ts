/**
 * A review the person asked for still posts after pi starts again.
 *
 * An ask lived in the process that heard it, and the hosts that hold
 * sessions start again several times a day: each start cost the
 * person a second word for a review already under way. So a typed
 * ask is kept beside pi's state and the same session takes it back,
 * holding less than before: the changes the line named or had read,
 * never a reach, a head or its words.
 *
 * Each case runs as a pi whose home is its own folder, on a machine
 * that keeps asks: Linux, and no worker machine.
 */

import {
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stateDir } from "../../../../lib/internal/paths.ts";
import {
	ASKED,
	link,
	REFUSED,
	session,
	told,
	WINDOW,
} from "../../support/asked-review.ts";

/** A message that asks for a review, as a chat's link names one. */
const message = "https://example.slack.com/archives/C01/p1700000000000100";

let home: string;
/** Where this pi keeps what its sessions were asked. */
let folder: string;

beforeEach(() => {
	home = realpathSync(mkdtempSync(join(tmpdir(), "kept-asks-")));
	vi.stubEnv("HOME", home);
	vi.stubEnv("XDG_STATE_HOME", join(home, ".local", "state"));
	vi.stubEnv("MYCELIUM_WORKER_SOCKET", "");
	folder = join(stateDir("review"), "asked");
});

afterEach(() => rmSync(home, { recursive: true, force: true }));

type Stub = ReturnType<typeof session>["stub"];

/** pi starts, or the session becomes another, for `reason`. */
const begins = (stub: Stub, reason = "startup", ctx: object = WINDOW) =>
	stub.lifecycle.get("session_start")?.({ type: "session_start", reason }, ctx);

/** pi starts again: the process holds nothing, and the session begins. */
const startsAgain = async (stub: Stub, ctx: object = WINDOW) => {
	for (const kept of ["pi:review-shown-and-typed", "pi:review-asked:2"]) {
		delete (globalThis as Record<symbol, unknown>)[Symbol.for(kept)];
	}
	await begins(stub, "startup", ctx);
};

/** Where the one record the folder holds lies, if it holds one. */
const recordAt = () => {
	const [name] = readdirSync(folder).filter((file) => file.endsWith(".json"));
	return name === undefined ? undefined : join(folder, name);
};

/** The one record the folder holds, as it lies. */
const record = () => {
	const at = recordAt();
	return at === undefined ? undefined : readFileSync(at, "utf8");
};

/** Asks are kept on Linux alone: a Mac's fence is another. */
const keeps = process.platform === "linux";

describe.skipIf(!keeps)(
	"a review the person asked for, after pi starts again",
	() => {
		it("posts when it is ready, with no second word, once the change is read again", async () => {
			const { stub, hears, reviews, posts } = session([300]);
			await begins(stub);
			hears(`leave a quality review on ${link(300)}`);

			await startsAgain(stub);
			const posted = await reviews(300, "request-changes");

			expect(posted).toContain(
				`Posted a request for changes on Shopify/world#300 ${ASKED}: a line typed at `,
			);
			expect(posted).toContain("Z, kept while pi started again.");
			expect(posts()).toBe(1);
		});

		it("is refused where nothing of it was kept, as it always was", async () => {
			const { stub, hears, reviews, posts } = session([301]);
			await begins(stub);
			hears(`leave a quality review on ${link(301)}`);
			rmSync(folder, { recursive: true });

			await startsAgain(stub);

			expect(await reviews(301)).toMatch(REFUSED);
			expect(posts()).toBe(0);
		});

		it("tells them when the line was typed, never its words", async () => {
			vi.useFakeTimers({ now: Date.parse("2026-03-04T05:06:07Z") });
			const { stub, hears, reviews } = session([302]);
			await begins(stub);
			hears(`please review ${link(302)} with care`);

			await startsAgain(stub);
			await reviews(302);

			expect(told).toEqual([
				"Posting a review on Shopify/world#302, because you asked for a review of it: a line typed at 2026-03-04 05:06Z, kept while pi started again",
				`Posted a review on Shopify/world#302, with no remarks on its lines: ${link(302)}`,
			]);
		});

		it("holds the session to reading the change again: no head is kept", async () => {
			const { stub, hears, reads, drafts, publishes, posts } = session([303]);
			await begins(stub);
			hears(`review ${link(303)}`);
			await reads(303);

			await startsAgain(stub);
			await drafts(303);
			const unread = await publishes(303);

			expect(unread).toContain(
				"this session has not read its diff with review_see",
			);
			expect(unread).toContain("nothing more is asked of the person");
			expect(posts()).toBe(0);
		});

		it("posts nothing a second time on a change it posted on before the start", async () => {
			const { stub, hears, reviews, posts } = session([304]);
			await begins(stub);
			hears(`review ${link(304)}`);
			await reviews(304);

			await startsAgain(stub);

			expect(await reviews(304, "approve")).toMatch(REFUSED);
			expect(posts()).toBe(1);
		});

		it("writes a change down as posted on before anything is sent", async () => {
			const { stub, hears, reads, drafts, publishes } = session([305]);
			await begins(stub);
			hears(`review ${link(305)}`);
			await reads(305);
			await drafts(305);
			let seen: string | undefined;
			const posting = vi
				.spyOn(stub.commands, "push")
				.mockImplementation(function (this: string[][], ...ran: string[][]) {
					if (ran.some((command) => command.includes("POST"))) {
						seen ??= record();
					}
					return Array.prototype.push.apply(this, ran);
				});

			await publishes(305);
			posting.mockRestore();

			expect(seen, "the record as the post went").toContain(
				'"settled":[["shopify/world#305",',
			);
		});

		it("keeps what a line took back: a change they said not to review stays out", async () => {
			const { stub, hears, reviews, posts } = session([306]);
			await begins(stub);
			hears(`review ${link(306)}`);
			hears(`don't review ${link(306)} after all`);

			await startsAgain(stub);

			expect(await reviews(306)).toMatch(REFUSED);
			expect(posts()).toBe(0);
		});

		it("still stands after a second start", async () => {
			const { stub, hears, reviews, posts } = session([307]);
			await begins(stub);
			hears(`review ${link(307)}`);

			await startsAgain(stub);
			await startsAgain(stub);

			expect(await reviews(307)).toContain(ASKED);
			expect(posts()).toBe(1);
		});

		it("lapses a day from when it was typed, however often pi started since", async () => {
			vi.useFakeTimers({ now: Date.parse("2026-03-04T05:06:07Z") });
			const { stub, hears, reviews, posts } = session([308]);
			await begins(stub);
			hears(`review ${link(308)}`);
			vi.setSystemTime(Date.parse("2026-03-04T23:00:00Z"));
			await startsAgain(stub);
			vi.setSystemTime(Date.parse("2026-03-05T05:06:08Z"));

			await startsAgain(stub);

			expect(await reviews(308)).toMatch(REFUSED);
			expect(posts()).toBe(0);
		});
	},
);

describe.skipIf(!keeps)(
	"a line that pointed at a link, after pi starts again",
	() => {
		it("posts on a change read in answering it before the start", async () => {
			const { stub, hears, reads, reviews, posts } = session([310]);
			await begins(stub);
			hears(`take a look at ${message}`);
			await reads(310);

			await startsAgain(stub);

			expect(await reviews(310)).toContain(ASKED);
			expect(posts()).toBe(1);
		});

		it("reaches no change first read after the start: that takes a new word", async () => {
			const { stub, hears, reviews, posts } = session([311]);
			await begins(stub);
			hears(`take a look at ${message}`);

			await startsAgain(stub);
			const fresh = await reviews(311);

			expect(fresh).toMatch(REFUSED);
			expect(fresh).not.toContain("publish again");
			expect(posts()).toBe(0);
		});
	},
);

describe.skipIf(!keeps)("what is kept of an ask", () => {
	it("holds no word of the line typed, nor the head read", async () => {
		const { stub, hears, reads } = session([320]);
		await begins(stub);
		hears(`leave a blistering review on ${link(320)} please`);
		await reads(320);

		const kept = record() ?? "";

		expect(kept).toContain('"number":"320"');
		expect(kept).not.toContain("blistering");
		expect(kept).not.toContain("abc1234");
		expect(kept).not.toContain("https://");
	});

	it("is nothing for a line that asks for no review", async () => {
		const { stub, hears } = session([321]);
		await begins(stub);
		hears("what is the weather like?");

		expect(readdirSync(folder)).toEqual([]);
	});

	it("is nothing in a session no person types in", async () => {
		const { stub, hears } = session([322]);
		await begins(stub, "startup", { ...WINDOW, hasUI: false });
		hears(`review ${link(322)}`);

		expect(readdirSync(home)).toEqual([]);
	});

	it("is nothing on a worker machine, which runs no fence", async () => {
		vi.stubEnv("MYCELIUM_WORKER_SOCKET", "/run/node/worker.sock");
		const { stub, hears, reviews, posts } = session([325]);
		await begins(stub);
		hears(`review ${link(325)}`);

		await startsAgain(stub);

		expect(readdirSync(home)).toEqual([]);
		expect(await reviews(325)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is removed as the session becomes another", async () => {
		const { stub, hears } = session([323]);
		await begins(stub);
		hears(`review ${link(323)}`);
		const before = record();

		await begins(stub, "new");

		expect(before, "a record lay there").toBeDefined();
		expect(record()).toBeUndefined();
	});

	it("is taken by one pi alone: a second started with the same session holds nothing", async () => {
		const { stub, hears, reviews, posts } = session([324]);
		await begins(stub);
		hears(`review ${link(324)}`);
		const before = record() ?? "";
		await startsAgain(stub);
		// As a second pi read it, before the first took it.
		writeFileSync(recordAt() ?? "", before);

		await startsAgain(stub);

		expect(await reviews(324)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});
});
