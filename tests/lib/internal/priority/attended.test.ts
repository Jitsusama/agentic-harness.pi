import type { ProviderHeaders } from "@earendil-works/pi-ai";
import { describe, expect, it } from "vitest";
import {
	ATTENDED_HEADER,
	sayAttended,
} from "../../../../lib/internal/priority/attended.ts";

describe("the header saying the person waits on a request", () => {
	it("marks a request the person waits on", () => {
		const headers: ProviderHeaders = { authorization: "Bearer k" };
		sayAttended(headers, true);
		expect(headers).toEqual({
			authorization: "Bearer k",
			[ATTENDED_HEADER]: "1",
		});
	});

	it("takes the header off any other, so config can't set it", () => {
		const headers: ProviderHeaders = {
			"X-Pi-Attended": "1",
			[ATTENDED_HEADER]: "1",
			"x-session-id": "s",
		};
		sayAttended(headers, false);
		expect(headers).toEqual({
			"X-Pi-Attended": null,
			[ATTENDED_HEADER]: null,
			"x-session-id": "s",
		});
	});

	it("keeps one copy only when it marks", () => {
		const headers: ProviderHeaders = { "X-PI-ATTENDED": "yes" };
		sayAttended(headers, true);
		expect(headers).toEqual({
			"X-PI-ATTENDED": null,
			[ATTENDED_HEADER]: "1",
		});
	});
});
