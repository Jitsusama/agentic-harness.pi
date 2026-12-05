/**
 * The ways a server may read the words of a secret ask's command,
 * for the production check (room-ask-production.ts): a letter
 * written by its number in an address, and a JSON body's escapes.
 * Each reading stands beside the others and none in another's
 * place, since which one the server takes depends on where the
 * word is sent, which the words alone don't always tell.
 */

import { unescaped } from "./room-ask-held.ts";
import { oneCall } from "./room-ask-plain.ts";

/** A letter as JSON escapes it (`\u002d`), which a server reads in a body. */
const BY_JSON = /\\u([0-9a-f]{4})/gi;

/** A space as JSON escapes one (`\n`, `\t`), whose letter would join a name after it to a longer word. */
const SPACE_BY_JSON = /\\[bfnrt]/g;

/** What a JSON reader takes in one step: a pair of backslashes, a letter by its number, or a space. */
const STEP_OF_JSON = /\\(?:\\|u([0-9a-fA-F]{4})|[bfnrt])/g;

/**
 * `text` as a JSON reader takes it, one step at a time and none
 * twice: a pair of backslashes is one backslash and opens no escape
 * with the letter after it, `\uXXXX` is its letter, and `\n` and
 * its like a space (`a\\ua11ce\u002dprod` is `a\ua11ce-prod`, which
 * a reading of `\ua11c` as one letter loses; the eighth round on
 * #2820).
 */
function asJsonIsRead(text: string): string {
	return text.replaceAll(STEP_OF_JSON, (step, hex?: string) => {
		if (hex !== undefined) {
			return String.fromCharCode(Number.parseInt(hex, 16));
		}
		return step === "\\\\" ? "\\" : " ";
	});
}

/**
 * `word` as a server may read it, each a reading of its own: with
 * each `%XX` as its letter; that with each `\uXXXX` as its letter
 * besides, as a JSON body is read; that with JSON's `\n` and
 * its like as a space (`DROP TABLE\nprod-project` names the project
 * to the server and `nprod-project` to a reader of the words; the
 * sixth round on #2820); and the word, and its first reading, as a
 * JSON reader takes them (`asJsonIsRead`), since a body holds no
 * `%XX` to a server and one read as a letter eats the name's head
 * (`%acme\u002dprod`; the eighth round). Each stands beside the
 * one before and not in its place: a backslash a server keeps
 * (`%5C`) before a name that opens as an escape does is no escape,
 * and read as one the name loses its head (`a%5Ctest-prod`,
 * `a%5Cua11ce-prod`; HBZALA's probe of cf4ae3cd). A body in another
 * dress (XML's `&#45;`, YAML's `\x2d`, base64) is not read.
 */
export function asReadEachWay(word: string): readonly string[] {
	const plain = unescaped(word);
	const lettered = plain.replaceAll(BY_JSON, (_, hex: string) =>
		String.fromCharCode(Number.parseInt(hex, 16)),
	);
	return [
		plain,
		lettered,
		lettered.replaceAll(SPACE_BY_JSON, " "),
		asJsonIsRead(word),
		asJsonIsRead(plain),
	];
}

/** Each way a word is read, by its place in `asReadEachWay`'s answer, so a reading added there is judged here. */
const WAYS = asReadEachWay("").map((_, way) => way);

/**
 * The words of `argv`'s one call as a server may read them, each
 * reading that differs from the words as written and from the
 * readings before it (`asReadEachWay`), or none where they hold no
 * escape. The call's words and not the command's: a shell's line is
 * one word of the command, which the guard reads again as a script,
 * and a letter read from its number there would be the shell's (a
 * `#` after a space ends the line for the guard and not for sh,
 * which never reads a number so; the second round on #2820).
 */
export function asAServerReads(
	argv: readonly string[],
	given: string,
): readonly (readonly string[])[] {
	const words = oneCall(argv, given);
	const each = words.map(asReadEachWay);
	const seen = new Set([JSON.stringify(words)]);
	return WAYS.map((way) => each.map((ways) => ways[way] ?? "")).filter(
		(read) => {
			const key = JSON.stringify(read);
			if (seen.has(key)) return false;
			seen.add(key);
			return true;
		},
	);
}
