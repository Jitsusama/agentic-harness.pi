/**
 * The host sends a budget's key only where the budget listed it, under
 * the variables the host was told and the harness's own, and says when a
 * conversation's budget was laid before budgets listed keys.
 */
import { expect, it } from "vitest";
import {
	budgetKey,
	keyVariablesOf,
	laidKeys,
	unlistedKeys,
} from "../../../host/engine/budget-keys.ts";

/** The key's variables in a host told one of a launcher's. */
const TOLD = keyVariablesOf(["LAUNCHER_KEY"]);

it("puts the key under the variables the host was told, then the harness's own", () => {
	expect(TOLD).toEqual(["LAUNCHER_KEY", "PI_PROXY_API_KEY"]);
	expect(keyVariablesOf(["PI_PROXY_API_KEY", "LAUNCHER_KEY"])).toEqual([
		"LAUNCHER_KEY",
		"PI_PROXY_API_KEY",
	]);
});

it("puts the key under the harness's own variable alone in a host told none", () => {
	expect(keyVariablesOf()).toEqual(["PI_PROXY_API_KEY"]);
	expect(keyVariablesOf([])).toEqual(["PI_PROXY_API_KEY"]);
});

it("takes the keys a budget listed, leaving empty ones out", () => {
	expect(
		laidKeys({
			PI_BUDGET: "team",
			PI_BUDGET_KEYS: "LAUNCHER_KEY,PI_PROXY_API_KEY",
			LAUNCHER_KEY: "team-key",
			PI_PROXY_API_KEY: "",
		}),
	).toEqual({ LAUNCHER_KEY: "team-key" });
});

it("takes none on no budget, or from a budget that listed none", () => {
	expect(
		laidKeys({
			PI_BUDGET_KEYS: "LAUNCHER_KEY",
			LAUNCHER_KEY: "launch-key",
		}),
	).toEqual({});
	expect(
		laidKeys({
			PI_BUDGET: "team",
			LAUNCHER_KEY: "launch-key",
		}),
	).toEqual({});
});

it("takes a budget's gateway key under whichever name it laid it", () => {
	expect(
		budgetKey(
			{
				PI_BUDGET: "team",
				PI_BUDGET_KEYS: "PI_PROXY_API_KEY",
				LAUNCHER_KEY: "launch-key",
				PI_PROXY_API_KEY: "team-key",
			},
			TOLD,
		),
	).toBe("team-key");
	expect(
		budgetKey(
			{
				PI_BUDGET: "team",
				PI_BUDGET_KEYS: "PI_PROXY_AUTH_HEADER",
				PI_PROXY_AUTH_HEADER: "Bearer team-key",
			},
			TOLD,
		),
	).toBeUndefined();
});

it("takes no gateway key a budget laid under a variable the host wasn't told", () => {
	const laid = {
		PI_BUDGET: "team",
		PI_BUDGET_KEYS: "LAUNCHER_KEY",
		LAUNCHER_KEY: "team-key",
	};
	expect(budgetKey(laid, TOLD)).toBe("team-key");
	expect(budgetKey(laid, keyVariablesOf())).toBeUndefined();
});

it("names the keys of a budget laid before budgets listed theirs, and none otherwise", () => {
	expect(
		unlistedKeys(
			{
				PI_BUDGET: "team",
				LAUNCHER_KEY: "team-key",
				PI_PROXY_API_KEY: "team-key",
			},
			TOLD,
		),
	).toEqual(["LAUNCHER_KEY", "PI_PROXY_API_KEY"]);
	// A budget that listed none lays no key, so a launch's is no budget's.
	expect(
		unlistedKeys(
			{
				PI_BUDGET: "keyless",
				PI_BUDGET_KEYS: "",
				LAUNCHER_KEY: "launch-key",
			},
			TOLD,
		),
	).toEqual([]);
	expect(unlistedKeys({ LAUNCHER_KEY: "launch-key" }, TOLD)).toEqual([]);
});
