import sys
root=sys.argv[1]
g=root+"/core/internal/guardian/"
def rep(s,old,new):
    assert s.count(old)==1, old
    return s.replace(old,new)
e=open(g+"cloud-shell-ends.ts").read()
e=rep(e,"""/**
 * Where the `)` that closes the `(` at `open` is, past nested pairs and
 * quotes; the script's end when none does. With `asBash`, a `$'...'`
 * is a quote that ends where bash ends it; a `$$` starts none.
 */
export function closing(s: string, open: number, asBash = false): number {
	let deep = 0;
	for (let i = open; i < s.length; i++) {""","""/**
 * Where the `)` that closes the `(` at `open` is, past nested pairs and
 * quotes; the script's end when none does. With `asBash`, a `$'...'`
 * is a quote that ends where bash ends it; a `$$` starts none. It is
 * looked for below `until`.
 */
export function closing(
	s: string,
	open: number,
	asBash = false,
	until = s.length,
): number {
	let deep = 0;
	for (let i = open; i < until; i++) {""")
e=rep(e,""" * With `whole`, a `${ command; }` is stepped over as any `${...}`
 * is, which is how far main's walk went.
 */
export function commandsEnd(
	s: string,
	open: number,
	asBash = false,
	whole = false,
): number {
	let deep = 0;
	const cases: number[] = [];
	for (let i = open; i < s.length; i++) {""",""" * With `whole`, a `${ command; }` is stepped over as any `${...}`
 * is, which is how far main's walk went. It is looked for below
 * `until`.
 */
export function commandsEnd(
	s: string,
	open: number,
	asBash = false,
	whole = false,
	until = s.length,
): number {
	let deep = 0;
	const cases: number[] = [];
	for (let i = open; i < until; i++) {""")
e=rep(e,"""/** A `case` or an `esac` that stands as a word of its own. */""","""/**
 * {@link closing}'s end for a reading that ends a bracket where bash
 * may end it sooner ({@link commandsEnd}): the script's end where
 * bash's end comes first, which is all such a reading asks of it. A
 * comment's bracket closes nothing to `closing`, so each bracket of
 * a script of them would be walked to the script's end: here both
 * ends are looked for in stretches, each twice as long as the last,
 * and neither much past the nearer of the two.
 */
export function closingSoon(s: string, open: number, asBash = false): number {
	for (let until = open + 256; until < s.length; until += until - open) {
		const shut = closing(s, open, asBash, until);
		if (shut < s.length) return shut;
		if (commandsEnd(s, open, asBash, false, until) < s.length) return s.length;
	}
	return closing(s, open, asBash);
}

/** A `case` or an `esac` that stands as a word of its own. */""")
open(g+"cloud-shell-ends.ts","w").write(e)
s=open(g+"cloud-shell.ts").read()
s=rep(s,"""		const shut = closing(text, open, this.reading.asBash);
		// Where bash may end it, which a reading more ends it at.""","""		const { asBash, sooner } = this.reading;
		const shut = (sooner ? closingSoon : closing)(text, open, asBash);
		// Where bash may end it, which a reading more ends it at.""")
s=rep(s,"""	closing,
	commandsEnd,""","""	closing,
	closingSoon,
	commandsEnd,""")
open(g+"cloud-shell.ts","w").write(s)
