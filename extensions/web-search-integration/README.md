# Web Search Extension

Gives the agent the ability to search the web and read web
pages using a headless Chrome browser.

## Tools

**`web_search`**: Searches the web and returns titles, URLs and
snippets. The agent uses this to research best practices, look
up APIs, understand problem domains and so on. DuckDuckGo is the
primary provider; Bing is the fallback when DuckDuckGo returns
nothing or errors.

**`web_read`**: Fetches a URL and captures it as a bundle of
representations written to the caller's private bundle directory: article
markdown (extracted with defuddle), the rendered inner text, the
DOM and bounded screenshot tiles. The tool returns a compact
manifest of file paths plus a short excerpt, so the agent opens
only the representation it needs with `read` (offset/limit for
prose, viewing a screenshot tile as an image) or `grep`, instead
of pulling every representation into context.

Screenshots are captured as fixed-width vertical tiles, each
kept under the model provider's image dimension limit, so a long
page can never produce an image the model rejects. A page taller
than the tile budget is truncated and the manifest says so.

Each conversation's bundles live under the XDG state tree in a
folder named for its session id, with an owner record, so a hosted
conversation's manifest paths still open after its host restarts.
A plain-pi quit with no read under way removes the caller's
bundles. Every other ending keeps them: a reload, a switch, a fork
or a rollover carries a conversation on whose manifests name them,
a read the job host carried on may still be writing them, and a
hosted quit is a host stop that will resume its conversations. Session
start reaps a folder only when its owner is proven gone and, for a
hosted conversation, no host holds it; unknown ownership is kept
rather than guessed from age. The old temp-dir layouts are still
swept.

## Requirements

- Google Chrome installed (or set `CHROME_PATH` env var)
- Dependencies: `puppeteer-core`, `defuddle`, `jsdom`

## How It Works

A headless Chrome instance launches on first use and gets
reused across tool calls, closing itself after five idle minutes
or when the process exits. On plain pi a quit with no read under
way closes it too. In a host it is shared by every
conversation in the process, so one conversation's quit leaves it
running and adds no exit listener of its own. Search tries DuckDuckGo's
HTML interface first and falls back to Bing's; Google blocks
headless browsers, so it is not used. Page reading renders the
full page (including JavaScript) before extracting content.
