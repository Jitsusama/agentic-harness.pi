import { describe, expect, it } from "vitest";
import {
	sameServer,
	saysWho,
	servedBy,
	servedFrom,
} from "../../../../lib/internal/session/served.ts";

/**
 * The headers a response through the workplace's proxy carries, as one
 * did on 9 November, with ids made up in place of its own.
 */
const PROXIED = {
	"x-shopify-proxy-provider": "anthropic-dev",
	"anthropic-organization-id": "00000000-0000-4000-8000-000000000001",
	"anthropic-workspace-id": "wrkspc_01MadeUpForThisTest0000000",
	"cf-ray": "0123456789abcdef-ORD",
	"content-type": "text/event-stream",
};

describe("who served a response", () => {
	it("is the proxy's backend, the Anthropic account and the edge", () => {
		expect(servedBy(PROXIED)).toEqual({
			backend: "anthropic-dev",
			account:
				"00000000-0000-4000-8000-000000000001/wrkspc_01MadeUpForThisTest0000000",
			edge: "ORD",
		});
	});

	it("is only what a response said, and nothing for one that said none", () => {
		const direct = servedBy({ "anthropic-organization-id": "org-a" });

		expect({
			direct,
			none: servedBy({ "content-type": "text/plain" }),
		}).toEqual({
			direct: { account: "org-a" },
			none: {},
		});
		expect(saysWho(direct), "an account alone says who").toBe(true);
		expect(saysWho({}), "an empty answer says nobody").toBe(false);
	});

	it("is the same server only when every part it names is", () => {
		const one = servedBy(PROXIED);

		expect({
			same: sameServer(servedFrom(JSON.parse(JSON.stringify(one))), one),
			otherEdge: sameServer({ ...one, edge: "IAD" }, one),
			unknown: sameServer(undefined, one),
		}).toEqual({ same: true, otherEdge: false, unknown: false });
	});
});
