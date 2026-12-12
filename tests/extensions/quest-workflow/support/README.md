# Quest Workflow Test Helpers

What the tests of the quest verbs share: the fresh quests root each test
runs in, with the built-in reference types and no URL fetcher or terminal
driver, and a quest created through the verbs.

`sealed-trees.ts` is what the tests of a quest's trees at its sealing
share: the same fresh root with no tree provider but a case's own, and a
quest that cut a tree by a provider that notes what it is asked.
