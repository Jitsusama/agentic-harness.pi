/**
 * Which model requests the person waits on, said in a header the model
 * relay reads, so it can send them ahead of the autonomous sessions'.
 *
 * With 16 agents' 350 KB requests in flight, every call shares one
 * upload, and a turn Joel typed waits behind all of them (5FWIUS's step
 * N4 of the network build: answered within the larger of 20% and 200 ms
 * of its time alone). The relay can't tell who set the header, so only
 * the harness may: a copy a provider's or a model's config carries is
 * taken off every request, and the relay strips the header before the
 * origin (OXUW1Y, 1 December).
 */

import type { ProviderHeaders } from "@earendil-works/pi-ai";

/** The header the model relay reads. */
export const ATTENDED_HEADER = "x-pi-attended";

/** Its value on a request the person waits on. */
const ATTENDED = "1";

/**
 * Marks `headers` as a request the person waits on while `attended`, and
 * otherwise takes the header off. Every other copy, in whatever case, is
 * set to null, which pi's header merging reads as removed, so none that
 * config gave a provider or a model reaches the relay. The header's own
 * name goes last, since a merge reads the names in order and a null after
 * the mark would take it off.
 */
export function sayAttended(headers: ProviderHeaders, attended: boolean): void {
	for (const name of Object.keys(headers)) {
		if (name.toLowerCase() === ATTENDED_HEADER) headers[name] = null;
	}
	delete headers[ATTENDED_HEADER];
	headers[ATTENDED_HEADER] = attended ? ATTENDED : null;
}
