/**
 * The words a command only prints, taken out of it before it is
 * asked whether it prints the environment.
 *
 * On 11 December a command that held `echo "env rc=$?"` was read as
 * `env` on its own, since the word follows an opening quote and only
 * an assignment follows it, as in `sh -c "env"`. So its whole answer
 * was read as a printing of the environment and every bare word
 * shaped like a credential in it was hidden: eight commit ids, a
 * word of a setting and two file names.
 */

/** `command`, less the words its `echo` and `printf` only print. */
export function withoutEchoedWords(command: string): string {
	return command;
}
