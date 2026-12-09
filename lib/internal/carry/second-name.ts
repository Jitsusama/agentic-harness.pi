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
 * isn't the file gets the name back, and has none for the instant
 * between. So the file itself has a name at every moment, and each
 * call sees, as it ends, that it has its first or its second: another
 * call that read the word otherwise may have taken away the one this
 * call left it. A call killed part-way leaves a name of its own
 * behind, which nothing reads.
 *
 * Only a plain file is named again. Where a link is the last part of
 * a path, naming it again names what it leads to on some systems, so
 * a link put under the first name would have a file anywhere on the
 * disk named in this folder: what stands there is looked at before it
 * is named and what was named is held to be that same file, and a
 * link or a folder moved away with a name is moved back, never named
 * twice. A link put there between the look and the naming still has
 * its file named here, until the next line finds it another's and the
 * call's own name goes. The call's own name lies in the same folder,
 * where a fenced command can put a link over it as well, so it is
 * looked at again before each naming made from it, and one that is
 * no longer the file ends the call with nothing more named: the
 * instant between that look and the naming is all a link has. No
 * look follows those namings, so what such a link led to keeps the
 * name it was given in that instant until a person renames it.
 *
 * The two ways a call ends that a caller tells a person of apart are
 * thrown as their own kinds: the file never given the call's own
 * name, where nothing was named at all, and that name swapped under
 * the call, where the file may be left under its second name alone.
 */

import { randomUUID } from "node:crypto";
import { linkSync, lstatSync, renameSync, rmSync } from "node:fs";
import { codeOf } from "./beside-record.ts";
import { messageOf } from "./message.ts";

/**
 * Thrown where the file couldn't be given the call's own name, as on
 * a disk that names no file twice: nothing was named, and the file
 * stands as it did. It says what the naming said.
 */
export class NeverNamed extends Error {}

/**
 * Thrown where the call's own name for the file came to name
 * something else: nothing more was named from it. Where the first
 * name was taken away by then, the file is left under its second.
 */
export class NameSwapped extends Error {}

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
 * meant; one that wasn't, or what is no plain file, is left as it
 * is. Throws where the file is gone, or can't be named.
 */
export function setAsideNamed(setting: SettingAside): boolean {
	const { file, aside, meant, said } = setting;
	const naming = setting.name ?? linkSync;
	const own = `${aside}.${randomUUID()}`;
	const stood = plainAt(file);
	if (stood === undefined) return false;
	// Whatever is named from the call's own name is the file looked at.
	const name: Naming = (from, to) => {
		if (from === own && !names(own, stood)) throw new NameSwapped(NOT_OWN);
		naming(from, to);
	};
	try {
		naming(file, own);
	} catch (error) {
		throw new NeverNamed(messageOf(error), { cause: error });
	}
	try {
		if (plainAt(own) !== stood || !meant(own)) return false;
		alsoNamed(own, aside, name);
		if (said()) {
			takenAway(file, own, name, setting.unname ?? rmSync);
			if (said()) return keptNamed(own, file, aside, name);
		}
		// Its word went: it has its first name again, and then no second.
		if (named(own, file, name) || sameFile(own, file)) {
			takenAway(aside, own, name, rmSync);
		}
		return keptNamed(own, file, aside, name);
	} finally {
		rmSync(own, { force: true });
	}
}

/** Why a call ends that found another file under its own name for the file. */
const NOT_OWN =
	"the name this call gave the file to move it by no longer names it, so nothing more was named from it";

/** Whether the plain file `stood` is what stands at `path`; not where nothing does. */
function names(path: string, stood: string): boolean {
	try {
		return plainAt(path) === stood;
	} catch {
		// Nothing stands there, so it names no file.
		return false;
	}
}

/**
 * Which plain file stands at `path`, by the disk's own number for it,
 * or nothing where what stands there is a link, a folder or anything
 * else. Throws where nothing stands there.
 */
function plainAt(path: string): string | undefined {
	const found = lstatSync(path, { bigint: true });
	return found.isFile() ? `${found.dev}:${found.ino}` : undefined;
}

/**
 * Sees, as a call ends, that the file `own` names has its first name
 * or its second, and answers true. Two calls that read the word
 * differently, as where it went and was said again between their
 * reads, each take away the name the other left it. It gets its first
 * name again, as before any call, and where another file has that,
 * its second.
 */
function keptNamed(
	own: string,
	file: string,
	aside: string,
	name: Naming,
): true {
	if (sameFile(own, file) || sameFile(own, aside)) return true;
	if (!named(own, file, name)) alsoNamed(own, aside, name);
	return true;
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
 * judged: another file that had it by then gets it back. Where the
 * name has a file again by then, the one moved takes it from this
 * call's own file, which another call gave the name back in between,
 * and makes way for any other, as a done file does for a newer
 * carry's. What is no plain file is moved back, never named twice. A
 * name gone already is none to take.
 */
function takenAway(
	path: string,
	own: string,
	name: Naming,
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
	if (plainAt(taken) === undefined) {
		renameSync(taken, path);
		return;
	}
	try {
		name(taken, path);
	} catch (error) {
		// What a disk won't name twice is moved back; so is one whose
		// name this call's own file has again.
		if (codeOf(error) !== "EEXIST" || sameFile(path, own)) {
			renameSync(taken, path);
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
