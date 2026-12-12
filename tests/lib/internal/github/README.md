# GitHub Library Tests

The tests of `lib/internal/github`, which holds what the harness
needs of GitHub that no provider owns.

- `graphql-file.test.ts`: a GraphQL document kept in a file of its
  own is read whole, as written, and a missing one throws rather
  than send nothing.

The library's other two modules, the edit of an attribution and
the files a body is written to, have no test here: the tests of
the extensions that use them hold them.
