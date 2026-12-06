/**
 * A session on another machine has a fetching program send to the
 * address its command shows, and no other: curl is given no list or
 * range to make addresses of and no file's name to add to one, no
 * program a tab to take out of one or a space off its end, and curl
 * no data it joins into a name the command doesn't hold (the rounds
 * on #2808 and HBZALA's measures on curl 8.23), httpie no word after its
 * address that reads as the address does (measured on httpie 3.2.4),
 * and wget no name before its host that holds a line's end (measured
 * on wget 1.25.0).
 */

import { describe, expect, it } from "vitest";
import { notAsked } from "../../../../lib/internal/secrets/room-ask-programs.ts";

const RESOURCES = "https://cloudresourcemanager.googleapis.com/v3";
const FOLDER = `${RESOURCES}/folders/9`;
const NETRC = ["--max-redirect=0", "--no-netrc"];

describe("the address a room's fetching program sends to", () => {
	// curl makes one address of {folders} and of fold{e}rs, and
	// several of {a,b} and [1-3], so the word as written is not what
	// it sends (HBZALA's probe of #2808, measured on curl 8.23): a
	// method asked for, or a name above the project, stands in none
	// of the word's own letters.
	it.each([
		[["curl", `${RESOURCES}/projects/dev-x?%24http{Method}=DELETE`]],
		[["curl", `${RESOURCES}/projects/dev-x?%2{4}httpMethod=DELETE`]],
		[["curl", `${RESOURCES}/projects/dev-x{?}%24httpMethod=DELETE`]],
		[["curl", `${FOLDER}?{_method,x}=delete`]],
		[["curl", `${FOLDER}?_metho[d-d]=delete`]],
		[["curl", "-X", "DELETE", `${RESOURCES}/{folders}/5`]],
		[["curl", "-X", "DELETE", `${RESOURCES}/fold{e}rs/5`]],
		[["curl", "-X", "DELETE", `${RESOURCES}/fold[e-e]rs/5`]],
		[["curl", "-X", "POST", `${RESOURCES}/{organizations}/1:setIamPolicy`]],
		[["curl", "-X", "POST", `${RESOURCES}/{organizations,x}/1:setIamPolicy`]],
		[["curl", "-X", "POST", `${RESOURCES}/organization[r-t]/1:setIamPolicy`]],
		[
			[
				"curl",
				"-X",
				"POST",
				`${RESOURCES}/organizations/1{:getIamPolicy,:setIamPolicy}`,
			],
		],
		[
			[
				"curl",
				"-X",
				"PUT",
				"https://www.googleapis.com/{admin}/directory/v1/users",
			],
		],
		[["curl", "-X", "POST", "--url", `${RESOURCES}/{folders}/5`]],
		[["curl", "-X", "DELETE", `${RESOURCES}/projects/acme-{prod}`]],
		// A read too, and one that only closes or opens.
		[["curl", "https://example.com/{a,b}/[1-3]"]],
		[["curl", "https://example.com/items/x}"]],
		[["curl", 'https://example.com/q?query=up{job=~"x"}']],
		[["curl", `https://example.com/items/x${"{a,b}".repeat(9)}`]],
	])("refuses %j, whose address curl doesn't send as written", (call) => {
		expect(notAsked(call)?.why).toMatch(
			/^its command gives curl a brace or a bracket in an address \(.*\), which curl may read as a list or a range and send other addresses than the one shown; a room's ask writes each address out, and a brace or a bracket meant as itself by its number \(%7B, %5B\)$/s,
		);
	});

	it.each([
		// Sent as written with --globoff, where the name is none.
		[["curl", "-g", "-X", "DELETE", `${RESOURCES}/{folders}/5`]],
		[["curl", "--globoff", "https://example.com/{a,b}/[1-3]"]],
		[["curl", "-sg", 'https://example.com/q?query=up{job=~"x"}']],
		// No other program makes addresses of a word.
		[["wget", ...NETRC, "--method=POST", `${RESOURCES}/{folders}/5`]],
		[["http", "POST", `${RESOURCES}/{organizations,x}/1`, "--ignore-netrc"]],
		// A file sent to an address that ends in a name.
		[["curl", "-T", "{a,b}.txt", "https://example.com/up/x"]],
		[["curl", "-T", "a.txt", "https://example.com/up/a.txt?x=1"]],
		// A slash past the path, or one escaped, ends in a name to
		// curl (HBZALA's measure).
		[["curl", "-T", "a.txt", "https://example.com/up/x?/"]],
		[["curl", "-T", "a.txt", "https://example.com/up/x#/"]],
		[["curl", "-T", "a.txt", "https://example.com/up/%2f"]],
		[["curl", "-T", "a.txt", "https://example.com/up/x%2F"]],
		[["curl", "-T", "a.txt", "https://example.com/up/.;"]],
		// No file sent, so nothing added: none, or what curl is
		// handed, or wget's -T, which is a time.
		[["curl", "-X", "POST", "https://example.com/up/"]],
		[["curl", "-T", "", "https://example.com/up/"]],
		[["curl", "-T", "-", "https://example.com/up/"]],
		[["curl", "-T", ".", "https://example.com/up/"]],
		[["wget", ...NETRC, "-T", "5", "https://example.com/up/"]],
	])("lets %j by, whose address is sent as written", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});

	// curl adds the name of the file it sends to an address with no
	// name at its end, so a name above can be the file's (the third
	// round on #2808). Given several addresses it sends the file to
	// one of them, so the words say it may.
	it("refuses a file sent where one of two addresses ends in no name", () => {
		const call = ["curl", "-T", "a.txt", "https://example.com/b", `${FOLDER}/`];
		expect(notAsked(call)?.why).toBe(
			`its command has curl send a file to an address with no name at its end (${FOLDER}/), to which curl may add the file's name, an address the command doesn't show; a room's ask writes the address out whole`,
		);
	});

	it.each([
		[["curl", "-X", "POST", "-T", "tagKeys", `${RESOURCES}/`]],
		[["curl", "--upload-file", "a.txt", "https://example.com/up/"]],
		[["curl", "-T", "a.txt", "https://example.com"]],
		[["curl", "-T", "a.txt", "https://example.com/up/?x=1"]],
		[["curl", "-g", "-T", "{a,b}.txt", "https://example.com/up/#top"]],
		// A dot at the path's end, which curl takes out first
		// (HBZALA's measure on curl 8.23).
		[["curl", "-X", "POST", "-T", "tagKeys", `${RESOURCES}/.`]],
		[["curl", "-X", "POST", "-T", "tagKeys", `${RESOURCES}/%2e`]],
		[["curl", "-X", "POST", "-T", "tagKeys", `${RESOURCES}/%2E`]],
		[["curl", "-X", "POST", "-T", "tagKeys", `${RESOURCES}/./.`]],
		[["curl", "-X", "POST", "-T", "tagKeys", `${RESOURCES}/.#f`]],
		[["curl", "-X", "POST", "-T", "tagKeys", `${RESOURCES}/.?`]],
		[["curl", "-T", "a.txt", "https://example.com/."]],
		[["curl", "-T", "tagKeys", `${RESOURCES}/projects/dev-x/.`]],
	])("refuses %j, to whose address curl adds a file's name", (call) => {
		expect(notAsked(call)?.why).toMatch(
			/^its command has curl send a file to an address with no name at its end \(.*\), to which curl may add the file's name, an address the command doesn't show; a room's ask writes the address out whole$/s,
		);
	});

	// xh takes a space off an address's end as it does a tab, so the
	// address sent is not the one read (HBZALA's measure on #2808).
	it.each([
		[["xh", "post"], `${RESOURCES}/folders `, ["--ignore-netrc"]],
		[["curl", "-X", "POST"], `${FOLDER} `, []],
	])(
		"refuses %j %j, an address that ends in a space",
		(call, address, last) => {
			expect(notAsked([...call, address, ...last])?.why).toBe(
				`its command gives ${call[0]} a space at the end of an address (${address}), which a program may take out before it sends it, so the address sent may not be the one read; a room's ask writes an address with none`,
			);
		},
	);

	// A space at its start makes it no https address, which is said
	// before what a program would send is read.
	it.each([
		[["xh", "post", ` ${RESOURCES}/folders`, "--ignore-netrc"]],
		[["curl", "-X", "POST", ` ${FOLDER}`]],
		[["wget", ...NETRC, " https://example.com/a"]],
		[["http", "GET", " https://example.com/a", "--ignore-netrc"]],
	])("refuses %j, whose address starts with a space, as none", (call) => {
		expect(notAsked(call)?.why).toMatch(
			new RegExp(
				`^its command has ${call[0]} reach  https://.*, and a room's ask reaches only an https address of a host named with a dot, none of them at home, written with its https://$`,
			),
		);
	});

	// The program named https takes an address with no scheme, and a
	// space in its host is what refuses it.
	it("refuses an address of https's that starts with a space, as none", () => {
		const call = ["https", "GET", " example.com/a", "--ignore-netrc"];
		expect(notAsked(call)?.why).toBe(
			"its command has https reach  example.com/a, and a room's ask reaches only an https address of a host named with a dot, none of them at home",
		);
	});

	// What follows a line's end may be sent as a line of its own.
	it("refuses an address that ends in a line's end", () => {
		const address = `${RESOURCES}/folders\n`;
		const call = ["http", "POST", address, "--ignore-netrc"];
		expect(notAsked(call)?.why).toBe(
			`its command gives http a line's end in an address (${address}), and what follows it may be sent as a line of its own, a header the command doesn't name; a room's ask writes an address on one line`,
		);
	});

	// A --json piece right after what --data-urlencode encodes ends
	// a name no reading can make (the fourth round on #2808). The
	// last row is refused for its first --json, as every --json piece
	// after it is.
	it.each([
		[["--data-urlencode", "=_method", "--json", "=delete"]],
		[["--data-urlencode", "=%24httpMethod", "--json", "=DELETE"]],
		[["--data-urlencode", "@name.txt", "--json", "=delete"]],
		[["--data-urlencode", "a=b", "--json", "x", "--json", "=1"]],
	])("refuses curl -G %j, whose --json follows encoded data", (data) => {
		const call = ["curl", "-G", ...data, "https://example.com/x"];
		expect(notAsked(call)?.why).toBe(
			`its command gives curl data for its address that --json adds right after what --data-urlencode encodes (${data[3]}), so the name the two make can't be read and may ask for another method; a room's ask names its method where curl takes one, and asks for no other`,
		);
	});

	it.each([
		// An & stands between them, or nothing is encoded.
		[["--data-urlencode", "a=b", "-d", "c=d", "--json", "e"]],
		[["--json", "a", "--data-urlencode", "b=c"]],
		[["-d", "a=b", "--json", "c"]],
	])("lets curl -G %j by, whose --json follows no encoded data", (data) => {
		const call = ["curl", "-G", ...data, "https://example.com/x"];
		expect(notAsked(call)).toBeUndefined();
	});

	// xh takes a tab out of an address, so two dots written around
	// one are a way up that no rule reads (the third round on #2808).
	it.each([
		[
			[
				"xh",
				"delete",
				`${RESOURCES}/projects/dev-x/.\t./.\t./folders/5`,
				"--ignore-netrc",
			],
		],
		[["xh", "get", `${FOLDER}?_me\tthod=delete`, "--ignore-netrc"]],
		[["http", "GET", "https://example.com/a\tb", "--ignore-netrc"]],
		[["curl", "-X", "POST", `${RESOURCES}/fol\tders/9`]],
		[["wget", ...NETRC, "https://example.com/a\tb"]],
	])("refuses %j, whose address holds a tab", (call) => {
		expect(notAsked(call)?.why).toMatch(
			new RegExp(
				`^its command gives ${call[0]} a tab in an address \\(.*\\), which a program may take out before it sends it, so the address sent may not be the one read; a room's ask writes an address with none$`,
				"s",
			),
		);
	});

	// The program named https takes a word with no scheme for its
	// address, so `Host:a@host.example` is one: a name and a password
	// before the host. Written again after it, the word is a header,
	// and httpie sent `Host: evil.example@real.example.com`. A word
	// is told from the address by its place, not by how it reads.
	it.each([
		[
			"Host:evil.example@real.example.com",
			"its command gives https a Host header (Host:evil.example@real.example.com), so its address doesn't say which server is asked; a room's ask names its server in the address and its headers in the command",
		],
		[
			"X-HTTP-Method-Override:DELETE@real.example.com",
			"its command gives https a header that asks for another method (X-HTTP-Method-Override:DELETE@real.example.com), which a server may go by whatever method is sent; a room's ask names its method where https takes one, and asks for no other",
		],
		[
			"_method==DELETE@real.example.com",
			"its command gives https a word that asks for another method (_method==DELETE@real.example.com), which a server may go by whatever method is sent; a room's ask names its method where https takes one, and asks for no other",
		],
	])("reads %j after an address that reads the same", (word, why) => {
		const call = ["https", "GET", word, word, "--ignore-netrc"];
		expect(notAsked(call)?.why).toBe(why);
		expect(notAsked(["https", word, word, "--ignore-netrc"])?.why).toBe(why);
	});

	it.each([
		// The address alone is no header: it is where the call goes.
		[["https", "GET", "Host:evil.example@real.example.com", "--ignore-netrc"]],
		// A header that names no server and asks for no method.
		[
			[
				"https",
				"GET",
				"accept:a@real.example.com",
				"accept:a@real.example.com",
				"--ignore-netrc",
			],
		],
	])("lets %j by, whose words after the address send none", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});

	// wget reads each %XX of the name before the host as its letter
	// and signs in with it as written where a server asks for a
	// digest: `https://a%0AX-Evil@host/` sent X-Evil at the start of a
	// line of its own. A password is sent as a sum of its letters,
	// and curl sends neither as written.
	it.each([
		["https://a%0AX-Evil%3A%201@example.com/x"],
		["https://a%0dX@example.com/x"],
		["https://a%0aX:pw@example.com/x"],
	])("refuses wget an address whose name holds a line's end: %s", (address) => {
		expect(notAsked(["wget", ...NETRC, address])?.why).toBe(
			`its command gives wget a line's end in the name before an address's host (${address}), which wget sends as written where a server asks it to sign in by a digest, a header the command doesn't name; a room's ask names its server in the address and its headers in the command`,
		);
	});

	it.each([
		[["wget", ...NETRC, "https://a:b%0AX@example.com/x"]],
		[["wget", ...NETRC, "https://a@example.com/x%0Ay"]],
		[["wget", ...NETRC, "--password=a\nX: 1", "https://example.com/x"]],
		[["wget", ...NETRC, "--http-password=a\nX: 1", "https://example.com/x"]],
		[["curl", "https://a%0AX@example.com/x"]],
	])("lets %j by, which sends no line the command doesn't name", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});
});
