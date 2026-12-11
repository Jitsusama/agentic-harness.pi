/**
 * A change the person's typed line asks a review of, as it is handed
 * on with a start and read back by the seat that start made.
 *
 * A session that starts a seat for a review its person typed for
 * hands on which changes that line names (lib/mesh/typed-claim.ts).
 * They cross as plain text, one change each, in one shape both ends
 * hold to: the host its link named, where it named one, then its
 * repository and number as a label says them. Only what
 * `reviewsAskedFor` read out of the line is written, and a seat reads
 * back nothing that isn't in this shape, so no words of the start
 * itself can name a change. A line can name more than the shape
 * takes (a host with a port, a repository with a tilde), and a seat
 * reads back none of a list that holds one thing out of it: so such
 * a change is not handed on, and its review waits for a line typed
 * in the seat's own window, where the others go.
 */

import type { NamedChange } from "./posting.ts";

/** A change as it is handed on: `host repo#12`, or `repo#12` with no host. */
const HANDED =
	/^(?:([a-z0-9][a-z0-9.-]{0,252}) )?([a-z0-9][a-z0-9_./-]{0,200})#(\d{1,12})$/u;

/** `change` as it is handed on with a start; nothing where no seat would read it back. */
export function handedOn(change: NamedChange): string | undefined {
	const name = `${change.repo}#${change.number}`;
	const text = change.host === undefined ? name : `${change.host} ${name}`;
	return HANDED.test(text) ? text : undefined;
}

/**
 * The changes `texts` hand on, each as a typed line would name it;
 * none where any is out of shape, since a list that holds one thing
 * no harness wrote is no harness's list.
 */
export function handedIn(texts: readonly string[]): NamedChange[] {
	const named: NamedChange[] = [];
	for (const text of texts) {
		const [, host, repo, number] = HANDED.exec(text) ?? [];
		if (repo === undefined || number === undefined) return [];
		named.push({ ...(host === undefined ? {} : { host }), repo, number });
	}
	return named;
}
