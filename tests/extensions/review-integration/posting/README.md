# Posting Tests

The tests of who may post a review in the person's name, which
`../../../../extensions/review-integration/posting.ts` decides and
`asked.ts` and `typed.ts` beside it hear.

- `posts-in-his-name.test.ts`: the list of changes that are the
  person's own, and what a refusal says.
- `posts-across-a-stack.test.ts`: a review of a stack, change by
  change.
- `posts-on-his-typed-word.test.ts`: a draft the tool showed and the
  word they typed after it.
- `posts-a-review-he-said-to-post.test.ts`: a line that says to
  post a review, typed before the run it began wrote and showed one.
- `posts-on-his-own-ask.test.ts`: a typed line that names a change
  and asks for its review.
- `posts-on-a-pointing-line.test.ts`: a typed line that asks for a
  review of what a link leads to.
- `posts-on-a-started-ask.test.ts`: the words a session was started
  with, where its node says the person asked them.
- `posts-on-a-seats-ask.test.ts`: the ask a review seat was started
  with, for each later remark of the seat on the change it named and
  across a start on the seat's own conversation.
- `posts-on-a-kept-ask.test.ts`: a typed ask taken back by the same
  session after pi starts again, and what of it comes back.
- `kept-asks-record.test.ts`: where such an ask is kept, what a
  record must be to be read back, that reading one takes it, and
  that one process alone holds it.
