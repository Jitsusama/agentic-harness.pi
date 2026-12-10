/**
 * The one impure thing a library here needs: running a command.
 *
 * Taking it as a dependency rather than importing pi's own exec keeps every caller
 * testable, and keeps these libraries usable by anything that can run a command.
 *
 * It lived under the review providers until two libraries needed it. Review reaches
 * a backend by running its CLI and work reaches git the same way, so `lib/work`
 * imported the type out of `lib/review/providers`, which said the working layer
 * depended on the reviewing one when the only thing it wanted was the shape of a
 * subprocess. Neither owns this. It sits at the level that matches what it is.
 */

/** What running a command returns. */
export interface ExecResult {
	code: number;
	stdout: string;
	stderr: string;
}

/** Runs a command and returns its result rather than throwing. */
export type Exec = (command: string, args: string[]) => Promise<ExecResult>;

/** What every provider factory takes. */
export interface ProviderDeps {
	exec: Exec;
}

/**
 * Run a command, throwing with the backend's own words when it
 * fails. A CLI's stderr is usually the most useful diagnostic
 * available, so it is preserved rather than replaced.
 *
 * Both streams are kept when both said something, because they carry
 * different halves of the same answer and the useful half was being thrown
 * away. `gh api` writes its own summary to stderr and the server's response
 * body to stdout, so preferring stderr reduced a 422 that named the exact
 * offending field to `gh: Unprocessable Entity (HTTP 422)`. That is a
 * complete sentence about nothing: the field name is what tells you the
 * request was wrong rather than the change.
 */
export async function run(
	exec: Exec,
	command: string,
	args: string[],
	what: string,
): Promise<string> {
	const result = await exec(command, args);
	if (result.code !== 0) {
		throw new Error(`${what} failed: ${failureDetail(result, command)}`);
	}
	return result.stdout;
}

/**
 * How much of a stream to keep in a failure message.
 *
 * An error body is a line or two; a command that fails after writing real
 * output can put a whole diff on stdout, and a message nobody will read to
 * the end is its own kind of silence.
 */
const DETAIL_LIMIT = 2000;

/**
 * What `gh` says on stderr, and all it says, of an answer it could
 * not read as JSON: one with no body, or one cut short.
 */
const UNREAD_ANSWER = "unexpected end of JSON input";

/**
 * What those words mean, said after them on their own line, since
 * some callers keep a failure's first line alone. They name neither
 * the host nor what became of the call, so three merges on 10 December
 * read as this side failing while the host was failing, and none said
 * that a write may have gone through all the same. Most of gh's calls
 * are reads, so the sentence says that only of a call that was to
 * change something.
 */
const UNREAD_ANSWER_MEANS =
	"gh could not read the host's answer, which held nothing or was cut short: that is the host or the way to it failing, not what was asked of it. If this was to change something there, it may have changed it all the same, so read it back before asking again.";

/**
 * As much of both streams as says something, in the order they matter.
 * Only gh's own words on stderr are read for an answer it could not
 * read: on a failure stdout is the host's body, or a diff, and what
 * somebody wrote there is not gh saying so.
 */
function failureDetail(result: ExecResult, command: string): string {
	const heard = result.stderr.trim();
	const unread = command === "gh" && heard.includes(UNREAD_ANSWER);
	const said = [
		unread ? `${heard}. ${UNREAD_ANSWER_MEANS}` : heard,
		result.stdout.trim(),
	]
		.filter((stream) => stream !== "")
		// The same words on both streams read like two problems.
		.filter((stream, at, all) => all.indexOf(stream) === at)
		.map((stream) =>
			stream.length > DETAIL_LIMIT
				? `${stream.slice(0, DETAIL_LIMIT)}\u2026`
				: stream,
		);
	return said.join("\n") || `${command} exited nonzero`;
}
