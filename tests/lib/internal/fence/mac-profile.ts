/**
 * Reads a sandbox-exec profile as sandbox-exec does, for the tests of
 * pi-fence's run on a Mac.
 */

/** A file rule in a sandbox-exec profile: what it does, to which operations, on which path. */
const RULE =
	/^\((allow|deny) ((?:[a-z-]+\*? )+)\((subpath|literal) "([^"]*)"\)\)$/;

/**
 * The rule that decides `op` on `target` in the profile a Mac's fenced
 * command runs under, as sandbox-exec reads it: the last that names the
 * operation itself, else the last that names every operation of its
 * kind, whatever their order, as macOS 26 showed on 22 November. None
 * means the profile's `(allow default)`.
 */
export function deciding(
	text: string,
	target: string,
	op:
		| "file-read*"
		| "file-read-data"
		| "file-read-xattr"
		| "file-write*"
		| "file-read-metadata"
		| "file-write-unlink",
): string | undefined {
	const lines = (text.split("\nexec ")[1] ?? "").split("\n");
	const onTarget = (kind: string | undefined, path: string) =>
		kind === "literal"
			? target === path
			: target === path || target.startsWith(`${path}/`);
	const naming = (names: (each: string) => boolean) =>
		lines.filter((line) => {
			const [, , ops = "", kind, path = ""] = RULE.exec(line) ?? [];
			return ops.trim().split(" ").some(names) && onTarget(kind, path);
		});
	// file-read* names every read, file-read-metadata included.
	const itself = naming((each) => each === op);
	const every = naming(
		(each) => each.endsWith("*") && op.startsWith(each.slice(0, -1)),
	);
	return itself[itself.length - 1] ?? every[every.length - 1];
}
