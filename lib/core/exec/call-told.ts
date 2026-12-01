/**
 * Who hears what a command run for a call says of its waits.
 *
 * A command that waits its turn can stand quiet for half an hour, and a
 * tool call waiting on it reads as hung: on 20 November pushes of World
 * waited at the push gate with nothing said until they failed. The exec
 * that runs them is built once, long before any call, so the call's
 * listener can't reach it by argument; it travels with the call instead,
 * as the call's signal does (`call-signal.ts`), and `spawnExec` tells it
 * as a wait starts and ends.
 *
 * Kept on a global symbol for the same reason as the call's signal: two
 * copies of this library in one process are two stores that never see
 * each other.
 */

import { AsyncLocalStorage } from "node:async_hooks";

/** What a call is told: a line saying what a command waits on now. */
export type Told = (words: string) => void;

/** Where every copy of this module finds the one store. */
const STORE_KEY = Symbol.for("agentic-harness.core/exec/call-told");

/** Where every copy of this module keeps its store. */
interface Holder {
	[STORE_KEY]?: AsyncLocalStorage<Told>;
}

/** The process's one holder, shared by every copy of this module. */
const holder = globalThis as Holder;

/** The store, made by whichever copy of this module asked first. */
function store(): AsyncLocalStorage<Told> {
	holder[STORE_KEY] ??= new AsyncLocalStorage();
	return holder[STORE_KEY];
}

/**
 * Run `fn` with `told` hearing what every command it starts, and every
 * command started by anything it awaits, says of its waits.
 */
export function withCallTold<T>(told: Told, fn: () => T): T {
	return store().run(told, fn);
}

/** Who hears the waits of the call this code runs for, if anyone. */
export function callTold(): Told | undefined {
	return store().getStore();
}
