/**
 * One sealed screen host a whole test file shares: sealed and started
 * before its cases, with viewers attached to it through its socket, and
 * every viewer, the host and the seal gone after them. A run without a
 * host's pi starts nothing, as its cases skip.
 */

import { afterAll, beforeAll } from "vitest";
import { type Folders, folders } from "./folders.ts";
import { type ScreenHost, startScreenHost } from "./screen-host.ts";
import { type Seal, seal } from "./seal.ts";
import { type Abilities, attach, type Viewer } from "./viewer.ts";

/** A viewer's rows, unless the file or the viewer asks for others. */
const ROWS = 30;
/** A viewer's columns, unless the file or the viewer asks for others. */
const COLUMNS = 100;

/** How a file's screen host is started and its viewers drawn. */
export interface ScreenSuiteOptions {
	/** A viewer's rows, unless it asks for others. */
	readonly rows?: number;
	/** A viewer's columns, unless it asks for others. */
	readonly columns?: number;
	/** How long starting, or ending, the host may take. */
	readonly caseMs: number;
	/** What to lay into the seal before the host starts. */
	readonly before?: (sealed: Seal) => void | Promise<void>;
}

/** The file's host, its folders and seal, and a way to attach to it. */
export interface ScreenSuite {
	/** The host, once its file's cases start. */
	readonly host: ScreenHost;
	/** Working folders under the seal, judged by its trust store. */
	readonly work: Folders;
	/** The seal the host runs under. */
	readonly sealed: Seal;
	/** Attach a viewer to a conversation, left when the file's cases end. */
	viewer(
		sessionId: string,
		rows?: number,
		columns?: number,
		abilities?: Abilities,
	): Promise<Viewer>;
}

/**
 * Seal and start a screen host on the pi at `packageDir` before the
 * file's cases, and end it after them. Call it at the top of a test file.
 */
export function screenSuite(
	packageDir: string | undefined,
	options: ScreenSuiteOptions,
): ScreenSuite {
	let sealed: Seal | undefined;
	let started: ScreenHost | undefined;
	let working: Folders | undefined;
	const viewers: Viewer[] = [];

	beforeAll(async () => {
		if (!packageDir) return;
		sealed = await seal();
		working = folders(sealed);
		await options.before?.(sealed);
		started = await startScreenHost(sealed, packageDir);
	}, options.caseMs);
	afterAll(async () => {
		for (const on of viewers) await on.leave();
		await started?.stop();
		await sealed?.dispose();
	}, options.caseMs);

	const host = (): ScreenHost => {
		if (!started) throw new Error("the screen host hasn't started");
		return started;
	};
	const work = (): Folders => {
		if (!working) throw new Error("the seal hasn't been made");
		return working;
	};

	return {
		host: {
			get path() {
				return host().path;
			},
			open: (cwd, first) => host().open(cwd, first),
			list: () => host().list(),
			close: (sessionId, by) => host().close(sessionId, by),
			release: (sessionId, by) => host().release(sessionId, by),
			idle: (sessionId, ms) => host().idle(sessionId, ms),
			gone: (sessionId, ms) => host().gone(sessionId, ms),
			parked: (sessionId, ms) => host().parked(sessionId, ms),
			weigh: () => host().weigh(),
			stop: () => host().stop(),
			restart: () => host().restart(),
			errors: () => host().errors(),
		},
		work: {
			trusted: () => work().trusted(),
			untrusted: () => work().untrusted(),
			store: () => work().store(),
			allowCode: (cwd) => work().allowCode(cwd),
		},
		get sealed() {
			if (!sealed) throw new Error("the seal hasn't been made");
			return sealed;
		},
		viewer: async (
			sessionId,
			rows = options.rows ?? ROWS,
			columns = options.columns ?? COLUMNS,
			abilities = {},
		) => {
			const attached = await attach(
				host().path,
				sessionId,
				rows,
				columns,
				abilities,
			);
			viewers.push(attached);
			return attached;
		},
	};
}
