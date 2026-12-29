# Komari API Reference

Komari exposes HTTP, WebSocket, JSON-RPC, and Agent v2 interfaces for integrations and custom tooling.

> HTTP API base URL: `http(s)://<komari-server>`
>
> JSON-RPC endpoint: `GET/POST /api/rpc2`
>
> This page covers HTTP and WebSocket APIs, JSON-RPC, and the Agent v2 protocol.

## Contents

- [1. Quick Start](#_1-quick-start)
- [2. Conventions](#_2-conventions)
- [3. Public API](#_3-public-api)
- [4. Agent API](#_4-agent-api)
- [5. Admin API](#_5-admin-api)
- [6. Setup and Recovery APIs](#_6-setup-and-recovery-apis)
- [7. JSON-RPC Quick Start](#_7-json-rpc-quick-start)
- [8. JSON-RPC Protocol](#_8-json-rpc-protocol)
- [9. Authentication and Permissions](#_9-authentication-and-permissions)
- [10. Error Codes](#_10-error-codes)
- [11. Internal RPC](#_11-internal-rpc)
- [12. Common RPC](#_12-common-rpc)
- [13. Public RPC](#_13-public-rpc)
- [14. Admin RPC](#_14-admin-rpc)
- [15. Agent v2 RPC](#_15-agent-v2-rpc)
- [16. MCP (Streamable HTTP and OAuth 2.1)](#_16-mcp-streamable-http-and-oauth-2-1)

## 1. Quick Start

### 1.1 Base URL

```text
http(s)://<komari-server>
```

### 1.2 Authentication

Admin endpoints under `/api/admin` require administrator authentication.

#### API Key

Send the API key as a Bearer token:

```http
Authorization: Bearer <api-key>
```

```bash
export BASE="http://127.0.0.1:8080"
export KOMARI_API_KEY="<api-key>"

curl -s "$BASE/api/admin/settings/" \
  -H "Authorization: Bearer $KOMARI_API_KEY"
```

::: warning
API key authentication requires Komari 1.0.3 or later.

Starting with `1.7.0`, Komari supports multiple scoped API keys (`kmk_` prefix) with IP/CIDR allowlists, expiration timestamps, and recursive data masking (`data_masking: true` by default). Legacy plaintext `api_key` values are automatically migrated into hashed rows in `api_keys` (`is_legacy: true`, `scopes: ["*"]`) on startup. See [5.13 API Key Management](#_5-13-api-key-management).
:::

#### Session Cookie

Browser clients use the `session_token` cookie returned by `/api/login`. Unless an endpoint specifically handles login, logout, OAuth, or 2FA, examples in this document use API key authentication.

### 1.3 Client Token

Agent endpoints accept a node's Client Token through query parameters:

```text
?token=<client-token>
?Authorization=<client-token>
```

For uncompressed non-GET JSON requests, the token can also be included at the top level of the JSON request body:

```json
{
  "token": "<client-token>"
}
```

::: tip Tip
The `Authorization: Bearer <token>` header is reserved for administrator API Keys and `/api/clients/register` AutoDiscovery keys, not Client Tokens. Pass the Client Token via query parameters when connecting over WebSocket or sending `Content-Encoding: gzip` requests.
:::

## 2. Conventions

### 2.1 Response Envelope

Most REST endpoints return:

```json
{
  "status": "success",
  "message": "",
  "data": {}
}
```

Errors use:

```json
{
  "status": "error",
  "message": "Invalid request"
}
```

Some endpoints use raw or flattened responses:

| Mode | Successful response |
| --- | --- |
| `standard` | `{ "status":"success", "message":"", "data":<result> }` |
| `raw` | The result is returned directly. |
| `flat` | Object fields are promoted to the top level and `status: "success"` is added. |

Streaming, binary, redirect, and custom-auth endpoints do not use this envelope.

### 2.2 HTTP Status Codes

| Status | Meaning |
| --- | --- |
| `200` | Success |
| `302` | Redirect |
| `400` | Invalid request or parameters |
| `401` | Not signed in, invalid identity, or failed 2FA |
| `403` | Permission denied or feature disabled |
| `404` | Resource not found |
| `409` | Resource conflict or operation already running |
| `413` | Upload exceeds the allowed size |
| `429` | Rate limit exceeded |
| `500` | Internal server error |
| `502` | Agent or upstream service error |
| `503` | Agent offline or service unavailable |
| `504` | Request timeout |

### 2.3 Private Sites

When `private_site` is enabled, unauthenticated visitors receive:

```json
{
  "status": "error",
  "message": "Private site is enabled, please login first."
}
```

Whitelisted paths such as `/ping`, `/api/login`, `/api/me`, `/api/public`, `/api/version`, `/api/oauth`, `/api/oauth_callback`, and `/api/recent` remain accessible. `/api/mcp`, `/api/mcp/oauth/`, `/.well-known/oauth-`, and `/.well-known/openid-configuration` are also whitelisted in `PrivateSiteMiddleware` and enforce `mcp_enabled`, interactive user sessions, or Bearer auth themselves. Because `/api/rpc2` passes through the global `PrivateSiteMiddleware`, anonymous callers still need a session or a valid `temp_key` cookie when `private_site` is enabled.

### 2.4 Two-Factor Authentication

These HTTP and RPC endpoints may require administrator 2FA verification:

- `POST /api/admin/task/exec` / `admin:exec` (step-up allowed)
- `admin:getAgentStartupConfig` (step-up allowed)
- `admin:dbExec` (interactive user session only; step-up allowed)
- `POST /api/admin/update/user` when changing a password (**strict**: no step-up, no recovery codes)
- `POST /api/admin/2fa/disable` (**strict**: no step-up; accepts fresh TOTP or a recovery code and revokes other sessions)
- `POST /api/admin/2fa/recovery-codes/regenerate` (step-up allowed)
- `POST /api/admin/oauth2/bind` and `POST /api/admin/oauth2/unbind` (interactive user session only; step-up allowed)
- `POST /api/admin/api-keys`, `POST /api/admin/api-keys/:id/rotate`, and `PATCH /api/admin/api-keys/:id` when changing `scopes` or disabling `data_masking` (interactive user session only; step-up allowed)
- `POST /api/mcp/oauth/decision` when approving authorization (interactive user session only; step-up allowed)
- Creating a new terminal session with `GET /api/admin/client/:uuid/terminal` (step-up allowed)

Additionally, `/api/admin/2fa/*`, `/api/admin/api-keys/*`, `/api/admin/oauth2/*`, and the RPC methods `admin:dbTables`, `admin:dbQuery`, and `admin:dbExec` require an **interactive user session**; API keys (including `*`) are rejected with `403` / `PermissionDenied`.

#### Step-Up Verification Window

Starting with `1.7.0`, verifying a fresh TOTP code (or calling `POST /api/admin/2fa/verify`) grants a **5-minute** step-up window bound to the current `session_token` and client IP. Endpoints marked "step-up allowed" accept this grant without re-prompting. Revoke it early with `DELETE /api/admin/2fa/verify`.

For REST endpoints, Komari reads the 2FA code in this order:

1. The `X-2FA-Code` header
2. The `X-Two-Factor-Code` header
3. The `2fa_code`, `two_factor_code`, or `otp` query parameter
4. `2fa_code`, `two_factor_code`, or `otp` in the JSON body (`POST /api/admin/update/user` reads `2fa_code` from the body directly)

Endpoints that allow single-use recovery codes (login, OAuth 2FA, disabling 2FA) also accept `X-Recovery-Code`, query `recovery_code`, or body `recovery_code`.

When calling sensitive RPC methods via `/api/rpc2`, Komari checks `params` (`2fa_code`, `two_factor_code`, `otp`) first before falling back to headers and query parameters.

For endpoints that allow API key access (`admin:exec`, `admin:getAgentStartupConfig`, new terminal sessions), API keys with the required scope do not need a 2FA code. Accounts without 2FA are also exempt.

> Sliding-window failure rate limits (5 minutes): password login (20/IP, 8/account+IP, 20/account); 2FA verification (5/user, 15/IP); API key auth (30/IP); MCP OAuth access tokens (separate 30/IP bucket). Exceeding a limit returns `429` with `Retry-After`.

### 2.5 Common Types

#### Client

```json
{
  "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d",
  "name": "Tokyo-01",
  "cpu_name": "AMD EPYC 7B13",
  "virtualization": "kvm",
  "arch": "x86_64",
  "cpu_cores": 4,
  "cpu_physical_cores": 2,
  "os": "Ubuntu 24.04",
  "kernel_version": "6.8.0",
  "gpu_name": "",
  "ipv4": "203.0.113.10",
  "ipv6": "",
  "region": "JP",
  "public_remark": "",
  "mem_total": 8589934592,
  "swap_total": 2147483648,
  "disk_total": 107374182400,
  "weight": 0,
  "price": 0,
  "billing_cycle": 30,
  "auto_renewal": false,
  "currency": "USD",
  "expired_at": null,
  "group": "Tokyo",
  "tags": "production;ssd",
  "hidden": false,
  "traffic_limit": 1099511627776,
  "traffic_limit_type": "max"
}
```

#### Record

```json
{
  "client": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d",
  "time": "2026-09-16T08:30:00Z",
  "cpu": 12.5,
  "gpu": 0,
  "ram": 1073741824,
  "ram_total": 8589934592,
  "swap": 0,
  "swap_total": 2147483648,
  "load": 0.42,
  "temp": 45.5,
  "disk": 21474836480,
  "disk_total": 107374182400,
  "net_in": 102400,
  "net_out": 204800,
  "net_total_up": 10737418240,
  "net_total_down": 21474836480,
  "process": 132,
  "connections": 28,
  "connections_udp": 3
}
```

## 3. Public API

### 3.1 Health Check

**Endpoint:** `ANY /ping`

**Authentication:** None.

**Response:** Plain text `pong`.

```bash
curl -s "$BASE/ping"
```

### 3.2 Login

**Endpoint:** `POST /api/login`

**Authentication:** None.

**Request body:**

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `username` | `string` | Yes | Administrator username. |
| `password` | `string` | Yes | Administrator password. |
| `2fa_code` | `string` | No | Required when 2FA is enabled (also accepts a recovery code). |
| `recovery_code` | `string` | No | Single-use recovery code used when `2fa_code` is omitted. |

```bash
curl -s -D - \
  -X POST "$BASE/api/login" \
  -H "Content-Type: application/json" \
  -d '{
    "username": "admin",
    "password": "YourPassword123",
    "2fa_code": "123456"
  }'
```

The response sets `session_token` as an HttpOnly cookie:

```json
{
  "status": "success",
  "message": "",
  "data": {
    "set-cookie": {
      "session_token": "<session-token>"
    }
  }
}
```

Password login returns `403` when disabled.

- When 2FA is enabled and no code is supplied, the endpoint returns `401` with `{ "status": "error", "message": "2FA code is required", "requires_2fa": true }`.
- When a recovery code is consumed successfully, `data` includes `recovery_code_used: true` and `recovery_codes_remaining`.
- TOTP replay protection rejects reusing a code within the same 30-second step.
- Rate-limited requests return `429` with `Retry-After`.

### 3.3 Logout

**Endpoint:** `GET /api/logout`

**Authentication:** Optional.

**Response:** `302` redirect to `/`. The `session_token` cookie is cleared.

```bash
curl -s -D - "$BASE/api/logout"
```

### 3.4 OAuth

**Endpoint:** `GET /api/oauth`

Redirects to the configured OAuth provider and sets a 5-minute single-use `oauth_state` HttpOnly cookie.

> Built-in providers are `github` and `generic` (OIDC). The legacy `qq` and `CloudflareAccess` providers have been removed.

**Endpoint:** `GET /api/oauth_callback`

OAuth callback (constant-time `state` check):

- **Account binding** (initiated via `POST /api/admin/oauth2/bind`): redirects to `/admin/account`.
- **Login without 2FA**: creates a session and redirects to `/admin/dashboard`.
- **Login with 2FA enabled**: sets a 5-minute `oauth_2fa_token` cookie and redirects to `/admin/login?oauth_2fa=1` to complete the second factor via the endpoints below.

#### OAuth Login 2FA Verification

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/oauth/2fa/status` | Returns whether a pending OAuth 2FA challenge exists (`pending`, `username`, `provider`). |
| `POST` | `/api/oauth/2fa` | Submit `{ "2fa_code": "..." }` or `{ "recovery_code": "..." }` to finish sign-in and issue `session_token`. |
| `DELETE` | `/api/oauth/2fa` | Cancel the pending challenge and clear the `oauth_2fa_token` cookie. |

`POST /api/oauth/2fa` enforces TOTP replay protection, recovery-code consumption (`recovery_code_used`, `recovery_codes_remaining`), and `429` + `Retry-After` rate limiting.

### 3.5 Current Identity

**Endpoint:** `GET /api/me`

**Authentication:** Optional (`session_token` cookie only). Returns Guest information when signed out or when called with an API key.

```bash
curl -s "$BASE/api/me"
```

```json
{
  "username": "admin",
  "logged_in": true,
  "uuid": "8b55e7f0-6f9c-4b1a-a5f2-63f09c04bca4",
  "sso_type": "",
  "sso_id": "",
  "2fa_enabled": true,
  "2fa_enabled_at": "2026-12-10T08:00:00Z",
  "step_up_expires_at": "2026-12-22T08:05:00Z"
}
```

`step_up_expires_at` is included only when 2FA is enabled and the current session holds an active step-up grant.

### 3.6 Node Information

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/nodes` | Visible node information. |
| `GET` | `/api/recent/:uuid` | Recent reports for one node. |
| `GET` | `/api/records/load` | Load records. |
| `GET` | `/api/records/ping` | Ping records. |
| `GET` | `/api/task/ping` | Public ping tasks. |

```bash
curl -s "$BASE/api/nodes"
curl -s "$BASE/api/recent/<uuid>"
curl -s "$BASE/api/records/load?uuid=<uuid>&load_type=cpu&hours=6"
curl -s "$BASE/api/records/ping?uuid=<uuid>&hours=4"
curl -s "$BASE/api/task/ping"
```

### 3.7 Public Settings and Version

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/public` | Public site settings. |
| `GET` | `/api/version` | Server version and build hash. |

```bash
curl -s "$BASE/api/public"
curl -s "$BASE/api/version"
```

### 3.8 Live Client WebSocket

**Endpoint:** `GET /api/clients`

Send `get` to retrieve all visible nodes, or `get <uuid>` to retrieve one node.

```js
const ws = new WebSocket(`${location.origin.replace(/^http/, "ws")}/api/clients`);

ws.onopen = () => ws.send("get");
ws.onmessage = (event) => console.log(JSON.parse(event.data));
```

### 3.9 Public Plugin Pages

**Endpoint:** `GET /api/plugin/:short/*filepath`

**Authentication:** None.

Only files declared as public plugin pages and files in the same directory are accessible.

## 4. Agent API

### 4.1 AutoDiscovery Registration

**Endpoint:** `POST /api/clients/register`

**Authentication:** `Authorization: Bearer <auto-discovery-key>`

| Query parameter | Required | Description |
| --- | --- | --- |
| `name` | No | Node name suffix (the server automatically prepends `Auto-`). A random suffix is generated when omitted. |

```bash
curl -s -X POST "$BASE/api/clients/register?name=web-01" \
  -H "Authorization: Bearer $AUTO_DISCOVERY_KEY"
```

### 4.2 Agent v2 HTTP JSON-RPC

**Endpoint:** `POST /api/clients/v2/rpc`

**Authentication:** Client Token.

The body contains one Agent v2 JSON-RPC request. Gzip-compressed request bodies are supported through `Content-Encoding: gzip`. When the RPC call returns an error, this HTTP endpoint responds with `400 Bad Request` and the JSON-RPC error payload.

```bash
curl -s -X POST "$BASE/api/clients/v2/rpc?token=$CLIENT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "method": "agent.pull",
    "params": {
      "capabilities": ["file", "terminal"],
      "ack_event_ids": []
    },
    "id": 1
  }'
```

See [Agent v2 RPC](#_15-agent-v2-rpc) for method details.

### 4.3 Agent v2 WebSocket

**Endpoint:** `GET /api/clients/v2/rpc?token=<client-token>`

The server can push these methods:

- `agent.exec`
- `agent.ping`
- `agent.terminal.request`
- `agent.file`
- `agent.startupConfig`
- `agent.switchVersion`

### 4.4 File Transfer Relay

**Endpoint:** `POST /api/clients/transfer/:id`

**Alias:** `GET /api/clients/transfer/:id`

The server creates a short-lived transfer and includes its ID and token in an `agent.file` event. File bytes are streamed through this endpoint.

```http
X-Komari-Transfer-Token: <transfer-token>
X-Komari-Transfer-ID: <transfer-id>
```

### 4.5 Agent Terminal WebSocket

**Endpoint:** `GET /api/clients/terminal?token=<client-token>&id=<request-id>`

The Agent opens this connection after receiving `agent.terminal.request`.

## 5. Admin API

All endpoints in this section require administrator authentication.

### 5.1 Client Management

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/admin/client/add` | Create a client. |
| `GET` | `/api/admin/client/list` | List clients. |
| `GET` | `/api/admin/client/:uuid` | Get one client. |
| `POST` | `/api/admin/client/:uuid/edit` | Update a client. |
| `POST` | `/api/admin/client/:uuid/remove` | Delete a client. |
| `GET` | `/api/admin/client/:uuid/token` | Read a client token. |
| `POST` | `/api/admin/client/order` | Update client weights. |
| `GET` | `/api/admin/client/:uuid/traffic` | Get traffic cycle configuration, usage, and quota (`?check_agent_config=true` also inspects live Agent `month_rotate`). |
| `POST` | `/api/admin/client/:uuid/traffic/config` | Update traffic mode (`agent` \| `monthly` \| `fixed_days` \| `manual`), `reset_day` (`1`–`31`), `reset_time` (`HH:mm:ss`, default `"00:00:00"`), `interval_days` (`1`–`3660`), `anchor_date` / `anchor_at`, `timezone`, `traffic_limit`, `traffic_limit_type`, and `preserve_current_usage`. |
| `POST` | `/api/admin/client/:uuid/traffic/calibrate` | Calibrate current cycle usage (`target_up`/`target_down`/`target_total`/`delta_up`/`delta_down`, `suppress_alert`, `note`). `target_total` cannot be combined with directional fields, and `target_*` and `delta_*` are mutually exclusive per direction. |
| `POST` | `/api/admin/client/:uuid/traffic/reset` | Reset the current traffic cycle (`note?`). |
| `POST` | `/api/admin/record/clear` | Clear all load records. |
| `POST` | `/api/admin/record/clear/all` | Clear all load and ping records. |

```bash
curl -s "$BASE/api/admin/client/list" \
  -H "Authorization: Bearer $KOMARI_API_KEY"

curl -s -X POST "$BASE/api/admin/client/add" \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"name":"Tokyo-01"}'
```

### 5.2 Remote Tasks

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/admin/task/all` | List tasks and results. |
| `POST` | `/api/admin/task/exec` | Execute a command. |
| `GET` | `/api/admin/task/:task_id` | Get a task. |
| `GET` | `/api/admin/task/:task_id/result` | List task results. |
| `GET` | `/api/admin/task/:task_id/result/:uuid` | Get one result. |
| `GET` | `/api/admin/task/client/:uuid` | List tasks for a client. |

```bash
curl -s -X POST "$BASE/api/admin/task/exec" \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -H "X-2FA-Code: 123456" \
  -H "Content-Type: application/json" \
  -d '{
    "command": "uptime",
    "clients": ["<uuid>"],
    "wait_seconds": 15,
    "max_output_bytes": 65536
  }'
```

Optional synchronous execution parameters (`1.7.0+`): `wait_seconds` (`> 0` waits up to `300`s and returns `offline_clients`, `completed`, `timed_out`, and `results`) and `max_output_bytes` (per-client output truncation limit; `0` means unlimited).

### 5.3 Settings and Providers

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET/POST` | `/api/admin/settings/` | Read or update settings. |
| `GET/POST` | `/api/admin/settings/oidc` | Read or update OIDC providers. |

```bash
curl -s "$BASE/api/admin/settings/" \
  -H "Authorization: Bearer $KOMARI_API_KEY"
```

Notable `1.7.0` settings changes:

| Setting key | Type | Default | Description |
| --- | --- | --- | --- |
| `mcp_enabled` | `boolean` | `false` | Enables `/api/mcp` and the MCP OAuth 2.1 endpoints. |
| `traffic_default_timezone` | `string` | `""` | Default IANA timezone for traffic cycles; empty falls back to server local time. |
| `geo_ip_provider` | `string` | `"ipinfo"` | Accepts `""`, `mmdb`, `ip-api`, `geojs`, `ipinfo`, `ip2location` (optional env `KOMARI_IP2LOCATION_API_KEY`), and `internetdata`. |

The legacy `low_resource_mode` key is retired: startup migrations remove it and `editSettings` silently ignores it.

### 5.4 Sessions, Logs

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/admin/session/get` | List sessions. Since `1.7.0`, sessions are stored as SHA-256 hashes and returned with opaque `sess_...` public IDs (`id` and `session`), never raw tokens. |
| `POST` | `/api/admin/session/remove` | Remove one session (`session` or `id`; accepts `sess_...` or a legacy raw token). |
| `POST` | `/api/admin/session/remove/all` | Remove all sessions. |
| `GET` | `/api/admin/logs` | Read audit logs. |

`/api/admin/logs` query parameters:

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `limit` | `integer` | `100` | Page size. |
| `page` | `integer` | `1` | One-based page number. |
| `msg_type` | `string` | - | Exact message type filter. Requires Komari `1.6.2`. |
| `q` | `string` | - | Fuzzy search over message, IP, and UUID. Requires Komari `1.6.2`. |

A terminal session produces a single audit record: it is written when the session starts and updated in place on reconnect, suspend, and close with duration, reconnect count, and end reason. Filter it with `msg_type=terminal`.

### 5.5 Notifications and Ping Tasks

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/admin/notification/channels` | List registered notification channels (`webhook`, `Javascript`, and plugin channels). |
| `GET` | `/api/admin/notification/channel/configuration?id=` | Read a notification channel schema and saved values. |
| `POST` | `/api/admin/notification/channel/configuration` | Save notification channel configuration (`{ id, data }`). |
| `GET` | `/api/admin/notification/offline` | List offline notifications. |
| `POST` | `/api/admin/notification/offline/edit` | Edit offline notifications. |
| `POST` | `/api/admin/notification/offline/enable` | Enable offline notifications. |
| `POST` | `/api/admin/notification/offline/disable` | Disable offline notifications. |
| `GET` | `/api/admin/ping/` | List ping tasks. |
| `POST` | `/api/admin/ping/add` | Create a ping task. |
| `POST` | `/api/admin/ping/edit` | Edit ping tasks. |
| `POST` | `/api/admin/ping/delete` | Delete ping tasks. |
| `POST` | `/api/admin/ping/order` | Update ping task weights. |

### 5.6 Themes, Markets, and Plugins

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/admin/theme/list` | List themes. |
| `GET` | `/api/admin/theme/set?theme=` | Set the active theme. |
| `POST` | `/api/admin/theme/delete` | Delete a theme. |
| `POST` | `/api/admin/theme/update` | Update a theme. |
| `POST` | `/api/admin/theme/import` | Import or preview a theme. |
| `POST` | `/api/admin/theme/settings?theme=` | Save theme settings. |
| `GET/POST/PUT/DELETE` | `/api/admin/theme/market/sources/:id?` | Manage theme market sources. |
| `GET` | `/api/admin/theme/market/catalog?refresh=` | Read the theme market catalog. |
| `POST` | `/api/admin/theme/market/install` | Install a theme from the market. |
| `GET` | `/api/admin/plugin/list` | List plugins. |
| `POST` | `/api/admin/plugin/enabled` | Enable or disable a plugin. |
| `GET` | `/api/admin/plugin/logs?short=` | Read plugin logs. |
| `POST` | `/api/admin/plugin/delete` | Delete a plugin. |
| `GET/POST` | `/api/admin/plugin/configuration` | Read or save plugin configuration. |
| `GET` | `/api/admin/plugin/:short/*filepath` | Serve admin plugin iframe static files. |
| `GET/POST/PUT/DELETE` | `/api/admin/plugin/market/sources/:id?` | Manage plugin market sources. |
| `GET` | `/api/admin/plugin/market/catalog?refresh=` | Read the plugin market catalog. |
| `POST` | `/api/admin/plugin/market/install` | Install a plugin from the market. |

### 5.7 Archive Upload

Backups, plugins, and themes use the same chunked upload flow:

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/admin/upload/init` | Initialize an upload. |
| `POST` | `/api/admin/upload/chunk` | Upload a chunk. |
| `POST` | `/api/admin/upload/merge` | Merge and finalize the upload. |
| `POST` | `/api/admin/upload/cancel` | Cancel the upload. |
| `GET` | `/api/admin/download/backup` | Download a backup archive (`application/zip`). Restore via `/api/admin/upload/*` with `purpose: "backup"`. |

Use `purpose: "backup"`, `"plugin"`, or `"theme"`. Chunks are 5 MiB except for the final chunk.

```bash
curl -s -X POST "$BASE/api/admin/upload/init" \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "purpose": "plugin",
    "filename": "status-extension.zip",
    "size": 123456
  }'
```

### 5.8 Node Files

File metadata and mutation operations use RPC. File contents use streaming HTTP endpoints.

| Operation | Interface |
| --- | --- |
| List roots | `admin:fileListRoots` |
| List directory | `admin:fileList` |
| Read metadata | `admin:fileStat` |
| Create directory | `admin:fileMkdir` |
| Delete path | `admin:fileDelete` |
| Move or rename | `admin:fileMove` |
| Copy | `admin:fileCopy` |
| Change mode | `admin:fileChmod` |
| Change owner or group | `admin:fileChown` |
| Search paths or contents | `admin:fileSearch` |
| Read bounded file contents | `admin:fileRead` (default `64 KiB`, max `1 MiB`, negative `offset` tails EOF, `utf8` \| `base64`) |
| Write a small file | `admin:fileWrite` (max `4 MiB`, `utf8` \| `base64`) |
| Create a temporary transfer token | `admin:fileCreateTransferToken` (`action`: `download` \| `upload`, `ttl_seconds`: `10..86400`, default `1800`) |
| Upload content | `POST /api/admin/client/:uuid/file/upload` |
| Download content | `GET/HEAD /api/admin/client/:uuid/file/download` |
| Create preview / transfer token | `GET /api/admin/client/:uuid/file/preview-token?path=&action=&ttl_seconds=` (default `expires_in: 1800`, returns `token`, `action`, `expires_in`, `expires_at`) |
| Tokenized file download | `GET/HEAD /api/preview/client/:uuid/file/download?preview_token=<token>&filename=<ascii-name>` |
| Tokenized file upload | `POST/PUT /api/preview/client/:uuid/file/upload?preview_token=<token>&operation=init\|chunk\|merge\|cancel\|direct` (chunked `POST` or direct `PUT`, max `8 GiB`) |

### 5.9 Terminal

**Endpoint:** `GET /api/admin/client/:uuid/terminal`

**Protocol:** WebSocket.

Creating a new terminal session requires 2FA (step-up allowed; API keys with `terminal:access` are exempt). Optional query parameters (`1.7.0+`): `client_id` (browser instance ID for multi-tab takeover and close cleanup), `shell_integration` (default `true`; pass `0`/`false`/`no`/`off` to disable), and `keepalive_seconds` / `retention_seconds` (disconnect retention in seconds, default **`1800`** / 30 min, clamped to `10..86400`).

Reconnecting with the existing `request_id` is authorized against the original session owner and does not require a new 2FA code.

See [Terminal Reconnection](#_15-6-terminal-frames) for the frame protocol and reconnection flow.

The first text frame of a new session is an `assigned` control message:

```json
{
  "type": "assigned",
  "request_id": "0e9f95c9f7f34b27a0ec85a818fec2b3"
}
```

:::warning
Since Komari `1.6.2` the first message is an `assigned` control frame instead of `{ "request_id": "..." }`. Dispatch on `type` and ignore unknown types to stay compatible with both formats.
:::

Reconnecting with a `request_id` that another browser already holds is answered with a `terminate` frame followed by a close, rather than an error; non-WebSocket probe requests get `409 Terminal session is already attached` instead. Pass the same `client_id` query parameter on creation and reconnect to let multiple tabs take over the same session.

Within the retention window, sessions can be listed and terminated through [Terminal Session Recovery and Headless PTY](#_14-10-terminal-session-recovery-and-headless-pty).

### 5.10 2FA and OAuth

::: warning
All `/api/admin/2fa/*` and `/api/admin/oauth2/*` endpoints require an **interactive user session**; API key requests return `403`.
:::

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/admin/2fa/status` | Get 2FA status, timestamps, recovery-code counts, and `step_up_expires_at`. |
| `POST` | `/api/admin/2fa/setup` | Start setup (10-min TTL); returns `setup_token`, `secret`, `manual_key`, `otpauth_url`, and `qr_code` data URL. |
| `GET` | `/api/admin/2fa/generate` | Legacy endpoint: returns a QR PNG and sets a 30-min `2fa_secret` cookie. |
| `POST` | `/api/admin/2fa/enable` | Confirm setup with `{ setup_token, code }` (or legacy cookie + `?code=`); returns 10 single-use `recovery_codes` and grants step-up. |
| `POST` | `/api/admin/2fa/verify` | Grant a 5-minute step-up window (`code`, `2fa_code`, or `X-2FA-Code`). |
| `DELETE` | `/api/admin/2fa/verify` | Revoke the current session's step-up window. |
| `POST` | `/api/admin/2fa/recovery-codes/regenerate` | Regenerate 10 single-use recovery codes (requires 2FA; step-up allowed). |
| `POST` | `/api/admin/2fa/disable` | Disable 2FA (**strict**: fresh TOTP or recovery code only, no step-up); clears recovery codes and revokes other sessions. |
| `POST` | `/api/admin/oauth2/bind` | Requires 2FA (step-up allowed). Registers a 5-min binding intent and returns JSON `{ "auth_url": "..." }`. |
| `POST` | `/api/admin/oauth2/unbind` | Requires 2FA (step-up allowed). Unbinds the external account. |

### 5.11 User, GeoIP, and Favicon

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/admin/update/user` | Update the administrator account. |
| `POST` | `/api/admin/update/mmdb` | Update the GeoIP database. |
| `GET` | `/api/admin/test/geoip?ip=` | Test GeoIP lookup (defaults to caller IP). |
| `POST` | `/api/admin/test/sendMessage` | Send a test notification. |
| `PUT` | `/api/admin/update/favicon` | Upload a favicon. |
| `POST` | `/api/admin/update/favicon` | Delete the favicon. |

### 5.12 Database and Diagnostics

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/admin/database/size` | Read database storage usage. |
| `POST` | `/api/admin/database/vacuum` | Reclaim database space. |
| `GET` | `/api/admin/pprof/summary` | Read runtime profile metadata. |
| `GET` | `/api/admin/pprof/profile?seconds=` | Download a CPU profile. |
| `GET` | `/api/admin/pprof/trace?seconds=` | Download an execution trace. |
| `GET` | `/api/admin/pprof/:profile` | Download a runtime profile. |

Runtime profiles accept `?format=text` for a text preview. When text output exceeds the `256 KiB` capture limit, Komari returns `200 text/plain` with a bounded summary (up to `64 KiB` / `30` complete stack blocks) and headers `X-Pprof-Truncated: true` and `X-Pprof-Preview-Mode: summary` instead of `413`. CPU profiles and traces are always binary (`seconds=1..30`).

### 5.13 API Key Management

::: warning
All `/api/admin/api-keys*` endpoints require an **interactive user session**; API key requests return `403`.
:::

| Method | Endpoint | 2FA | Description |
| --- | --- | --- | --- |
| `GET` | `/api/admin/api-keys` | No | List all API keys and MCP OAuth grants (`source`: `"api_key"` \| `"mcp_oauth"`), plus available `scopes` definitions. |
| `POST` | `/api/admin/api-keys` | Yes (step-up allowed) | Create a scoped API key (`kmk_` prefix; plaintext `secret` returned once). `data_masking` defaults to `true`. |
| `PATCH` | `/api/admin/api-keys/:id` | When changing `scopes` or disabling `data_masking` | Update `name`, `description`, `scopes`, `allowed_ips` (`api_key` only), `data_masking`, `enabled`, or expiration (`expires_in_days`, `expires_at`, `clear_expiration`). |
| `POST` | `/api/admin/api-keys/:id/rotate` | Yes (step-up allowed) | Rotate secret (`api_key` only; MCP OAuth grants must be revoked and re-authorized). |
| `DELETE` | `/api/admin/api-keys/:id` | No | Delete an API key or revoke an MCP OAuth grant. |

See [16. MCP (Streamable HTTP and OAuth 2.1)](#_16-mcp-streamable-http-and-oauth-2-1) for MCP and OAuth 2.1 endpoints.

## 6. Setup and Recovery APIs

These routes are available only in the corresponding restricted startup mode.

### 6.1 Installation

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/install/status` | Read installation state. |
| `POST` | `/api/install/complete` | Create the administrator and save initial settings. |
| `POST` | `/api/install/upload/init` | Initialize backup restore upload. |
| `POST` | `/api/install/upload/chunk` | Upload a restore chunk. |
| `POST` | `/api/install/upload/merge` | Merge and apply the backup. |
| `POST` | `/api/install/upload/cancel` | Cancel the restore upload. |

```bash
curl -s -X POST "$BASE/api/install/complete" \
  -H "Content-Type: application/json" \
  -d '{
    "username": "admin",
    "password": "StrongPassword123",
    "sitename": "Komari",
    "description": "Server status",
    "metric_dsn": "./data/metrics.db"
  }'
```

### 6.2 Database Recovery

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/admin/database-recovery/auth` | Read available login methods. |
| `GET` | `/api/admin/database-recovery/status` | Read recovery state. |
| `POST` | `/api/admin/database-recovery` | Apply a monitoring database DSN. |

```bash
curl -s -X POST "$BASE/api/admin/database-recovery" \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"dsn":"postgresql://user:pass@db:5432/komari"}'
```

### 6.3 Database Migration

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/admin/database-migration/auth` | Read login methods and migration mode. |
| `GET` | `/api/admin/database-migration/status` | Read migration progress. |
| `POST` | `/api/admin/database-migration/start` | Start migration. |
| `POST` | `/api/admin/database-migration/discard` | Discard historical metric data. |

## 7. JSON-RPC Quick Start

### 7.1 Endpoint

```text
http(s)://<komari-server>/api/rpc2
```

### 7.2 Sending a Request

```bash
curl -s "$BASE/api/rpc2" \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "method": "public:getVersion",
    "params": {},
    "id": 1
  }'
```

```json
{
  "jsonrpc": "2.0",
  "result": {
    "version": "1.0.0",
    "hash": "b11ffd3"
  },
  "id": 1
}
```

### 7.3 Session Cookie

Send the session issued by `/api/login` as a cookie:

```bash
curl -s "$BASE/api/rpc2" \
  -H "Cookie: session_token=<session-token>" \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "method": "admin:listClients",
    "id": 1
  }'
```

### 7.4 API Key

```bash
curl -s "$BASE/api/rpc2" \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "method": "admin:getSettings",
    "id": 1
  }'
```

## 8. JSON-RPC Protocol

### 8.1 Request

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `jsonrpc` | `string` | Yes | Must be `"2.0"`. |
| `method` | `string` | Yes | Fully qualified method name. |
| `params` | `object \| array` | No | Named or positional parameters. |
| `id` | `string \| number \| null` | No | Echoed in the response. |

### 8.2 Success Response

```json
{
  "jsonrpc": "2.0",
  "result": {},
  "id": 1
}
```

### 8.3 Error Response

```json
{
  "jsonrpc": "2.0",
  "error": {
    "code": -32602,
    "message": "UUID is required",
    "data": "optional detail"
  },
  "id": 1
}
```

### 8.4 Batch Requests

The POST body may be an array of requests. The response is an array in the same order.

### 8.5 WebSocket

`GET /api/rpc2` upgrades to WebSocket. Each frame contains one request, and the server returns one response per request.

### 8.6 Method Discovery

Use `rpc.methods` to list methods and `rpc.help` to read method metadata.

## 9. Authentication and Permissions

HTTP RPC uses the same identity order as REST:

```text
API Key > session_token cookie > Client Token > anonymous
```

`/api/mcp` additionally accepts MCP OAuth 2.1 Bearer access tokens (`kmo_at_...`), using the same scope and data-masking model with a separate IP failure rate-limit bucket.

### 9.1 Roles

| Role | Level |
| --- | --- |
| `guest` | `0` |
| `client` | `1` |
| `admin` | `2` |

### 9.2 Default ACL, API Key Scopes, and Data Masking

| Pattern | Minimum role |
| --- | --- |
| `common:*` | `guest` |
| `guest:*` | `guest` |
| `rpc.*` | `guest` |
| `rpc:*` | `guest` |
| `public:*` | `guest` |
| `client:*` | `client` |
| `admin:*` | `admin` |
| `*` | `admin` |

`admin:*` methods also enforce API key scopes (unregistered methods fail closed to `*`):

| Scope | Group | Implies | Dangerous |
| --- | --- | --- | --- |
| `nodes:read` | `nodes` | - | No |
| `nodes:write` | `nodes` | `nodes:read` | No |
| `tasks:read` | `tasks` | - | No |
| `tasks:write` | `tasks` | `tasks:read` | No |
| `exec:run` | `operations` | - | Yes |
| `terminal:access` | `operations` | - | Yes |
| `notifications:read` | `notifications` | - | No |
| `notifications:write` | `notifications` | `notifications:read` | No |
| `system:read` | `system` | - | No |
| `system:write` | `system` | `system:read` | Yes |
| `*` | `admin` | All above | Yes |

The following methods are **interactive user session only** (all API keys, including `*`, are denied):

```text
admin:dbTables
admin:dbQuery
admin:dbExec
```

When an API key or MCP OAuth grant has `data_masking: true` (default for new keys and OAuth grants), RPC responses and error messages are recursively redacted (secrets, tokens, passwords, `remark`, `script`, `body`, `headers`, IPs/CIDRs, DSNs, URLs, private keys / `Bearer` / `kmk_` / IP literals in freeform text, and tabular `columns`/`rows` DB results). Only `admin:fileCreateTransferToken` is exempt so it can return the requested short-lived transfer token and URLs.

### 9.3 Private Site Whitelist

Inside the RPC2 dispatcher, the whitelist permits anonymous calls to:

```text
public:getMe
public:getPublicSettings
public:getVersion
```

A valid `temp_key` cookie also allows anonymous `public:*` calls. Note that `/api/rpc2` itself passes through the global `PrivateSiteMiddleware`, so unauthenticated callers without a `temp_key` cookie receive `401` before reaching the dispatcher. `/api/mcp`, `/api/mcp/oauth/`, `/.well-known/oauth-`, and `/.well-known/openid-configuration` are whitelisted globally and validate `mcp_enabled` and credentials in their own handlers.

### 9.4 Sensitive Methods

These methods are sensitive:

```text
admin:exec
admin:getAgentStartupConfig
admin:dbExec
```

Interactive administrators must satisfy 2FA verification (5-minute step-up grant allowed) unless the account has no 2FA enabled. `admin:dbExec` is also restricted to interactive user sessions. API keys with the matching scope are exempt from 2FA on `admin:exec` and `admin:getAgentStartupConfig`. `admin:getAgentStartupConfig` requires Komari `1.6.0` or later and returns the Agent's full startup settings, including credentials.

## 10. Error Codes

| Code | Name | Meaning |
| --- | --- | --- |
| `-32700` | `ParseError` | Invalid JSON. |
| `-32600` | `InvalidRequest` | Invalid JSON-RPC request. |
| `-32601` | `MethodNotFound` | Unknown method. |
| `-32602` | `InvalidParams` | Missing or invalid parameters. |
| `-32603` | `InternalError` | Internal server error. |
| `-32010` | `Cancelled` | Operation cancelled. |
| `-32011` | `DeadlineExceeded` | Operation timed out. |
| `-32021` | `Aborted` | Concurrency or transaction conflict. |
| `-32022` | `OutOfRange` | Index or value out of range. |
| `-32040` | `Unauthenticated` | Authentication required. |
| `-32041` | `PermissionDenied` | Permission denied. |
| `-32044` | `NotFound` | Resource not found. |
| `-32045` | `AlreadyExists` | Resource already exists. |
| `-32050` | `Unimplemented` | Not implemented. |
| `-32051` | `Unavailable` | Dependency unavailable. |
| `-32052` | `DataLoss` | Unrecoverable data loss. |

## 11. Internal RPC

### 11.1 `rpc.ping`

Returns `"pong"`.

### 11.2 `rpc.version`

Returns the JSON-RPC protocol version, `"2.0"`.

### 11.3 `rpc.methods`

Parameters:

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `internal` | `boolean` | `false` | Include `rpc.*` methods. |

### 11.4 `rpc.help`

Parameters:

| Field | Type | Description |
| --- | --- | --- |
| `method` | `string` | Method name. Omit to return all metadata. |

## 12. Common RPC

| Method | Parameters | Result |
| --- | --- | --- |
| `common:getNodes` | `{ uuid? }` | A `Client` or a map keyed by UUID. |
| `common:getNodesLatestStatus` | `{ uuid?, uuids? }` | One status object or a map keyed by UUID. |
| `common:getMe` | None | Current identity. |
| `common:getPublicInfo` | None | Public site information. |
| `common:getVersion` | None | Version and build hash. |
| `common:getNodeRecentStatus` | `{ uuid }` | `{ count, records }`. |
| `common:getRecords` | See below | Load or ping records. |

`common:getRecords` parameters:

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `type` | `string` | `load` | `load` or `ping`. |
| `uuid` | `string` | All clients | Client UUID. |
| `hours` | `integer` | `1` | Lookback window. |
| `start` / `end` | `string` | - | RFC3339 timestamps with a timezone. |
| `load_type` | `string` | - | Load projection. |
| `task_id` | `integer` | `-1` | Ping task ID. |
| `maxCount` | `integer` | `4000` | Maximum points; `-1` disables downsampling. |

## 13. Public RPC

| Method | Parameters | Result |
| --- | --- | --- |
| `public:getMe` | None | Current user or Guest placeholder. |
| `public:getNodesInformation` | None | Visible nodes. |
| `public:getPublicSettings` | None | Public site settings. |
| `public:getVersion` | None | Version and build hash. |
| `public:getClientRecentRecords` | `{ uuid }` | Recent in-memory reports. |
| `public:getRecordsByUUID` | `{ uuid, load_type?, hours? }` | Projected load records. |
| `public:getPingRecords` | `{ uuid?, task_id?, hours? }` | Ping records and task summaries. |
| `public:getPublicPingTasks` | None | Public ping tasks. |
| `public:listMetricDefinitions` | None | Metric definitions. |
| `public:queryMetrics` | Metric query object | Metric series. |
| `public:getPingMetricStats` | Ping metric query object | Aggregated ping statistics. |

For `public:getPingRecords` and `common:getRecords` with `type=ping`, each chart point shows the last probe in its time bucket, including `-1` for failure. The response `count` counts chart points. The `basic_info` and `tasks` summaries use all visible probes before chart sampling.

In `public:getPingMetricStats`, `total` includes failures, `valid` counts successful probes, and `loss` is a percentage. Latency statistics include zero milliseconds and exclude failed probes. Standard deviation spans the full window. P50 and P99 are estimates from the combined distribution. Older compressed data may only yield an estimate of the minimum successful latency.

## 14. Admin RPC

All methods in this section require the `admin` role.

### 14.1 Client Management

| Method | Parameters |
| --- | --- |
| `admin:addClient` | `{ name? }` |
| `admin:editClient` | `{ uuid, ...fields }` |
| `admin:removeClient` | `{ uuid }` |
| `admin:getClient` | `{ uuid }` |
| `admin:listClients` | None |
| `admin:getClientToken` | `{ uuid }` |
| `admin:clearRecords` | None |
| `admin:clearAllRecords` | None |
| `admin:orderClients` | `{ [uuid]: weight }` or `{ order: { [uuid]: weight } }` |
| `admin:getClientTraffic` | `{ uuid, check_agent_config? }` |
| `admin:updateClientTrafficConfig` | `{ uuid, mode, reset_day?, reset_time?, interval_days?, anchor_date?, anchor_at?, timezone?, traffic_limit?, traffic_limit_type?, preserve_current_usage? }` |
| `admin:calibrateClientTraffic` | `{ uuid, target_up?, target_down?, target_total?, delta_up?, delta_down?, suppress_alert?, note? }` |
| `admin:resetClientTrafficCycle` | `{ uuid, note? }` |

### 14.2 Sessions and Settings

| Method | Parameters |
| --- | --- |
| `admin:getSessions` | None (returns `{ current: "sess_...", data: SessionInfo[] }`) |
| `admin:deleteSession` | `{ session \| id }` |
| `admin:deleteAllSessions` | None |
| `admin:getSettings` | None |
| `admin:editSettings` | Partial settings object |

### 14.3 Tasks

| Method | Parameters |
| --- | --- |
| `admin:getTasks` | None |
| `admin:getTaskById` | `{ task_id }` |
| `admin:getTasksByClientId` | `{ uuid }` |
| `admin:getTaskResultsByTaskId` | `{ task_id }` |
| `admin:getSpecificTaskResult` | `{ task_id, uuid }` |
| `admin:exec` | `{ command, clients, wait_seconds?, max_output_bytes?, 2fa_code? }` (sync mode adds `offline_clients`, `completed`, `timed_out`, `results`) |

### 14.4 Ping Tasks

| Method | Parameters |
| --- | --- |
| `admin:addPingTask` | `{ name, target, type, interval, clients?, default_on? }` |
| `admin:deletePingTask` | `{ id: number[] }` |
| `admin:editPingTask` | `{ tasks: PingTask[] }` |
| `admin:getAllPingTasks` | None |
| `admin:orderPingTask` | `{ [id]: weight }` or `{ order: { [id]: weight } }` |

### 14.5 Notifications

| Method | Parameters |
| --- | --- |
| `admin:listNotificationChannels` | None |
| `admin:getNotificationChannelConfiguration` | `{ id }` |
| `admin:setNotificationChannelConfiguration` | `{ id, data }` |
| `admin:listOfflineNotifications` | None |
| `admin:editOfflineNotification` | `OfflineNotification[]` or `{ notifications: [...] }` |
| `admin:enableOfflineNotification` | `string[]` or `{ uuids: string[] }` |
| `admin:disableOfflineNotification` | `string[]` or `{ uuids: string[] }` |
| `admin:sendNotification` | `{ event: EventMessage }` |

### 14.6 Providers

| Method | Parameters |
| --- | --- |
| `admin:getOidcProvider` | `{ provider? }` |
| `admin:setOidcProvider` | `{ name, addition }` |

### 14.7 Database and Maintenance

`admin:dbQuery`, `admin:dbExec`, and `admin:dbTables` are **interactive user session only**. `admin:dbExec` is sensitive (2FA required; step-up allowed). `admin:dbQuery` enforces single-statement read-only SQL (`SELECT`/`WITH`/`EXPLAIN`/`VALUES`/`SHOW`/`DESCRIBE`/`DESC`) over a read-only SQLite pool.

| Method | Parameters |
| --- | --- |
| `admin:getDatabaseSize` | None |
| `admin:vacuumDatabase` | None |
| `admin:dbQuery` | `{ database?, sql, args?, limit? }` |
| `admin:dbExec` | `{ database?, sql, args? }` |
| `admin:dbTables` | `{ database? }` |
| `admin:getLogs` | `{ limit?, page?, msg_type?, q? }` |
| `admin:testGeoip` | `{ ip? }` |
| `admin:testSendMessage` | None |
| `admin:getLastRunVersion` | None |

### 14.8 Plugins and Metrics

| Method | Parameters |
| --- | --- |
| `admin:listPlugins` | None |
| `admin:setPluginEnabled` | `{ short, enabled, approved? }` |
| `admin:getPluginLogs` | `{ short }` |
| `admin:deletePlugin` | `{ short }` |
| `admin:getPluginConfiguration` | `{ short }` |
| `admin:setPluginConfiguration` | `{ short, data }` |
| `admin:listMetricDefinitions` | None |
| `admin:updateMetricDefinition` | `{ name, retention_days }` |
| `admin:getMetricMigrationStatus` | None |
| `admin:startMetricMigration` | `{ source_driver?, source_dsn? }` |
| `admin:cancelMetricMigration` | None |

### 14.9 Node File Operations

| Method | Parameters | Result |
| --- | --- | --- |
| `admin:fileListRoots` | `{ uuid }` | File roots. |
| `admin:fileList` | `{ uuid, path }` | Directory entries. |
| `admin:fileStat` | `{ uuid, path }` | File metadata. |
| `admin:fileMkdir` | `{ uuid, path, mode? }` | `{ created: true }` |
| `admin:fileDelete` | `{ uuid, path }` | `{ deleted: true }` |
| `admin:fileMove` | `{ uuid, source, destination }` | `{ moved: true }` |
| `admin:fileCopy` | `{ uuid, source, destination }` | `{ copied: true }` |
| `admin:fileChmod` | `{ uuid, path, mode }` | `{ mode }` |
| `admin:fileChown` | `{ uuid, path, uid?, gid?, owner?, group? }` | `{ uid, gid }` |
| `admin:fileSearch` | `{ uuid, path, query, content? }` | `{ matches, limited }` |
| `admin:fileRead` | `{ uuid, path, offset?, limit?, encoding? }` | `{ path, offset, bytes_read, total_size, eof, encoding, utf8_valid?, content }` (default `64 KiB`, max `1 MiB`; negative `offset` tails EOF) |
| `admin:fileWrite` | `{ uuid, path, content, encoding? }` | `{ path, bytes_written, encoding }` (max `4 MiB`, `utf8` \| `base64`) |
| `admin:fileCreateTransferToken` | `{ uuid, path, action?, ttl_seconds? }` | `{ token, action, uuid, path, expires_in, expires_at, url, relative_url, max_upload_bytes, recommended_chunk_size, guide }` (default `1800s`, range `10..86400`) |

Example:

```json
{
  "jsonrpc": "2.0",
  "method": "admin:fileList",
  "params": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d",
    "path": "/var/log"
  },
  "id": 1
}
```

File contents use the HTTP upload, download, and preview endpoints described in [Node Files](#_5-8-node-files).

### 14.10 Terminal Session Recovery and Headless PTY

Recovery methods require Komari `1.6.2` or later; headless PTY methods require Komari `1.7.0` or later. Starting with `1.7.0`, disconnected terminal sessions default to a **30-minute** retention window (customizable per session from `10s` to `24h`). Session creation and reconnection are described in [Terminal](#_5-9-terminal).

| Method | Parameters | Result |
| --- | --- | --- |
| `admin:listRecoverableTerminalSessions` | `{ uuid? }` | `RecoverableSession[]` |
| `admin:terminateTerminalSessions` | `{ request_ids?, request_id?, client_id? }` | `{ terminated: string[] }` |

`client_id` lets a browser tab also terminate a half-open session still attached to the same `client_id`.

`RecoverableSession` fields:

| Field | Type | Description |
| --- | --- | --- |
| `request_id` | `string` | Session ID usable for reconnection. |
| `uuid` | `string` | Target node. |
| `agent_connected` | `boolean` | Whether the Agent is still connected; `false` means it is awaiting reconnect. |

```json
{
  "jsonrpc": "2.0",
  "method": "admin:listRecoverableTerminalSessions",
  "params": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d"
  },
  "id": 1
}
```

```json
{
  "jsonrpc": "2.0",
  "method": "admin:terminateTerminalSessions",
  "params": {
    "request_ids": ["0e9f95c9f7f34b27a0ec85a818fec2b3"]
  },
  "id": 1
}
```

Both methods only act on sessions the caller may take over: a regular administrator sees only their own sessions, while an API key sees every session matching `uuid`. Termination is final — the server sends `terminate` to a connected Agent, closes it, and the `request_id` immediately becomes invalid (`404` on reconnect).

#### Headless PTY Methods

Persistent interactive shell sessions for scripts and AI agents (used by the MCP `terminal` tool; requires `terminal:access`):

| Method | Parameters | Result |
| --- | --- | --- |
| `admin:terminalOpen` | `{ uuid, keepalive_seconds?, cols?, rows?, shell_integration?, wait_ready_seconds? }` | `HeadlessSessionSnapshot` |
| `admin:terminalInput` | `{ request_id, input?, append_newline?, ctrl?, cols?, rows?, wait_ms?, idle_ms?, strip_ansi?, keepalive_seconds? }` | `HeadlessReadResult` |
| `admin:terminalRead` | `{ request_id, cursor?, max_bytes?, wait_ms?, idle_ms?, strip_ansi?, keepalive_seconds? }` | `HeadlessReadResult` |
| `admin:terminalClose` | `{ request_id }` | `{ closed, request_id }` |
| `admin:terminalList` | `{ uuid? }` | `{ sessions: HeadlessSessionSnapshot[] }` |

Defaults and limits: `keepalive_seconds` `1800` (`10..86400`), `cols` `120` (`10..500`), `rows` `36`, `shell_integration` `false`, `wait_ready_seconds` `10` (max `30`), ring buffer `2 MiB`, `max_bytes` `65536` (max `524288`), `wait_ms` max `30000`, `idle_ms` `250`, `strip_ansi` `true`. `HeadlessReadResult` also carries the latest `meta` payload when reported by the Agent.

### 14.11 Agent Configuration and Version

Backed by the `agent.startupConfig` and `agent.switchVersion` v2 events described in [Server-to-Agent Events](#_15-3-server-to-agent-events).

Both RPCs have shipped since Komari `1.6.0`, but only take effect with Agent `1.6.20` or later. Older Agents ignore the events, so callers receive `Unavailable` or a timeout.

| Method | Parameters | Result |
| --- | --- | --- |
| `admin:getAgentStartupConfig` | `{ uuid }` | Flat startup configuration object. |
| `admin:switchAgentVersion` | `{ uuid, version }` | `{ queued: true }` |

`admin:getAgentStartupConfig` returns every effective startup setting of the Agent process, **including credentials and without redaction**. It is a sensitive method and is audit-logged. The server waits at most 20 seconds.

`admin:switchAgentVersion` accepts `latest`, a version line such as `1.6.*`, an exact version, `snapshot`, or a specific `Snapshot-<timestamp>` tag. It is fire-and-forget: `{ queued: true }` only means the event was delivered. Confirm the result by checking the `version` the node reports afterwards. The Agent restarts itself after installing; containerized Agents skip binary self-update.

## 15. Agent v2 RPC

Agent v2 uses:

```text
GET /api/clients/v2/rpc?token=<client-token>
POST /api/clients/v2/rpc?token=<client-token>
```

> Behavior baseline: `komari-monitor/komari-agent` `main` commit `90ce9ce` (`release/prep-1.7.0`; previous release tag is `1.6.20`).
>
> `1.6.20` (fixed 5-minute terminal retention, no `meta` frame or shell integration) and `1.5.10` (also lacks `agent.startupConfig`, `agent.switchVersion`, and terminal control frames) remain supported as noted per section.

### 15.1 Transport

The Agent prefers WebSocket. It sends an `agent.report` notification every reporting interval and a WebSocket Ping every 30 seconds.

If WebSocket cannot be established, the Agent enters POST fallback:

- It POSTs `agent.report` with an `id`.
- It runs `agent.pull` long polling, waiting up to 25 seconds per request.
- Request bodies use gzip unless `--disable-compression` is set.

### 15.2 Agent-to-Server Methods

| Method | Parameters | Result |
| --- | --- | --- |
| `agent.report` | `{ report, ack_event_ids? }` | `{ status, events }` |
| `agent.basicInfo` | `{ info }` | `{ status }` |
| `agent.pingResult` | `{ task_id, ping_type, value, finished_at }` | `{ status }` |
| `agent.taskResult` | `{ task_id, result, exit_code, finished_at }` | `{ status }` |
| `agent.pull` | `{ capabilities?, ack_event_ids?, last_event_id? }` | `{ events }` |
| `agent.file.result` | File result object | `{ status }` |
| `agent.startupConfig.result` | `{ request_id, config?, error? }` | `{ status }` |

Since Agent `1.6.20`, `agent.pull` also advertises the `startup_config` and `switch_version` capabilities alongside `exec`, `ping`, `message`, `event`, `terminal`, and `file`.

On WebSocket, reports, basic info, ping results, and task results are normally sent as notifications without an `id`.

`agent.basicInfo` and `agent.taskResult` always use HTTP POST. `agent.pingResult` uses the active WebSocket when available and falls back to POST.

#### `agent.report`

```json
{
  "jsonrpc": "2.0",
  "method": "agent.report",
  "params": {
    "report": {
      "cpu": {
        "usage": 12.5
      },
      "ram": {
        "total": 8589934592,
        "used": 1073741824
      },
      "swap": {
        "total": 2147483648,
        "used": 0
      },
      "load": {
        "load1": 0.42,
        "load5": 0.38,
        "load15": 0.31
      },
      "disk": {
        "total": 107374182400,
        "used": 21474836480
      },
      "network": {
        "up": 204800,
        "down": 102400,
        "totalUp": 10737418240,
        "totalDown": 21474836480
      },
      "connections": {
        "tcp": 25,
        "udp": 3
      },
      "gpu": {
        "count": 1,
        "average_usage": 10.5,
        "detailed_info": [
          {
            "name": "NVIDIA GeForce RTX 4090",
            "memory_total": 25769803776,
            "memory_used": 2147483648,
            "utilization": 10.5,
            "temperature": 45
          }
        ]
      },
      "uptime": 86400,
      "process": 132,
      "message": ""
    },
    "ack_event_ids": []
  }
}
```

#### `agent.basicInfo`

```json
{
  "jsonrpc": "2.0",
  "method": "agent.basicInfo",
  "params": {
    "info": {
      "cpu_name": "AMD EPYC 7B13",
      "cpu_cores": 4,
      "cpu_physical_cores": 2,
      "arch": "amd64",
      "os": "Ubuntu 24.04",
      "kernel_version": "6.8.0",
      "ipv4": "203.0.113.10",
      "ipv6": "",
      "mem_total": 8589934592,
      "swap_total": 2147483648,
      "disk_total": 107374182400,
      "gpu_name": "NVIDIA GeForce RTX 4090",
      "virtualization": "kvm",
      "version": "1.5.10"
    }
  }
}
```

#### `agent.pingResult`

`value` is a millisecond integer. `-1` means packet loss or measurement failure.

```json
{
  "jsonrpc": "2.0",
  "method": "agent.pingResult",
  "params": {
    "task_id": 1,
    "ping_type": "icmp",
    "value": 32,
    "finished_at": "2026-09-16T08:30:00.123456789Z"
  }
}
```

#### `agent.taskResult`

```json
{
  "jsonrpc": "2.0",
  "method": "agent.taskResult",
  "params": {
    "task_id": "7cS2QmW8xKp4nA1v",
    "result": " 08:30:00 up 1 day\n",
    "exit_code": 0,
    "finished_at": "2026-09-16T08:30:00.123456789Z"
  }
}
```

The Agent combines stdout and stderr and normalizes CRLF to LF. When remote control is disabled:

```json
{
  "task_id": "7cS2QmW8xKp4nA1v",
  "result": "Remote control is disabled.",
  "exit_code": -1,
  "finished_at": "2026-09-16T08:30:00.123456789Z"
}
```

An empty command returns `No command provided` with exit code `0`.

#### `agent.pull`

```json
{
  "jsonrpc": "2.0",
  "method": "agent.pull",
  "params": {
    "capabilities": [
      "exec", "ping", "message", "event",
      "terminal", "file", "startup_config", "switch_version"
    ],
    "ack_event_ids": []
  },
  "id": "pull-1789547400123456789"
}
```

```json
{
  "jsonrpc": "2.0",
  "result": {
    "events": []
  },
  "id": "pull-1789547400123456789"
}
```

Each event contains `id`, `method`, `params`, `created_at`, and `expires_at`.

### 15.3 Server-to-Agent Events

| Method | Parameters | Agent behavior | Result method |
| --- | --- | --- | --- |
| `agent.exec` | `{ task_id, command }` | Runs `sh -s` on Unix or a temporary PowerShell script on Windows. | `agent.taskResult` |
| `agent.ping` | `{ ping_task_id, ping_type, ping_target }` | Runs an `icmp`, `tcp`, or `http` probe. | `agent.pingResult` |
| `agent.terminal.request` | `{ request_id, shell_integration?, retention_seconds? }` | Opens `/api/clients/terminal` with the Client Token. | Terminal WebSocket |
| `agent.file` | `{ uuid, request_id, op, args? }` | Runs a file control operation. | `agent.file.result` |
| `agent.startupConfig` | `{ request_id }` | Returns all effective startup settings of the running process. | `agent.startupConfig.result` |
| `agent.switchVersion` | `{ version }` | Downloads and replaces the binary, then restarts the process. | None |
| `agent.message` | `{ type, message, data? }` | Logs the message. | None |
| `agent.event` | `{ type, data? }` | Logs the event. | None |
| `networkTest.*` | Protocol-defined | Not implemented by Agent 1.5.10. | None |

`agent.startupConfig` and `agent.switchVersion` require Agent `1.6.20` or later. Agent `1.5.10` logs `unknown v2 event method` and ignores them.

#### `agent.exec`

```json
{
  "jsonrpc": "2.0",
  "method": "agent.exec",
  "params": {
    "task_id": "7cS2QmW8xKp4nA1v",
    "command": "uptime"
  }
}
```

#### `agent.ping`

```json
{
  "jsonrpc": "2.0",
  "method": "agent.ping",
  "params": {
    "ping_task_id": 1,
    "ping_type": "icmp",
    "ping_target": "1.1.1.1"
  }
}
```

Ping behavior:

| Type | Behavior |
| --- | --- |
| `icmp` | Resolves the target and sends one ICMP request. |
| `tcp` | Measures TCP connection time. Port `80` is used when no port is specified. |
| `http` | Measures an HTTP GET. `http://` is added when no scheme is present. `2xx` and `3xx` are successful. |

#### `agent.terminal.request`

```json
{
  "jsonrpc": "2.0",
  "method": "agent.terminal.request",
  "params": {
    "request_id": "0e9f95c9f7f34b27a0ec85a818fec2b3",
    "shell_integration": true,
    "retention_seconds": 1800
  }
}
```

`shell_integration` and `retention_seconds` are optional (`1.7.0+`; ignored by older Agents).

#### `agent.startupConfig`

Requires Agent `1.6.20` or later.

The server asks the Agent to return every effective startup setting of the running process. The Agent replies with the `agent.startupConfig.result` event and echoes the `request_id`.

```json
{
  "jsonrpc": "2.0",
  "method": "agent.startupConfig",
  "params": {
    "request_id": "cfg-1789547400123456789"
  }
}
```

```json
{
  "jsonrpc": "2.0",
  "method": "agent.startupConfig.result",
  "params": {
    "request_id": "cfg-1789547400123456789",
    "config": {
      "endpoint": "https://monitor.example.com",
      "token": "<client-token>",
      "interval": 1.5,
      "disable_web_ssh": false
    }
  }
}
```

`config` is a flat object that includes defaults and credentials and is **not redacted**. When the Agent cannot produce a configuration it returns an `error` string instead of `config`. The server waits at most 20 seconds and never reflects the Agent's raw error text, to avoid leaking credentials. The matching admin RPC is `admin:getAgentStartupConfig`, which is marked sensitive.

#### `agent.switchVersion`

Requires Agent `1.6.20` or later.

```json
{
  "jsonrpc": "2.0",
  "method": "agent.switchVersion",
  "params": {
    "version": "1.6.*"
  }
}
```

Accepted `version` values:

| Value | Meaning |
| --- | --- |
| `latest` or `*` | Latest stable release. |
| `1.6.*` or `1.6` | Latest stable release on that version line. |
| `1.6.20` | Exact version; upgrades or downgrades. |
| `snapshot` | Latest snapshot build. |
| `Snapshot-2611190200` | A specific snapshot build. |

Behavior:

- The method has no reply. `{ queued: true }` only means the event was delivered, not that the install succeeded; confirm via the `version` the Agent reports later.
- Downloads are verified against the SHA-256 `digest` from the GitHub Releases API and rejected above 128 MiB.
- After a successful install the Agent exits with code `42` and is restarted by systemd, nssm, or the equivalent supervisor.
- Containerized Agents skip binary self-update and only log a notice; replace the image instead.
- Agents started with `--disable-web-ssh` ignore the request.
- The matching admin RPC is `admin:switchAgentVersion`, which requires an online v2-capable Agent.

### 15.4 File Control Operations

```json
{
  "jsonrpc": "2.0",
  "method": "agent.file",
  "params": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d",
    "request_id": "f4f2f0d5-4bb3-4da4-9ec5-2ca778d31b12",
    "op": "list",
    "args": {
      "path": "/var/log"
    }
  }
}
```

Supported operations:

| `op` | Arguments | Result |
| --- | --- | --- |
| `list_roots` | `{}` | `FileInfo[]` |
| `list` | `{ path }` | `FileInfo[]` |
| `stat` | `{ path }` | `FileInfo` |
| `create` | `{ path }` | `{ created: true, size: 0 }` |
| `mkdir` | `{ path, mode? }` | `{ created: true }` |
| `delete` | `{ path }` | `{ deleted: true }` |
| `move` | `{ source, destination }` | `{ moved: true }` |
| `copy` | `{ source, destination }` | `{ copied: true }` |
| `chmod` | `{ path, mode }` | `{ mode }` |
| `chown` | `{ path, uid?, gid?, owner?, group? }` | `{ uid, gid }` |
| `search` | `{ path, query, content? }` | `{ matches, limited }` |
| `download_stream` | Transfer metadata | `{ sent }` |
| `upload_stream` | Transfer metadata | `{ received, offset }` |
| `upload_commit` | Upload metadata | `{ received, final, offset }` |
| `upload_cancel` | `{ upload_id, path? }` | `{ cancelled: true }` |

#### `FileInfo`

```json
{
  "name": "syslog",
  "path": "/var/log/syslog",
  "is_dir": false,
  "is_symlink": false,
  "size": 1048576,
  "mode": "-rw-r-----",
  "mode_octal": "0640",
  "uid": 0,
  "gid": 4,
  "owner": "root",
  "group": "adm",
  "modified_at": "2026-09-16T08:30:00Z",
  "target": ""
}
```

#### `SearchMatch`

```json
{
  "path": "/var/log/syslog",
  "line": 42,
  "text": "2026-09-16 error: example",
  "is_dir": false
}
```

Search returns at most 500 matches. When the limit is reached, `limited` is `true`.

#### `agent.file.result`

Success:

```json
{
  "jsonrpc": "2.0",
  "method": "agent.file.result",
  "params": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d",
    "request_id": "f4f2f0d5-4bb3-4da4-9ec5-2ca778d31b12",
    "ok": true,
    "result": []
  }
}
```

Failure:

```json
{
  "jsonrpc": "2.0",
  "method": "agent.file.result",
  "params": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d",
    "request_id": "f4f2f0d5-4bb3-4da4-9ec5-2ca778d31b12",
    "ok": false,
    "error": "permission denied"
  }
}
```

### 15.5 File Data Plane

File bytes use:

```text
POST /api/clients/transfer/:id?token=<client-token>&transfer_token=<transfer-token>
```

Downloads:

1. The server creates a one-shot transfer and sends `agent.file`.
2. The Agent validates the transfer token, file size, and modification time.
3. The Agent sends the requested byte range to the transfer endpoint.
4. A 2xx response completes the transfer and the Agent reports `agent.file.result`.

Uploads:

1. The server creates a transfer and sends `agent.file`.
2. The Agent POSTs to the transfer endpoint with an empty request body.
3. The server streams the browser's request body to the Agent.
4. The Agent writes the chunk to a temporary `.part` file.
5. When all chunks arrive, the server calls `upload_commit` to replace the target atomically.

| Limit | Value |
| --- | --- |
| Concurrent Agent streams | 8 |
| Stream timeout | 30 minutes |
| Default chunk size | 25 MiB |
| Maximum chunk size | 128 MiB |

### 15.6 Terminal Frames

Since Komari `1.6.2` / Agent `1.6.20`, frames are split by type:

- **Binary frames** carry terminal content (PTY input and output) and are forwarded verbatim in both directions.
- **Text frames** carry control messages, i.e. the JSON below.

Control messages never reach the terminal buffer, and non-JSON text frames are treated as terminal content. Both sides must ignore unknown `type` values, so new message types need no compatibility code. Older Agents understood `input` and `close`; the new protocol still accepts both aliases.

Browser → server:

```json
{
  "type": "resize",
  "cols": 120,
  "rows": 40
}
```

```json
{
  "type": "heartbeat",
  "id": "hb-1"
}
```

```json
{
  "type": "terminate"
}
```

Server → browser:

```json
{
  "type": "assigned",
  "request_id": "0e9f95c9f7f34b27a0ec85a818fec2b3"
}
```

```json
{
  "type": "ready"
}
```

```json
{
  "type": "abort"
}
```

Server → Agent: `resize`, `heartbeat`, `abort`, `terminate`.

Agent → server: `heartbeat` (echoes `id` when present, enabling end-to-end RTT), `meta` (`1.7.0+` optional foreground process and shell metadata, relayed to browsers and stored on headless sessions), and `terminate` (the PTY ended, e.g. the user ran `exit`).

`meta` frame example:

```json
{
  "type": "meta",
  "meta": {
    "pid": 1234,
    "shell": "/bin/bash",
    "cmdline": "/bin/bash -l",
    "fg_pid": 5678,
    "fg_process": "htop",
    "cwd": "/root",
    "shell_integration": true
  }
}
```

Message semantics:

| Message | Direction | Meaning |
| --- | --- | --- |
| `assigned` | Server → browser | Session allocated; carries `request_id`, after which reconnection is possible. |
| `ready` | Server → browser | The peer is attached and forwarding begins. |
| `abort` | Server → survivor | The peer disconnected unexpectedly; the session enters the retention window awaiting reconnect. |
| `terminate` | Any direction | Final state; close immediately and never reconnect. |
| `heartbeat` | Both ways | Keepalive; an echoed `id` from the Agent allows RTT measurement. |
| `meta` | Agent → browser | Relays PTY foreground process, CWD, and shell integration status. |
| `resize` | Browser → Agent | Resize the PTY window. |

Terminal output is always sent back as WebSocket binary frames.

Reconnection behavior:

- Starting with `1.7.0`, both the server and Agent retain a terminal session for **30 minutes** by default and allow per-session customization via `retention_seconds` / `keepalive_seconds` (`10s`–`24h`); `1.6.20` used a fixed 5-minute window.
- Reconnect with the original `request_id`. Do not create a new session.
- On an Agent drop the server sends `abort` to the browser and immediately re-dispatches `agent.terminal.request`.
- The Agent then reconnects to `/api/clients/terminal` with the same `request_id`; the server sends `ready` once both sides are attached.
- Reusing the ID reattaches the existing PTY. After the retention window, the session returns `404`.

Agent `1.5.10` and `1.5.11` also retain the PTY for 5 minutes and support reattachment, but they do not understand `abort`, `assigned`, `ready`, or `meta` and never send `heartbeat`. With those Agents, recovery relies entirely on the server re-dispatching `agent.terminal.request`, and the browser receives no keepalive from the Agent.

### 15.7 Network Test Support

The server defines these methods:

| Method | Agent 1.5.10 status |
| --- | --- |
| `networkTest.nextTrace` | Not implemented |
| `networkTest.iperf3` | Not implemented |
| `networkTest.meshTrace` | Not implemented |
| `networkTest.getMeshTraceJob` | Not implemented |

Agent `server/websocket.go` has no handlers for these methods. It logs `unknown v2 event method` and returns no result. Treat them as reserved server-side protocol methods until an Agent release implements them.

## 16. MCP (Streamable HTTP and OAuth 2.1)

Komari `1.7.0` adds a stateless Streamable HTTP MCP endpoint, and `main` adds standard OAuth 2.1 authorization (including RFC 7591 Dynamic Client Registration and CIMD). All MCP and OAuth 2.1 endpoints are gated by `mcp_enabled` (default `false`): when disabled, `/api/mcp` returns `403` and metadata endpoints return `404`.

### 16.1 Transport and Authentication

**Endpoint:** `/api/mcp`

| Method | Behavior |
| --- | --- |
| `POST` | Handles single or batched JSON-RPC 2.0 MCP messages; notifications return `202`. |
| `GET` | Returns `405 Method Not Allowed` (stateless endpoint does not expose an SSE stream; sets `Allow: POST, DELETE`). |
| `DELETE` | Authenticates the caller and returns `204 No Content`. |

- Supported `MCP-Protocol-Version` values: `2025-11-25`, `2025-06-18`, `2025-03-26` (default), `2024-11-05`.
- Maximum request body: `8 MiB`.
- Authentication: `Authorization: Bearer <token>`, accepting both API keys (`kmk_...`) and MCP OAuth 2.1 access tokens (`kmo_at_...`). Missing or invalid tokens return `401` with `WWW-Authenticate`.
- Rate limiting: MCP OAuth tokens use a dedicated per-IP failure limiter (`30` failures / `5` minutes), isolated from API keys.
- Supported MCP methods: `initialize`, `ping`, `tools/list`, `tools/call`, `prompts/list`, `prompts/get`, and `resources/list` (returns an empty array).

### 16.2 Tools and Prompts

`tools/list` exposes a compact set of tools filtered by the caller's scopes (all other authorized RPC methods remain callable via `rpc_call` or their legacy tool names):

| Tool | Mapped RPC / Description |
| --- | --- |
| `list_nodes` | `common:getNodes` |
| `get_node` | `admin:getClient` |
| `get_status` | `common:getNodesLatestStatus` |
| `get_traffic` | `admin:getClientTraffic` |
| `update_node` | `admin:editClient` |
| `query_metrics` | `public:queryMetrics` |
| `list_metrics` | `public:listMetricDefinitions` |
| `get_ping_records` | `public:getPingRecords` |
| `list_ping_tasks` | `public:getPublicPingTasks` |
| `exec` | `admin:exec` (defaults to `wait_seconds=20`, `max_output_bytes=65536`; `0` runs asynchronously) |
| `read_file` | `admin:fileRead` |
| `write_file` | `admin:fileWrite` |
| `transfer_file` | `admin:fileCreateTransferToken` |
| `get_task` | `admin:getTaskById` |
| `get_settings` | `admin:getSettings` |
| `update_settings` | `admin:editSettings` |
| `get_logs` | `admin:getLogs` |
| `send_notification` | `admin:sendNotification` |
| `terminal` | Multiplexes `open` / `input` / `read` / `close` / `list` / `list_recoverable` / `terminate` via `action`. |
| `rpc_call` | `action`: `list` (search authorized methods), `describe` (inspect schema), or `call` (default; invoke any authorized RPC). |

Built-in prompts (filtered by caller scopes):

- `node-diagnostics` (optional `uuid`)
- `large-file-transfer` (`uuid`, `path`, `action`)
- `interactive-shell` (`uuid`)

### 16.3 OAuth 2.1 Discovery and Authorization Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/.well-known/oauth-protected-resource`, `/.well-known/oauth-protected-resource/api/mcp` | RFC 9728 Protected Resource Metadata (`resource: <origin>/api/mcp`). |
| `GET` | `/.well-known/oauth-authorization-server`, `/.well-known/oauth-authorization-server/api/mcp`, `/.well-known/openid-configuration`, `/.well-known/openid-configuration/api/mcp` | RFC 8414 / OIDC Discovery-compatible metadata. |
| `POST` | `/api/mcp/oauth/register` | RFC 7591 Dynamic Client Registration (`20` req/min/IP, `64 KiB` body limit). |
| `GET` | `/api/mcp/oauth/authorize` | Validates `response_type=code` and PKCE `S256`, then redirects to `/mcp/authorize`. |
| `GET` | `/api/mcp/oauth/authorize/info` | Returns client and scope metadata for the consent screen (interactive user session required). |
| `POST` | `/api/mcp/oauth/decision` | Approves or denies authorization (interactive user session required; approval requires 2FA, step-up allowed). |
| `POST` | `/api/mcp/oauth/token` | Exchanges `authorization_code` (PKCE `S256`) or rotates `refresh_token`. |
| `POST` | `/api/mcp/oauth/revoke` | RFC 7009 token revocation. |

Key details and defaults:

- **Prefixes**: access token `kmo_at_`, refresh token `kmo_rt_`, DCR client ID `kmc_`, client secret `kms_`.
- **Lifetimes**: auth code `60s`, access token `3600s` (1 hour), refresh token `30 days` by default (`expires_in_days <= 0` on consent disables refresh expiry).
- **Client auth methods**: `none`, `client_secret_post`, `client_secret_basic`.
- **Default scopes and masking**: consent pre-selects `nodes:read`, `tasks:read`, `notifications:read`, `system:read`, with `data_masking: true` enabled by default.
- **CIMD**: `client_id_metadata_document_supported: true` with SSRF-safe public-IP dialing (`10m` cache, max `256` entries, `64 KiB` max body, max `3` redirects, `5s` timeout).
- **Grant management**: issued OAuth grants appear in `GET /api/admin/api-keys` with `source: "mcp_oauth"`. They can be updated, disabled, or revoked, but cannot be rotated.
