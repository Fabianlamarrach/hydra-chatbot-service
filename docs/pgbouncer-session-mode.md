# PgBouncer Session Mode Configuration for RLS

## Why session mode is required

The multi-tenant RLS implementation uses `SET LOCAL app.client_id = ?` (via
`set_config('app.client_id', $1, true)`) to scope each database transaction to a
specific client. `SET LOCAL` is transaction-scoped, meaning it persists only for
the duration of the open transaction.

PgBouncer's default **transaction pooling** mode releases connections back to the
pool after each transaction, discarding all session-level settings. This is
incompatible with `SET LOCAL` because the setting is cleared before it can
influence any queries.

**PgBouncer must be configured in `pool_mode = session`** so that a client
connection maps 1:1 to a server connection for its full lifetime, preserving
transaction-scoped settings.

## pgbouncer.ini

```ini
[databases]
hydra_chatbot = host=your-rds-host port=5432 dbname=hydra_chatbot

[pgbouncer]
pool_mode = session          ; REQUIRED for SET LOCAL / RLS
max_client_conn = 200
default_pool_size = 20
server_idle_timeout = 600
auth_type = scram-sha-256
auth_file = /etc/pgbouncer/userlist.txt
listen_port = 5432
listen_addr = *
```

## Railway / direct connection

If running without PgBouncer (e.g., local dev or direct Railway Postgres
connection), the node-postgres pool works correctly because each `pool.connect()`
call returns a persistent server connection and `SET LOCAL` within `BEGIN...COMMIT`
is naturally transaction-scoped.

## AWS RDS + ECS (Phase 2b)

When the ECS migration is complete, deploy PgBouncer as a sidecar container or a
separate ECS service fronting RDS. Use `pool_mode = session` as above.
