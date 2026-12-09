/**
 * What `pi-carry --help` says, and whether its words ask for it, read
 * before any of the person's state so its help answers on any machine.
 */

/**
 * What pi-carry exits with when it was asked wrongly: sysexits' usage
 * code, as core.nix's commands give, which its help says and
 * mycelium's settle reads as a pi-carry that can't settle.
 */
export const ASKED_WRONGLY = 64;

/**
 * What `pi-carry begins` exits with where a record of the session lies
 * beneath pi's sessions folder and no one folder can be told for it:
 * sysexits' code for data that can't be used, which a launcher starts
 * on as it always did.
 */
export const NO_BEGINNING = 65;

/** What `pi-carry --help` says, each line within 72 columns. */
export const CARRY_HELP = `pi-carry carries a quest's work from one of the person's machines
to another, as \`mycelium carry\` asks it. A carry, an arrival and a
settling print a JSON line for each thing they do, as every form does
when asked wrongly. Where, fence, begins and takes print a bare answer:
fence says off for a session that runs unfenced, and nothing when
its carry kept no fence. Where and fence say on stderr why they
couldn't. Begins prints nothing, and ends well, where a plain start
reads what there is. Its answer is taken only when it exits 0 and
prints one line that is a whole path.

Usage:
  pi-carry QUEST --to MACHINE
  pi-carry arrive QUEST --from MACHINE --session ID
      [--by ADDRESS --why REASON]
  pi-carry where QUEST --from MACHINE --session ID
  pi-carry fence QUEST --from MACHINE --session ID
  pi-carry settle QUEST --session ID
  pi-carry begins --session ID
  pi-carry takes

Forms:
  --to     carry the sessions no pi runs and the trees no session
           holds into the quest's handover, on the machine it leaves
  arrive   put one session's trees in place and place its file, on
           the machine it goes to; --by and --why tell it who
           carried it and why
  where    print the folder the arrived session starts in
  fence    print what PI_SANDBOX the arrived session starts under
  settle   let go of the trees a confirmed carry left here
  begins   print the folder a start made again begins a session a
           carry brought in, for a room's launcher to enter
  takes    print what this pi-carry's arrival takes here, the line
           a room's declaration holds for machines sessions leave

A value starting with a dash goes in one word, as --why=-h.

It exits 0 when done, 1 when it couldn't do all it was asked, a line
saying why, and ${ASKED_WRONGLY} when asked wrongly. Begins exits ${NO_BEGINNING}, a line
saying why, where a carried session's record leads to no one folder.
`;

/**
 * Whether `words` ask for pi-carry's help, by `--help` or `-h` anywhere
 * before `--`. Its parser refuses a value starting with a dash given as
 * the next word, so no value is lost to help; one given in the same word,
 * as `--why=--help`, is that word and never asks.
 */
export function asksForHelp(words: readonly string[]): boolean {
	for (const word of words) {
		if (word === "--") return false;
		if (word === "--help" || word === "-h") return true;
	}
	return false;
}
