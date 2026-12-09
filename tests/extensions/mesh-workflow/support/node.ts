/**
 * A mycelium node for a test session to reach: it lists the cells and
 * ties a test gives it and holds no hubs, on the socket the realm
 * `work` is found by under the fixture's runtime folder.
 */

import { mkdirSync } from "node:fs";
import { createServer, type Server, type Socket } from "node:net";
import { join } from "node:path";
import { fixture } from "./mesh.ts";

let servers: Server[] = [];

/** Every client the nodes hold, hung up on when they close. */
let clients: Socket[] = [];

/** The kinds the nodes were asked to list since the last `closeNodes`, in order. */
export const nodeAsked: string[] = [];

/**
 * A node listing these cells and ties, and the environment a session
 * reaches it by. Like the live node, it answers with only the fields
 * asked beside the key and kind, so a field a session forgets to ask
 * for is missing here too. It answers for ties only once `tiesHeld` settles, so a
 * test can act while a find waits on it. Given a function, it holds each
 * ask for ties on what that call returns, so a test can tell how many
 * are out at once. Close it with `closeNodes` after the test.
 */
export async function node(
	cells: object[],
	ties: object[],
	tiesHeld: Promise<unknown> | (() => Promise<unknown>) = Promise.resolve(),
): Promise<NodeJS.ProcessEnv> {
	const runtime = join(fixture.root, "run");
	mkdirSync(join(runtime, "mycelium"), { recursive: true });
	const server = createServer((client) => {
		client.setEncoding("utf8");
		clients.push(client);
		// A session that gave up on its ask hangs up before the answer is
		// written; the node has nothing to do about that but stop writing.
		client.on("error", () => client.destroy());
		let said = "";
		client.on("data", (chunk: string) => {
			said += chunk;
			for (let end = said.indexOf("\n"); end >= 0; end = said.indexOf("\n")) {
				const ask = JSON.parse(said.slice(0, end));
				said = said.slice(end + 1);
				nodeAsked.push(String(ask.kind));
				const listed =
					ask.kind === "cell" ? cells : ask.kind === "tie" ? ties : undefined;
				const fields: unknown = ask.fields;
				const kept = Array.isArray(fields)
					? new Set(["key", "kind", ...fields.map(String)])
					: undefined;
				const records =
					kept === undefined
						? listed
						: listed?.map((record) =>
								Object.fromEntries(
									Object.entries(record).filter(([field]) => kept.has(field)),
								),
							);
				const reply =
					ask.ask === "list" && records
						? { id: ask.id, records }
						: { id: ask.id, error: { code: "unknown-kind" } };
				const write = () => {
					if (client.writable) client.write(`${JSON.stringify(reply)}\n`);
				};
				if (ask.kind === "tie")
					void (typeof tiesHeld === "function" ? tiesHeld() : tiesHeld).then(
						write,
					);
				else write();
			}
		});
	});
	servers.push(server);
	await new Promise<void>((listening) =>
		server.listen(join(runtime, "mycelium", "work.sock"), listening),
	);
	return { MYCELIUM_REALM: "work", XDG_RUNTIME_DIR: runtime };
}

/**
 * Close every node a test started, and forget what they were asked. A
 * session given one as its worker machine's door keeps a line open to
 * it, which a node closing hangs up on rather than waits out.
 */
export async function closeNodes(): Promise<void> {
	for (const client of clients) client.destroy();
	clients = [];
	await Promise.all(
		servers.map((server) => new Promise((done) => server.close(done))),
	);
	servers = [];
	nodeAsked.length = 0;
}
