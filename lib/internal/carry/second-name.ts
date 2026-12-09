/**
 * A file given a second name in its folder and its first taken away,
 * while other calls do the same to it and the word it is moved on may
 * be taken back at any moment.
 *
 * Each call names the file once more for itself, under a name no other
 * call has, and judges and restores by that one alone: no call takes a
 * name away on the strength of another name, which a second call may
 * be removing. A name is taken away by moving it to a name of the
 * call's own and judging what was moved, never by looking and then
 * removing, since another file may have the name by then; one that
 * isn't the file gets the name back. So the file has a name at every
 * moment, and at rest its first or its second. A call killed part-way
 * leaves a name of its own behind, which nothing reads.
 */

import { randomUUID } from "node:crypto";
import { linkSync, lstatSync, renameSync, rmSync } from "node:fs";
import { codeOf } from "./beside-record.ts";

/** Names the file at `from` a second time, as `to`, as a hard link does. */
export type Naming = (from: string, to: string) => void;

/** What setting a file aside under a second name needs. */
export interface SettingAside {
	/** The file's first name. */
	readonly file: string;
	/** The name it is set aside under, in the same folder. */
	readonly aside: string;
	/** Whether the file at a path is the one meant, as it was read. */
	readonly meant: (path: string) => boolean;
	/** Whether the word it is set aside on still stands. */
	readonly said: () => boolean;
	/** A test's: how a file is named again. */
	readonly name?: Naming;
	/** A test's: how the first name, moved to one of the call's own, goes. */
	readonly unname?: (path: string) => void;
}

/**
 * Sets the file aside: named `aside`, in the place of any other file
 * that had that name, and its first name taken away, with the word
 * read between the two and once more after. A word that went by
 * either read leaves the file under its first name and no second,
 * unless another file has the first name by then, which keeps it.
 * Answers whether the file found under the first name was the one
 * meant; one that wasn't is left as it is. Throws where the file is
 * gone, or can't be named.
 */
export function setAsideNamed(setting: SettingAside): boolean {
	const { file, aside, meant, said } = setting;
	const name = setting.name ?? linkSync;
	const own = `${aside}.${randomUUID()}`;
	name(file, own);
	try {
		if (!meant(own)) return false;
		alsoNamed(own, aside, name);
		if (said()) {
			takenAway(file, own, setting.unname ?? rmSync);
			if (said()) return true;
		}
		// Its word went: it has its first name again, and then no second.
		if (named(own, file, name) || sameFile(own, file)) {
			takenAway(aside, own, rmSync);
		}
		return true;
	} finally {
		rmSync(own, { force: true });
	}
}

/**
 * Names the file `own` names also `aside`, in the place of another
 * file that has the name, which it replaces in one step, so a second
 * call doing the same a moment later finds this name and never none.
 */
function alsoNamed(own: string, aside: string, name: Naming): void {
	if (named(own, aside, name) || sameFile(own, aside)) return;
	const next = `${own}.next`;
	name(own, next);
	try {
		renameSync(next, aside);
	} finally {
		// Renamed onto its own other name, it stays; else it is gone by now.
		rmSync(next, { force: true });
	}
}

/**
 * Takes the name `path` away where it names the file `own` names. The
 * name is moved to one of this call's own first, and what was moved is
 * judged: another file that had it by then gets it back, unless a
 * third has it already. A name gone already is none to take.
 */
function takenAway(
	path: string,
	own: string,
	unname: (path: string) => void,
): void {
	const taken = `${own}.taken`;
	try {
		renameSync(path, taken);
	} catch (error) {
		if (codeOf(error) === "ENOENT") return;
		throw error;
	}
	if (sameFile(taken, own)) {
		unname(taken);
		return;
	}
	try {
		linkSync(taken, path);
	} catch (error) {
		// A third has the name already; what can't be named twice, as a
		// folder can't, is moved back instead.
		if (codeOf(error) !== "EEXIST") {
			renameSync(taken, path);
			return;
		}
	}
	rmSync(taken, { force: true });
}

/** Names the file at `from` also `to`, answering whether it did: not where a file has that name. */
function named(from: string, to: string, name: Naming): boolean {
	try {
		name(from, to);
		return true;
	} catch (error) {
		if (codeOf(error) !== "EEXIST") throw error;
		return false;
	}
}

/** Whether `one` and `other` name one file; not where either is gone. */
function sameFile(one: string, other: string): boolean {
	try {
		const first = lstatSync(one, { bigint: true });
		const second = lstatSync(other, { bigint: true });
		return first.ino === second.ino && first.dev === second.dev;
	} catch {
		// One of them is gone: no one file has both names.
		return false;
	}
}
