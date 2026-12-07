/**
 * The fence pi's file tools are held to in one conversation, judged as
 * the sandbox-file interceptor judges each call, so code that acts on a
 * file in pi's own unfenced process for a conversation (the unread-write
 * guard's copy) asks the same rule first rather than trusting that the
 * interceptor ran before it.
 */

import { homedir } from "node:os";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { sessionKeyOf } from "../../core/session/identity.ts";
import { FENCE } from "../fence/fence.ts";
import { offeredShellEnvironment } from "../shell/environment.ts";
import { SANDBOX_VARIABLE } from "./sandbox.ts";
import { fileToolRefusal } from "./sandbox-files.ts";

/**
 * The environment a conversation's file tools are judged in: pi's own,
 * what the shell offers each command, and the conversation calling as
 * the shell names it to its commands, since pi's own environment names
 * none on a host, or the one it started as after a new session or a
 * resume (on 15 November the write tool refused every tree a session
 * held).
 */
export function sessionFileEnv(ctx: ExtensionContext): NodeJS.ProcessEnv {
	return {
		...process.env,
		...offeredShellEnvironment(),
		PI_SESSION_ID: sessionKeyOf(ctx),
	};
}

/**
 * Why the conversation's fence would refuse its `tool` on `path`, or
 * nothing when it would let it through. Judged with no skill folders,
 * which only ever widen what may be read, so it refuses at least what
 * the interceptor would.
 */
export function sessionFileRefusal(
	tool: "read" | "write",
	path: string,
	ctx: ExtensionContext,
	skills: readonly string[] = [],
): string | undefined {
	return fileToolRefusal(
		{ toolName: tool, input: { path } },
		{ cwd: ctx.cwd, env: sessionFileEnv(ctx), home: homedir(), skills },
	);
}

/**
 * Why the agent fence would refuse a read of `path` in this
 * conversation, whatever sandbox the conversation itself asked, or
 * nothing. A copy pi's own process makes lands where fenced commands
 * read, so what the fence hides (a key, a registry token) must not be
 * copied there by a conversation that runs unfenced.
 */
export function fenceReadRefusal(
	path: string,
	ctx: ExtensionContext,
): string | undefined {
	return fileToolRefusal(
		{ toolName: "read", input: { path } },
		{
			cwd: ctx.cwd,
			env: { ...sessionFileEnv(ctx), [SANDBOX_VARIABLE]: FENCE },
			home: homedir(),
			skills: [],
		},
	);
}
