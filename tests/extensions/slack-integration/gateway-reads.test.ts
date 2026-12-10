/**
 * Which gateway Slack tools read, by their names: a read is never held
 * for the person, at a screen or away, so a name that reads and is
 * taken for a write stops work that asks nothing of them. On
 * 10 December a look-up of a user by id was held for an absent person.
 */

import { describe, expect, it } from "vitest";
import { gatewaySlackWrite } from "../../../extensions/slack-integration/gateway-writes.ts";
import { calls } from "./calls.ts";

describe("which gateway Slack tools read", () => {
	it.each(["slack_get_users_info", "slack_get_channel_info"])(
		"lets %s by, since its name says it gets",
		(tool) => {
			for (const [how, name, input] of calls(tool))
				expect(gatewaySlackWrite(name, input), how).toBeUndefined();
		},
	);

	// Slack has lists that are written to, so a name opening with the
	// word says nothing of whether its tool reads.
	it.each([
		"slack_list_channels",
		"slack_list_add_item",
		"slack_get",
		"slack_list",
		"slack_getaway_post",
		"slack_listen_and_post",
		"slack_set_users_info",
		"slack_delete_list_item",
	])("still counts %s as a write", (tool) => {
		for (const [how, name, input] of calls(tool))
			expect(gatewaySlackWrite(name, input), how).toBe(tool);
	});

	// Its council, three reviewers and the security desk: Slack's own
	// names open so for a get-or-make of a conversation and for the
	// address an upload starts at, so a name that gets and also says it
	// acts is asked about.
	it.each([
		"slack_get_or_create_dm",
		"slack_get_upload_url_external",
		"slack_get_and_post",
		"slack_get_channel_and_join",
		"slack_get_then_delete_message",
	])("still counts %s as a write, since its name says it acts too", (tool) => {
		for (const [how, name, input] of calls(tool))
			expect(gatewaySlackWrite(name, input), how).toBe(tool);
	});
});
