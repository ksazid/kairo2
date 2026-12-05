# Five migrated PostgreSQL suites

PES CI runs Discovery (VS-03), Campaign (VS-05), Publishing (VS-07),
Instagram media (VS-15), and the Instagram worker adapter (VS-63) with a
disposable PostgreSQL 16 service. The worker suite uses a fixture Meta
transport. It does not publish to Instagram or use real credentials.

Each suite creates its own randomly named database from the empty
template, runs the API SQL migrations in order, and drops only the
database it created. Existing per-test truncation runs exclusively in
that suite's database. Migration errors fail the suite and name the
migration. CI requires the real pgvector extension for migration 0044.

## Local run

Start a dedicated disposable PostgreSQL instance bound to loopback,
with a `kairo_test` superuser and `kairo_test_admin` maintenance database.
For example, the pinned [pgvector image](https://github.com/pgvector/pgvector#docker)
used by CI can be run with:

```sh
docker run --rm --name kairo-fixture-db -p 127.0.0.1:56572:5432 \
  -e POSTGRES_USER=kairo_test -e POSTGRES_DB=kairo_test_admin \
  -e POSTGRES_PASSWORD=local_ci_only pgvector/pgvector:0.8.7-pg16
```

With dependencies installed:

```sh
KAIRO_TEST_PG_ADMIN_URL=postgresql://kairo_test:local_ci_only@127.0.0.1:56572/kairo_test_admin \
KAIRO_TEST_PG_REQUIRE_VECTOR=1 npm run test:postgres-migrated --workspace @kairo/api
```

Without pgvector locally, omit `KAIRO_TEST_PG_REQUIRE_VECTOR`: the
runner logs an explicit skip for optional migration 0044 and runs the
other migrations and all five suites. CI requires the extension and
does not allow that skip. Never use a production URL, shared database,
or local proxy/tunnel to a remote database. The harness will not read
the application URL or the older `TEST_DATABASE_URL` variable.
