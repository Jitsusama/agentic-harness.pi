/**
 * What a file's look opens, read as text, for a look that crosses to
 * a machine the file is not on: a cloud room's look of a report names
 * a path only the room holds, so the person's launcher had a row with
 * choices and nothing to open (10 December).
 */

/** A file's text as a look carries it, and whether it was cut short. */
export interface LookText {
	readonly text: string;
	readonly cut: boolean;
}

/**
 * The text of the file at `path`, at most `most` characters of it, or
 * nothing where it can't be read as text.
 */
export function lookTextOf(_path: string, _most: number): LookText | undefined {
	return undefined;
}
