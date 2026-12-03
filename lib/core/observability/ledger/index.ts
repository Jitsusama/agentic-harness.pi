/**
 * The ledger: a store of billable turns, and what one is.
 *
 * Cost is derived from the logs a harness already writes rather than
 * recorded a second time, so there is exactly one writer of the truth
 * and the ledger can be rebuilt from scratch whenever its shape
 * changes. What sessions on other machines said they took is the one
 * thing it holds that no log here gives again (elsewhere.ts).
 *
 * Reading those logs is not here. A turn is a portable idea; the format
 * it was written in is not, so each harness parses its own and hands
 * over records. This module knows what a turn is and where to keep it.
 */

export {
	type CostDimension,
	type CostSlice,
	type DayElsewhere,
	type ElsewhereDimension,
	type ElsewhereTotal,
	type HeardElsewhere,
	LEDGER_QUERY_ROW_CAP,
	type LedgerReader,
	type LedgerTotal,
	openLedgerReader,
	openTurnStore,
	type TurnStore,
} from "./store.ts";
export type {
	CallScope,
	CompactionFacts,
	DeclarationRecord,
	DroppedCallRecord,
	InnerCallRecord,
	PaybackReplay,
	QueryAnswer,
	RegretReport,
	RepeatedCall,
	SessionRecord,
	ToolCallRecord,
	TurnFacts,
	TurnKind,
	TurnPrecedent,
	TurnRecord,
	VerifierOutcome,
} from "./types.ts";
