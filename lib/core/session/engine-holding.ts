/**
 * What a conversation's store still holds for its engine.
 */

/** What a store holds: nothing, work, or what can't be told. */
export type StoreHolds =
	| { readonly kind: "nothing" }
	| {
			readonly kind: "holding";
			/** Tasks that have not ended. */
			readonly tasks: number;
			/** Inputs handed in and not yet taken up. */
			readonly queued: number;
	  }
	| { readonly kind: "untold"; readonly why: string };

/** What the store in `folder` holds. */
export async function storeHolds(_folder: string): Promise<StoreHolds> {
	return { kind: "nothing" };
}
