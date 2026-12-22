# Compatibility Maintenance Timeline

This page tracks the compatibility status of historical database layouts, theme fields, Agent protocols, and HTTP endpoints in Komari.

## Removed Compatibility Items

### `/api/mjpeg_live` and `load_notifications`

- The `/api/mjpeg_live` endpoint has been removed from the server.
- Legacy `load_notifications` table migrations and endpoints have been removed.

### Agent v2-only

The Agent v1 protocol has been officially retired. The following endpoints have been removed:

- `GET /api/clients/report`
- `POST /api/clients/report`
- `POST /api/clients/uploadBasicInfo`
- `POST /api/clients/task/result`

Agents must use `protocol/v2` and `/api/clients/v2/rpc` for `agent.report`, `agent.basicInfo`, `agent.pingResult`, and `agent.taskResult`.

### Items Removed or Auto-Migrated in `1.7.0`

- **Removed OAuth providers**: `qq` and `CloudflareAccess` have been removed. Built-in providers are now `github` and `generic` (OIDC).
- **Retired `low_resource_mode` setting**: deleted during startup migrations and silently ignored by `admin:editSettings`.
- **Legacy global plaintext `api_key`**: automatically migrated into a hashed row in `api_keys` (`is_legacy: true`, `scopes: ["*"]`) and cleared from the config table on startup.
- **`GET /api/admin/oauth2/bind` changed**: now `POST /api/admin/oauth2/bind` (interactive session + 2FA required; returns JSON `{ auth_url }`).
- **Redacted session listings**: `admin:getSessions` no longer returns raw `session_token` values; sessions are stored as SHA-256 hashes and exposed with opaque `sess_...` IDs.
- **Interactive-only database SQL RPCs**: `admin:dbTables`, `admin:dbQuery`, and `admin:dbExec` now reject all API keys (including `*`), and `admin:dbExec` requires 2FA.

## Remaining Compatibility Items Pending Removal

The following legacy compatibility items are still retained for transition and may be removed in a future cleanup release:

### Legacy Database Migrations

- `0.x` `client_infos` table layout migration.
- `1.0.x` OIDC and message sender configuration migrations.
- `1.1.x` `configs` to `config_items` conversion and legacy Ping Task `all_clients` conversion.
- Legacy monitoring-record tables and timestamp format migrations.

### Legacy `/api/public` Theme Fields

- `record_enabled`
- `record_preserve_time`
- `ping_record_preserve_time`

### Legacy Endpoints Pending Separate Cleanup

- `/api/records/*`
- `/api/clients`
- `/api/recent/:uuid`
