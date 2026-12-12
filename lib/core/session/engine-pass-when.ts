/**
 * When a pass over the host engine's folders may run. Not yet
 * written: this names what its cases call, and holds every pass.
 */

/** The links a switch of the machine, or an install laid on it, puts in place. */
export const SWITCH_LINKS: readonly string[] = [];

/** What a pass is weighed against. */
export interface PassMoment {
	/** When the sweep the pass rides in began. */
	readonly began: number;
	/** The moment the pass would begin. */
	readonly now: number;
	/** Whether the person's own word says they are away. */
	readonly away: boolean;
	/** The act the machine has armed, in words, where there is one. */
	readonly armed?: string | undefined;
	/** When the machine last switched or took an install, where a link says. */
	readonly switched?: number | undefined;
}

/** Why no pass runs at this moment; not yet written. */
export function whyNoEnginePass(moment: PassMoment): string | undefined {
	void moment;
	return "not yet written";
}

/** When the newest of `links` was put in place; not yet written. */
export function lastSwitched(links: readonly string[]): number | undefined {
	void links;
	return undefined;
}
