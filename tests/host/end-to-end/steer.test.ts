/**
 * E2: a mycelium node of the sealed realm sees both conversations of one
 * host, as the person does through `mycelium sessions`, and a steer it
 * delivers reaches the conversation it names and no other: one from a
 * named asker, which the node takes from any process, and then the
 * person's own, which it takes only from the person's login. Where this
 * run is an agent's the node refuses that one and nothing of it may
 * arrive, which a later steer arriving without it shows; on a cloud
 * room every run is an agent's, so there it must refuse
 * (support/node.ts). Once one
 * conversation is closed, the node no longer holds it and still holds
 * the other idle: a hosted conversation forgets its presence as it
 * closes, since its host lives on and would keep it reading idle
 * (keying.md 2.5's table: gone).
 *
 * Runs on the host's pi, as support/host-pi.ts finds it, and on the
 * `mycelium` the sealed PATH has; without either it is skipped saying
 * why, and `pnpm test:host` fails instead.
 */

import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect } from "vitest";
import { onRoom } from "../../../lib/internal/away/room.ts";
import { sessionAddress } from "../../../lib/mesh/address.ts";
import { type HostProcess, startPiHost } from "./support/host-process.ts";
import {
	onHostPi,
	ROUND_TRIP_MS,
	textOf,
	untilAnswered,
} from "./support/hosted-case.ts";
import { nodeFor, type SealedNode, startNode } from "./support/node.ts";
import { itOnlyOn } from "./support/only-on.mts";
import { SCRIPTED } from "./support/scripted-model.ts";
import { type Seal, seal } from "./support/seal.ts";

let sealed: Seal;
let host: HostProcess | undefined;
let node: SealedNode | undefined;
beforeEach(async () => {
	sealed = await seal();
	host = undefined;
	node = undefined;
});
afterEach(async () => {
	await host?.kill();
	await node?.stop();
	await sealed.dispose();
});

/** What the host and the node wrote, for a failure. */
function said(): string {
	return `The host wrote:\n${host?.errors()}\nThe node wrote:\n${node?.errors()}`;
}

/** How the node refuses the person's words from an agent's process. */
const AGENT_REFUSED = "an agent can't speak as the person";

/** A case a Mac can't yet run, as its steer never arrives there. */
const onLinux = itOnlyOn(
	"linux",
	"on a Mac a steer never reaches the second conversation (#2481)",
);

onLinux(
	"E2: a steer reaches the conversation it names, and the node sees each",
	async ({ skip }) => {
		await onHostPi(skip, said, async (pi) => {
			await nodeFor(sealed, skip);
			const mycelium = await startNode(sealed);
			node = mycelium;
			host = await startPiHost(sealed, pi);
			for (const folder of ["a", "b"])
				await mkdir(join(sealed.home, folder), { recursive: true });
			const a = await host.open(join(sealed.home, "a"), { model: SCRIPTED });
			const b = await host.open(join(sealed.home, "b"), { model: SCRIPTED });
			const at = {
				a: sessionAddress(a.sessionId),
				b: sessionAddress(b.sessionId),
			};
			const states = async () => {
				const seen = await mycelium.sessions();
				const of = (address: string) =>
					seen.find((one) => one.address === address)?.state;
				return { a: of(at.a), b: of(at.b), seen };
			};

			await untilAnswered("the node sees both conversations idle", async () => {
				const now = await states();
				return now.a === "idle" && now.b === "idle";
			}).catch(async (error: unknown) => {
				throw new Error(`${String(error)}: ${JSON.stringify(await states())}`);
			});

			const word = `steered-${randomUUID()}`;
			expect(await mycelium.steer(at.b, word, "tester")).toEqual({
				ok: true,
				machine: "sealed",
			});
			await untilAnswered(
				"the steer reaches the second conversation",
				async () => textOf(b.file).includes(word),
			);
			expect(textOf(b.file)).toContain("asked by tester, not by the person");
			expect(textOf(a.file)).not.toContain(word);

			const own = `said-${randomUUID()}`;
			const asPerson = await mycelium.steer(at.b, own);
			if (onRoom(process.env)) {
				expect(
					asPerson.ok,
					"a room's run is an agent's, which is refused",
				).toBe(false);
			}
			if (asPerson.ok) {
				await untilAnswered(
					"the person's steer reaches the second conversation",
					async () => textOf(b.file).includes(own),
				);
				expect(textOf(b.file)).toContain("is asking from outside this window");
			} else {
				// mycelium's own words (its src/node/asker.rs).
				expect(asPerson.reason).toContain(AGENT_REFUSED);
				// Steers are read in the order they were put, so one put
				// after the refusal arrives after anything the refusal left.
				const after = `after-${randomUUID()}`;
				const sent = await mycelium.steer(at.b, after, "tester");
				expect(sent.ok, "a named asker is taken after it too").toBe(true);
				await untilAnswered(
					"a steer put after the refusal reaches the second conversation",
					async () => textOf(b.file).includes(after),
				);
				expect(textOf(b.file)).not.toContain(own);
			}
			expect(textOf(a.file)).not.toContain(own);
			expect(textOf(a.file)).not.toContain(word);

			await host.close(b.sessionId);
			await untilAnswered(
				"the node lets the closed conversation go",
				async () => {
					const now = await states();
					return now.a === "idle" && now.b === undefined;
				},
			).catch(async (error: unknown) => {
				throw new Error(`${String(error)}: ${JSON.stringify(await states())}`);
			});
		});
	},
	ROUND_TRIP_MS * 3,
);
