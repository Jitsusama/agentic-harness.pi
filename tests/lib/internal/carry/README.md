# Carry Library Tests

The tests of `lib/internal/carry`: a session's work carried away into
its quest's handover, and put in place on the machine it arrives on.
Most run real git in folders of their own.

Many entries because most files hold one module of `lib/internal/carry`
and share its name, and an arrival's longer cases (`arrive-*.test.ts`,
`carry-stage-*.test.ts`, `shared-notes-*.test.ts`) are split by what
they check, so a split here would have to split the library first.

- `support/`: the machines, origins and arrivals these tests share.
