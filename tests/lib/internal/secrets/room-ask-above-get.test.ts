/**
 * A session on another machine has curl write to no call of Google's
 * for what stands over every project by the data `--get` puts in its
 * address: the address curl sends is the one read, and the same call
 * with its data written after the `?` is refused
 * (room-ask-above-fetch.test.ts). Measured on curl 8.23, which sends
 * `POST /v3/things?parent=organizations/1` for the first row here.
 */

import { describe, expect, it } from "vitest";
import { notAsked } from "../../../../lib/internal/secrets/room-ask-programs.ts";

const ABOVE =
	"would change what stands over every project, production among them";
const READ = "it is read with no method but GET or HEAD and nothing sent";

const RESOURCES = "https://cloudresourcemanager.googleapis.com/v3";
const THINGS = `${RESOURCES}/things`;
const FOLDER = `${RESOURCES}/folders/9`;

/** What a refusal says of a write whose data in `address` names above by `piece`. */
function put(address: string, piece: string): string {
	return `its command has curl send more than a read to ${address} with data put in its address (${piece}) that names what stands over every project, and a write there ${ABOVE}; ${READ}`;
}

/** What a refusal says of a write whose data for the address is read from `file`. */
function unread(file: string): string {
	return `its command has curl send more than a read with data for its address read from a file (${file}), which may name what stands over every project, and a write there ${ABOVE}; a room's ask writes what it sends to Google's calls in the command`;
}

describe("what curl's --get puts in an address above the project", () => {
	it.each([
		[["-d", "parent=organizations/1", "-X", "POST"], "parent=organizations/1"],
		[["--data", "parent=folders/2", "-X", "PATCH"], "parent=folders/2"],
		[["--data-raw", "parent=folders/2", "-X", "PUT"], "parent=folders/2"],
		[
			["--data-binary", "p=billingAccounts/0X", "-X", "DELETE"],
			"p=billingAccounts/0X",
		],
		// curl encodes what follows the =, and Google's call reads
		// each %XX as its letter.
		[
			["--data-urlencode", "parent=organizations/1", "-X", "DELETE"],
			"parent=organizations/1",
		],
		// The name stands in the piece that ends it: curl joins
		// --json's to the piece before with nothing between.
		[
			["-d", "parent=", "--json", "organizations/1", "-X", "POST"],
			"organizations/1",
		],
		[
			["-d", "a=1", "-d", "parent=folders/2", "-d", "b=2", "-X", "POST"],
			"parent=folders/2",
		],
		// A form is sent whatever --get does with the data.
		[["-d", "parent=organizations/1", "-F", "a=b"], "parent=organizations/1"],
	])("refuses a write with %j put in the address", (data, piece) => {
		const call = ["curl", "-G", ...data, THINGS];
		expect(notAsked(call)?.why).toBe(put(THINGS, piece));
	});

	it("joins the data to an address that has a ? with an &", () => {
		const address = `${THINGS}?a=b`;
		const call = [
			"curl",
			"-G",
			"-d",
			"parent=folders/2",
			"-X",
			"POST",
			address,
		];
		expect(notAsked(call)?.why).toBe(put(address, "parent=folders/2"));
	});

	it("says the address itself where it names above without the data", () => {
		const call = ["curl", "-G", "-d", "parent=folders/2", "-X", "POST"];
		expect(notAsked([...call, FOLDER])?.why).toBe(
			`its command has curl send more than a read to ${FOLDER}, and a write there ${ABOVE}; ${READ}`,
		);
	});

	// What a file holds is not in the command, and curl sends it in
	// the address of a write: `parent@f.txt` sent
	// `?parent=organizations%2F1` for a file that held the name.
	it.each([
		[["--data-urlencode", "parent@f.txt", "-X", "POST"], "parent@f.txt"],
		[["--data-urlencode", "@f.txt", "-X", "DELETE"], "@f.txt"],
		[["--data-urlencode", "parent@f.txt", "-F", "a=b"], "parent@f.txt"],
	])(
		"refuses a write with %j read from a file for the address",
		(data, file) => {
			const call = ["curl", "-G", ...data, THINGS];
			expect(notAsked(call)?.why).toBe(unread(file));
		},
	);

	it.each([
		// A read, whatever its data names.
		[["curl", "-G", "-d", "parent=organizations/1", THINGS]],
		[["curl", "-G", "--data-urlencode", "parent@f.txt", THINGS]],
		[["curl", "-G", "-d", "parent=organizations/1", "-X", "GET", THINGS]],
		// A write that names a project, or nothing.
		[["curl", "-G", "-d", "parent=projects/dev-x", "-X", "POST", THINGS]],
		[["curl", "-G", "-d", "q=1", "-X", "POST", `${RESOURCES}/projects/dev-x`]],
		// A word that holds the name is not the name.
		[["curl", "-G", "-d", "parent=myfolders/2", "-X", "POST", THINGS]],
		// After an =, curl reads no file: the @ is sent as written.
		[["curl", "-G", "--data-urlencode", "a=@f.txt", "-X", "POST", THINGS]],
		// Another host's organizations are no part of Google's cloud,
		// and what it is sent from a file is the file's to say.
		[
			[
				"curl",
				"-G",
				"-d",
				"parent=organizations/1",
				"-X",
				"POST",
				"https://api.example.com/v1/things",
			],
		],
		[
			[
				"curl",
				"-G",
				"--data-urlencode",
				"parent@f.txt",
				"-X",
				"POST",
				"https://api.example.com/v1/things",
			],
		],
		// A host that keeps objects names its own by such words.
		[
			[
				"curl",
				"-G",
				"-d",
				"prefix=folders/2",
				"-X",
				"POST",
				"https://storage.googleapis.com/storage/v1/b/x/o",
			],
		],
	])("lets %j by, which writes nothing above every project", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});

	// Under --get curl puts --json's value in the address and sends a
	// GET with no body (measured in either order), so it is the read
	// it looks like. Until 5 December it was counted a write.
	it.each([
		[["curl", "-G", "--json", "x", FOLDER]],
		[["curl", "--json", "x", "--get", FOLDER]],
		[["curl", "-G", "--json", "a=1", "-d", "b=2", FOLDER]],
	])("lets %j by, which --get makes a read", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});

	it.each([
		[["curl", "--json", "x", FOLDER]],
		[["curl", "-G", "--json", "x", "-X", "POST", FOLDER]],
		[["curl", "-G", "--json", "x", "-T", "p.json", FOLDER]],
	])("refuses %j, which --json sends as more than a read", (call) => {
		expect(notAsked(call)?.why).toBe(
			`its command has curl send more than a read to ${FOLDER}, and a write there ${ABOVE}; ${READ}`,
		);
	});
});
