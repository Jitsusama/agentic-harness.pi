/**
 * The machine a job's run was handed to, as what handed it over says.
 *
 * The queue believes ahead that a job's whole run goes elsewhere
 * (send.ts), from the command's words and where a kind of work would be
 * placed then, and so holds none of this machine's CPU for it. Whether
 * it went, and to which machine, only the program that hands the run
 * over knows, as it does so: a placement can change between the asking
 * and the run, and a sender may keep a run here. Cadence's count of
 * heavy runs read each step's words again to guess it (5 December).
 *
 * So each job's work is told a file of its own, in the variable
 * {@link SENT_VARIABLE}, and a sender writes the machine's name there
 * as it hands the run over. The queue reads it as the job is given up
 * and keeps it in the job's outcome (outcome.ts) beside what it
 * believed, reading no words of the command for it. A job's work could
 * write any name there: it is the work's own word, as its exit status
 * is.
 */

/**
 * Where a job's run went, as its outcome keeps it. Outcomes an older
 * harness wrote have neither, and the outcome's `v` stays 1, so the
 * sessions still on one go on reading the lines a newer one writes.
 */
export interface Handed {
	/**
	 * The machine its run was handed to, as what handed it over said, or
	 * null where nothing said so: it ran here, or its sender doesn't say
	 * yet, which {@link believedSent} tells apart.
	 */
	readonly sent: string | null;
	/**
	 * The queue believed ahead that its whole run would go elsewhere
	 * (job.ts's `sent`). A belief, never what happened: true beside a
	 * null {@link sent} is a run that may have run here, whose sender
	 * said nothing.
	 */
	readonly believedSent: boolean;
}

/** Where `job`'s run went, `sent` being what its sender's file named. */
export function handedOf(
	job: { readonly sent?: true },
	sent: string | null,
): Handed {
	return { sent, believedSent: job.sent === true };
}

/** The variable naming the file a sender writes the machine's name in. */
export const SENT_VARIABLE = "PI_QUEUE_SENT";

/**
 * One machine's name: letters, digits, dots, dashes and underscores,
 * from a letter or digit, at most as long as a host's name may be.
 */
const ONE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,252}$/;

/**
 * The machine `said`, the words of a job's file, names: the one name it
 * holds, or none where it holds nothing or anything else, so a file cut
 * short or written by something else reads as nothing said rather than
 * as a machine.
 */
export function sentTo(said: string): string | null {
	const name = said.trim();
	return ONE_NAME.test(name) ? name : null;
}
