

# Komari API 文档

Komari 提供了一套 API 接口，供开发者进行二次开发和集成。以下是主要的 API 接口文档。

> HTTP API 基地址：`http(s)://<komari-server>`
>
> JSON-RPC 入口：`GET/POST /api/rpc2`
>
> 本文同时包含 HTTP、WebSocket、JSON-RPC 与 Agent v2 RPC。

## 目录

- [1. 快速开始](#_1-快速开始)
- [2. 通用约定](#_2-通用约定)
- [3. 公开接口](#_3-公开接口)
- [4. Agent 接口](#_4-agent-接口)
- [5. 管理员接口](#_5-管理员接口)
- [6. 引导模式接口](#_6-引导模式接口)
- [7. JSON-RPC 快速开始](#_7-json-rpc-快速开始)
- [8. JSON-RPC 协议约定](#_8-json-rpc-协议约定)
- [9. JSON-RPC 鉴权与权限](#_9-json-rpc-鉴权与权限)
- [10. JSON-RPC 错误码](#_10-json-rpc-错误码)
- [11. Internal RPC](#_11-internal-rpc)
- [12. Common RPC](#_12-common-rpc)
- [13. Public RPC](#_13-public-rpc)
- [14. Admin RPC](#_14-admin-rpc)
- [15. Agent v2 RPC](#_15-agent-v2-rpc)
- [16. MCP（Streamable HTTP 与 OAuth 2.1）](#_16-mcp-streamable-http-与-oauth-2-1)

## 1. 快速开始

### 1.1 Base URL

```text
http(s)://<komari-server>
```

### 1.2 认证

如果你需要操作后台（以 `/api/admin` 开头的地址），需要进行认证。

#### API Key

管理员 API Key 使用 Bearer Authentication：

```http
Authorization: Bearer <api-key>
```

:::warning 注意
仅1.0.3之后(不含)的版本可以使用API Key认证。

自 `1.7.0` 起支持多 API Key、细粒度 `scopes`、IP/CIDR 白名单、过期时间与数据脱敏（新建 Key 默认开启 `data_masking: true`，密钥前缀为 `kmk_`）。旧版全局明文 `api_key` 配置会在启动时自动迁移为 `api_keys` 表中的哈希记录（`is_legacy: true`、`scopes: ["*"]`）。管理接口见 [5.22 API Key 管理](#_5-22-api-key-管理)。
:::

#### Cookie

浏览器登录后使用 `session_token` Cookie。除登录、退出、OAuth 和 2FA 流程外，本文的管理员示例统一使用 API Key。

### 1.3 使用 Client Token

Agent 接口通过 Client Token 鉴权。支持以下 Query 形式：

```text
?token=<client-token>
?Authorization=<client-token>
```

对于未压缩的非 GET JSON 请求体，也可在顶层 JSON 中附带：

```json
{
  "token": "<client-token>"
}
```

::: tip 提示
`Authorization: Bearer <token>` 请求头仅用于管理员 API Key 或 `/api/clients/register` 的 AutoDiscovery Key，不用于 Client Token；若请求体使用 `Content-Encoding: gzip` 压缩或连接 WebSocket，请通过 Query 参数传入 Client Token。
:::

## 2. 通用约定

### 2.1 Response 包络

大部分 REST 接口返回：

```json
{
  "status": "success",
  "message": "",
  "data": {}
}
```

失败响应：

```json
{
  "status": "error",
  "message": "Invalid request"
}
```

部分接口使用 `raw` 或 `flat` 渲染：

| 渲染方式   | 成功响应                                                     |
| ---------- | ------------------------------------------------------------ |
| `standard` | `{ "status":"success", "message":"", "data":<result> }`      |
| `raw`      | 直接返回 `<result>`                                          |
| `flat`     | `result` 对象字段展开到顶层，并附加 `{ "status":"success" }` |

流式、二进制、重定向和特殊鉴权接口不遵循上述 JSON 包络，后文单独说明。

### 2.2 HTTP 状态码

| 状态码 | 含义                            |
| ------ | ------------------------------- |
| `200`  | 请求成功                        |
| `302`  | 重定向                          |
| `400`  | 请求格式或参数错误              |
| `401`  | 未登录、身份无效或 2FA 校验失败 |
| `403`  | 权限不足或功能关闭              |
| `404`  | 资源不存在                      |
| `409`  | 资源冲突或操作正在进行          |
| `413`  | 上传内容超过限制                |
| `429`  | 请求过于频繁                    |
| `500`  | 服务端错误                      |
| `502`  | Agent 或其他上游响应错误        |
| `503`  | Agent 离线或服务不可用          |
| `504`  | 请求超时                        |

### 2.3 私有站点

启用 `private_site` 后，未登录访客访问非白名单 API 会返回：

```json
{
  "status": "error",
  "message": "Private site is enabled, please login first."
}
```

登录页所需的 `/ping`、`/api/login`、`/api/me`、`/api/public`、`/api/version`、`/api/oauth`、`/api/oauth_callback`、`/api/recent` 等白名单路径仍可匿名访问。此外，`/api/mcp`、`/api/mcp/oauth/`、`/.well-known/oauth-`、`/.well-known/openid-configuration` 也已加入 `PrivateSiteMiddleware` 白名单，由 MCP / OAuth 处理器自行校验 `mcp_enabled`、用户会话或 Bearer Token。开启私有站点后，`/api/rpc2` 仍会先受私有站点中间件拦截，匿名访客需先登录或持有有效 `temp_key` Cookie 才能访问。

### 2.4 敏感操作 2FA

以下 HTTP / RPC 接口可能要求管理员 2FA：

- `POST /api/admin/task/exec` / `admin:exec`（允许 Step-Up）
- `admin:getAgentStartupConfig`（允许 Step-Up）
- `admin:dbExec`（仅限交互式管理员会话；允许 Step-Up）
- `POST /api/admin/update/user`，仅在修改密码时（**严格模式**：不接受 Step-Up，也不接受恢复码）
- `POST /api/admin/2fa/disable`（**严格模式**：不接受 Step-Up，接受新鲜 TOTP 或一次性恢复码，并会吊销其他会话）
- `POST /api/admin/2fa/recovery-codes/regenerate`（允许 Step-Up）
- `POST /api/admin/oauth2/bind`、`POST /api/admin/oauth2/unbind`（仅限交互式管理员会话；允许 Step-Up）
- `POST /api/admin/api-keys`、`POST /api/admin/api-keys/:id/rotate`，以及 `PATCH /api/admin/api-keys/:id` 变更 `scopes` 或关闭 `data_masking` 时（仅限交互式管理员会话；允许 Step-Up）
- `POST /api/mcp/oauth/decision` 批准授权时（仅限交互式管理员会话；允许 Step-Up）
- 新建 `GET /api/admin/client/:uuid/terminal` WebSocket 会话时（允许 Step-Up）

此外，`/api/admin/2fa/*`、`/api/admin/api-keys/*`、`/api/admin/oauth2/*` 以及 `admin:dbTables`、`admin:dbQuery`、`admin:dbExec` **仅允许交互式用户会话访问**，即使拥有 `*` Scope 的 API Key 也会返回 `403` / `PermissionDenied`。

#### Step-Up 宽限窗口

自 `1.7.0` 起，通过新鲜 TOTP 验证（或调用 `POST /api/admin/2fa/verify`）后，当前会话会获得一个 **5 分钟** 的 Step-Up 授权（绑定 `session_token` + 客户端 IP）。在标注“允许 Step-Up”的接口上，窗口内无需重复输入验证码；可通过 `DELETE /api/admin/2fa/verify` 提前撤销。

REST 接口的 2FA code 读取顺序：

1. `X-2FA-Code` 请求头
2. `X-Two-Factor-Code` 请求头
3. Query 参数 `2fa_code`、`two_factor_code` 或 `otp`
4. JSON body 的 `2fa_code`、`two_factor_code` 或 `otp`（`POST /api/admin/update/user` 会直接读取 body 的 `2fa_code`）

支持恢复码的接口（如登录、OAuth 2FA、停用 2FA）额外读取 `X-Recovery-Code` 请求头、Query 参数 `recovery_code` 或 JSON body 的 `recovery_code`。

通过 `/api/rpc2` 调用敏感 RPC 方法时，则优先读取 `params` 中的 `2fa_code`、`two_factor_code` 或 `otp`，其次再回退到请求头和 Query 参数。

对于允许 API Key 调用的敏感接口（如 `admin:exec`、`admin:getAgentStartupConfig`、新建终端），使用具备对应 Scope 的 API Key 时不需要重复提供 2FA code；未启用 2FA 的管理员也不需要。

> 失败速率限制（滑动窗口 5 分钟）：密码登录（单 IP 20 次、账号+IP 8 次、单账号全局 20 次）；2FA 校验（单用户 5 次、单 IP 15 次）；API Key 鉴权（单 IP 30 次）；MCP OAuth 访问令牌（独立单 IP 30 次）。触发限流返回 `429` 并附带 `Retry-After` 秒数。

### 2.5 常用类型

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

管理员接口可能额外返回 `token`、`ipv4`、`ipv6`、`remark`、`version` 等字段。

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

## 3. 公开接口

### 3.1 健康检查

**接口：** `ANY /ping`

**鉴权：** 无。

**返回：** 文本 `pong`。

```bash
curl -s "$BASE/ping"
```

### 3.2 登录

**接口：** `POST /api/login`

**鉴权：** 无。

**请求体：**

| 字段            | 类型     | 必填 | 说明                                         |
| --------------- | -------- | ---- | -------------------------------------------- |
| `username`      | `string` | 是   | 管理员用户名                                 |
| `password`      | `string` | 是   | 管理员密码                                   |
| `2fa_code`      | `string` | 否   | 已启用 2FA 时必填（也可直接填入一次性恢复码） |
| `recovery_code` | `string` | 否   | 一次性恢复码，当 `2fa_code` 为空时使用       |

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

**响应：**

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

若使用一次性恢复码登录成功，`data` 中会额外返回 `"recovery_code_used": true` 和 `"recovery_codes_remaining": <n>`。

同时写入 `session_token` HttpOnly Cookie。

- 密码登录关闭时返回 `403`。
- 账号已启用 2FA 且未提交验证码时返回 `401` 与 `{ "status": "error", "message": "2FA code is required", "requires_2fa": true }`。
- 同一 30 秒时间步的 TOTP 验证码在登录时防重放，重复提交会返回 `401`。
- 触发登录或 2FA 失败速率限制时返回 `429` 并附带 `Retry-After` 响应头。

### 3.3 退出登录

**接口：** `GET /api/logout`

**鉴权：** 可选。

**返回：** `302` 重定向到 `/`，并清除 `session_token` Cookie。

```bash
curl -s -D - "$BASE/api/logout"
```

### 3.4 OAuth 登录

**接口：** `GET /api/oauth`

**返回：** `302` 重定向到当前 OAuth Provider 的授权页面，并写入有效期 5 分钟的一次性 `oauth_state` HttpOnly Cookie。

> 内置 Provider 支持 `github` 与通用 `generic`（OIDC）。早期 `qq` 与 `CloudflareAccess` Provider 已移除。

```bash
open "$BASE/api/oauth"
```

**接口：** `GET /api/oauth_callback`

OAuth Provider 回调地址（使用常量时间校验 `state`）：

- **绑定流程**：由 `POST /api/admin/oauth2/bind` 在服务端注册绑定意图（5 分钟有效），绑定成功后重定向到 `/admin/account`。
- **登录流程（未启用 2FA）**：创建会话并重定向到 `/admin/dashboard`。
- **登录流程（已启用 2FA）**：不直接签发会话，写入短时 `oauth_2fa_token` Cookie（5 分钟有效）并重定向到 `/admin/login?oauth_2fa=1`，需通过以下接口完成二次验证。

#### OAuth 登录 2FA 校验

| 方法     | 接口                   | 说明                                                                 |
| -------- | ---------------------- | -------------------------------------------------------------------- |
| `GET`    | `/api/oauth/2fa/status`| 查询当前是否存在待验证的 OAuth 2FA 会话（返回 `pending`、`username`、`provider`） |
| `POST`   | `/api/oauth/2fa`       | 提交 `{ "2fa_code": "..." }` 或 `{ "recovery_code": "..." }` 完成登录并写入 `session_token` |
| `DELETE` | `/api/oauth/2fa`       | 取消待验证会话并清除 `oauth_2fa_token` Cookie                        |

`POST /api/oauth/2fa` 与密码登录一样执行 TOTP 防重放、恢复码消耗与速率限制（`429` + `Retry-After`）；使用恢复码成功时会返回 `recovery_code_used` 与 `recovery_codes_remaining`。

### 3.5 当前身份

**接口：** `GET /api/me`

**鉴权：** 无；未登录时返回 Guest 信息。

**响应：** raw JSON。

未登录：

```json
{
  "username": "Guest",
  "logged_in": false
}
```

已登录：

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

`step_up_expires_at` 仅在已启用 2FA 且当前会话处于 Step-Up 宽限窗口内时返回。

```bash
curl -s \
  -b cookies.txt \
  "$BASE/api/me"
```

::: info 说明
`/api/me` 仅识别浏览器登录的 `session_token` Cookie；使用管理员 API Key 调用时会返回 `{"username": "Guest", "logged_in": false}`。
:::

### 3.6 节点基础信息

**接口：** `GET /api/nodes`

**鉴权：** Guest。

**响应：** standard 包装，`data` 为 `Client[]`。未登录时过滤 Hidden 节点，并清空 IP、备注、Agent 版本和 Token。

```bash
curl -s "$BASE/api/nodes"
```

### 3.7 公开站点设置

**接口：** `GET /api/public`

**鉴权：** Guest。

**响应：** standard 包装，`data` 为站点公开设置键值对象。

```bash
curl -s "$BASE/api/public"
```

### 3.8 服务端版本

**接口：** `GET /api/version`

**响应：**

```json
{
  "status": "success",
  "message": "",
  "data": {
    "version": "1.0.0",
    "hash": "b11ffd3"
  }
}
```

```bash
curl -s "$BASE/api/version"
```

### 3.9 节点最近上报

**接口：** `GET /api/recent/:uuid`

**鉴权：** Guest；未登录时不能读取 Hidden 节点。

**路径参数：**

| 参数   | 类型     | 说明        |
| ------ | -------- | ----------- |
| `uuid` | `string` | Client UUID |

**响应：** standard 包装，`data` 为内存中的最近上报数组。

```bash
curl -s "$BASE/api/recent/d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d"
```

### 3.10 节点负载记录

**接口：** `GET /api/records/load`

**鉴权：** Guest；未登录时不能读取 Hidden 节点。

**Query 参数：**

| 参数        | 类型      | 必填 | 默认 | 说明                                                                                              |
| ----------- | --------- | ---- | ---- | ------------------------------------------------------------------------------------------------- |
| `uuid`      | `string`  | 是   | -    | Client UUID                                                                                       |
| `load_type` | `string`  | 否   | 全部 | `cpu`、`ram`、`swap`、`load`、`temp`、`disk`、`network`、`process`、`connections` 或 `all` |
| `hours`     | `integer` | 否   | `4`  | 回溯小时数                                                                                        |

**响应：**

```json
{
  "status": "success",
  "message": "",
  "data": {
    "records": [],
    "count": 0,
    "load_type": "cpu"
  }
}
```

未指定 `load_type` 或指定 `all` 时，响应可能包含 `gpu_devices` 和 `has_gpu_data`。

```bash
curl -s "$BASE/api/records/load?uuid=<uuid>&load_type=cpu&hours=6"
```

### 3.11 节点 Ping 记录

**接口：** `GET /api/records/ping`

**鉴权：** Guest。

**Query 参数：**

| 参数      | 类型      | 必填     | 默认 | 说明                                   |
| --------- | --------- | -------- | ---- | -------------------------------------- |
| `uuid`    | `string`  | 条件必填 | -    | Client UUID；与 `task_id` 至少一个必填 |
| `task_id` | `integer` | 条件必填 | -    | Ping Task ID                           |
| `hours`   | `integer` | 否       | `4`  | 回溯小时数                             |

**响应：**

```json
{
  "status": "success",
  "message": "",
  "data": {
    "count": 2,
    "records": [
      {
        "task_id": 1,
        "time": "2026-09-16T08:30:00Z",
        "value": 32,
        "client": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d"
      }
    ],
    "tasks": [],
    "basic_info": []
  }
}
```

```bash
curl -s "$BASE/api/records/ping?uuid=<uuid>&hours=4"
```

### 3.12 公开 Ping 任务

**接口：** `GET /api/task/ping`

**响应：** standard 包装，`data` 为公开 Ping Task 列表。

```json
{
  "status": "success",
  "message": "",
  "data": [
    {
      "id": 1,
      "weight": 0,
      "name": "Tokyo -> Cloudflare",
      "clients": ["d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d"],
      "default_on": false,
      "type": "icmp",
      "interval": 60
    }
  ]
}
```

```bash
curl -s "$BASE/api/task/ping"
```

### 3.13 客户端实时数据 WebSocket

**接口：** `GET /api/clients`

**鉴权：** Guest；未登录时过滤 Hidden 节点。

建立 WebSocket 后发送：

```text
get
```

获取全部可见节点的在线状态与最近上报；发送：

```text
get <uuid>
```

只获取指定节点。

服务端返回：

```json
{
  "status": "success",
  "data": {
    "online": ["d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d"],
    "data": {
      "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d": {
        "cpu": {
          "name": "AMD EPYC 7B13",
          "cores": 4,
          "arch": "x86_64",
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
        "uptime": 86400,
        "process": 132,
        "message": "",
        "updated_at": "2026-09-16T08:30:00Z"
      }
    }
  }
}
```

浏览器示例：

```js
const ws = new WebSocket(
  `${location.origin.replace(/^http/, "ws")}/api/clients`,
);

ws.onopen = () => ws.send("get");
ws.onmessage = (event) => {
  console.log(JSON.parse(event.data));
};
```

### 3.14 公开插件页面

**接口：** `GET /api/plugin/:short/*filepath`

**鉴权：** 无。

仅能访问已启用插件中声明为 `visibility: "public"` 的 iframe 页面及其同目录资源。

```bash
curl -s "$BASE/api/plugin/status-extension/pages/public.html"
```

## 4. Agent 接口

### 4.1 AutoDiscovery 注册

**接口：** `POST /api/clients/register`

**鉴权：** `Authorization: Bearer <auto_discovery_key>`

**Query 参数：**

| 参数   | 类型     | 必填 | 说明                                         |
| ------ | -------- | ---- | -------------------------------------------- |
| `name` | `string` | 否   | 节点名称后缀，服务端会自动加上 `Auto-` 前缀；省略时随机生成 |

```bash
curl -s -X POST "$BASE/api/clients/register?name=web-01" \
  -H "Authorization: Bearer $AUTO_DISCOVERY_KEY"
```

**响应：**

```json
{
  "status": "success",
  "message": "",
  "data": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d",
    "token": "<client-token>"
  }
}
```

### 4.2 Agent v2 HTTP JSON-RPC

**接口：** `POST /api/clients/v2/rpc`

**鉴权：** Client Token。

**Content-Type：** `application/json`

请求体为单个 Agent v2 JSON-RPC 请求。支持 `Content-Encoding: gzip`；若 RPC 执行返回错误，该 HTTP 接口会返回 `400 Bad Request` 与 JSON-RPC 错误对象。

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

Agent v2 方法、参数与事件见 [Agent v2 RPC](#_15-agent-v2-rpc)。

### 4.3 Agent v2 WebSocket

**接口：** `GET /api/clients/v2/rpc`

**鉴权：** Client Token。

建立 WebSocket 后，双方按 Agent v2 JSON-RPC 格式收发消息。服务端可主动推送：

- `agent.exec`
- `agent.ping`
- `agent.terminal.request`
- `agent.file`
- `agent.startupConfig`
- `agent.switchVersion`

浏览器或调试工具可使用：

```js
const token = "<client-token>";
const ws = new WebSocket(
  `${location.origin.replace(/^http/, "ws")}/api/clients/v2/rpc?token=${encodeURIComponent(token)}`,
);

ws.onopen = () => {
  ws.send(
    JSON.stringify({
      jsonrpc: "2.0",
      method: "agent.pull",
      params: {},
      id: 1,
    }),
  );
};

ws.onmessage = (event) => {
  console.log(JSON.parse(event.data));
};
```

### 4.4 Agent 文件流转发

**接口：** `POST /api/clients/transfer/:id`

**备用入口：** `GET /api/clients/transfer/:id`

**鉴权：** Client Token。

该接口不面向普通调用方。服务器通过 Agent RPC 下发 `transfer_id` 与 `transfer_token` 后，Agent 使用此接口在浏览器和 Agent 之间转发文件内容。

请求头：

```http
X-Komari-Transfer-Token: <transfer-token>
X-Komari-Transfer-ID: <transfer-id>
```

`POST` 用于上传或下载数据流；`GET` 仅兼容上传方向。

### 4.5 Agent 终端 WebSocket

**接口：** `GET /api/clients/terminal?id=<request-id>`

**鉴权：** Client Token。

Agent 根据服务器下发的 `agent.terminal.request` 事件，使用 Client Token 和 `request_id` 连接：

```text
GET /api/clients/terminal?token=<client-token>&id=<request-id>
```

终端建立过程见 [Agent v2 RPC](#_15-agent-v2-rpc)。

## 5. 管理员接口

以下接口均要求管理员身份，可通过 session Cookie 或 API Key 调用。

### 5.1 节点管理

#### 5.1.1 新增节点

**接口：** `POST /api/admin/client/add`

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/client/add" \
  -H "Content-Type: application/json" \
  -d '{"name":"Tokyo-01"}'
```

**响应：** flat。

```json
{
  "status": "success",
  "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d",
  "token": "<client-token>"
}
```

#### 5.1.2 节点列表

**接口：** `GET /api/admin/client/list`

**响应：** raw，`Client[]`。

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  "$BASE/api/admin/client/list"
```

#### 5.1.3 节点详情

**接口：** `GET /api/admin/client/:uuid`

**响应：** raw，单个 `Client`。

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  "$BASE/api/admin/client/<uuid>"
```

#### 5.1.4 编辑节点

**接口：** `POST /api/admin/client/:uuid/edit`

请求体可包含节点字段的部分更新，`uuid` 从路径参数合并：

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/client/<uuid>/edit" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Tokyo-01",
    "group": "Tokyo",
    "hidden": false,
    "weight": 10
  }'
```

**响应：**

```json
{
  "status": "success",
  "message": ""
}
```

#### 5.1.5 删除节点

**接口：** `POST /api/admin/client/:uuid/remove`

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/client/<uuid>/remove"
```

#### 5.1.6 读取节点 Token

**接口：** `GET /api/admin/client/:uuid/token`

**响应：** flat。

```json
{
  "status": "success",
  "token": "<client-token>"
}
```

#### 5.1.7 调整节点顺序

**接口：** `POST /api/admin/client/order`

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/client/order" \
  -H "Content-Type: application/json" \
  -d '{
    "<uuid-a>": 10,
    "<uuid-b>": 20
  }'
```

#### 5.1.8 流量周期与校准

自 `1.7.0` 起，服务端内置 Traffic Ledger 流量周期账本（并在 `main` 中支持月周期 `HH:mm:ss` 级 `reset_time`）。

| 方法   | 接口                                     | 说明                                                         |
| ------ | ---------------------------------------- | ------------------------------------------------------------ |
| `GET`  | `/api/admin/client/:uuid/traffic`        | 查询节点流量周期配置、当前用量与配额；支持 `?check_agent_config=true` 同时检测在线 Agent 的 `month_rotate` |
| `POST` | `/api/admin/client/:uuid/traffic/config` | 更新节点流量统计模式、周期边界、时区与配额                   |
| `POST` | `/api/admin/client/:uuid/traffic/calibrate` | 校准当前周期的上下行或总用量（支持目标值或增量偏移）       |
| `POST` | `/api/admin/client/:uuid/traffic/reset`  | 手动重置当前周期流量计数（可选 `note` 写入审计日志）         |

清理历史记录：`POST /api/admin/record/clear`（清理全部负载记录）、`POST /api/admin/record/clear/all`（清理全部负载与 Ping 记录）。

更新周期配置示例（`mode` 可选 `agent`、`monthly`、`fixed_days`、`manual`）：

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/client/<uuid>/traffic/config" \
  -H "Content-Type: application/json" \
  -d '{
    "mode": "monthly",
    "reset_day": 1,
    "reset_time": "00:00:00",
    "timezone": "Asia/Shanghai",
    "traffic_limit": 1099511627776,
    "traffic_limit_type": "max",
    "preserve_current_usage": true
  }'
```

- `reset_day`：月周期重置日（`1`–`31`，遇小月自动钳制到月末）。
- `reset_time`：月周期重置时间，严格 `HH:mm:ss` 格式（`00:00:00`–`23:59:59`），默认 `"00:00:00"`。
- `interval_days` 与 `anchor_date`（`YYYY-MM-DD`）/ `anchor_at`（RFC3339）：用于 `fixed_days` 模式（`interval_days` 范围 `1`–`3660`，锚点年份 `1970`–`2100`）。
- `timezone`：IANA 时区名称，留空时回退全局设置 `traffic_default_timezone`，再回退服务端本地时区。

校准示例（`target_total` 不能与分方向参数混用；同一方向不能同时传 `target_*` 与 `delta_*`）：

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/client/<uuid>/traffic/calibrate" \
  -H "Content-Type: application/json" \
  -d '{
    "target_up": 1073741824,
    "target_down": 2147483648,
    "suppress_alert": true,
    "note": "align with carrier bill"
  }'
```

### 5.2 节点执行任务

#### 5.2.1 查询全部任务

**接口：** `GET /api/admin/task/all`

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  "$BASE/api/admin/task/all"
```

#### 5.2.2 执行命令

**接口：** `POST /api/admin/task/exec`

**敏感操作：** 是，可能要求 2FA（允许 Step-Up；具备 `exec:run` Scope 的 API Key 豁免）。

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/task/exec" \
  -H "Content-Type: application/json" \
  -H "X-2FA-Code: 123456" \
  -d '{
    "command": "uptime",
    "clients": ["d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d"],
    "wait_seconds": 15,
    "max_output_bytes": 65536
  }'
```

可选参数（`1.7.0` 起）：

| 字段               | 类型     | 默认 | 说明                                                                 |
| ------------------ | -------- | ---- | -------------------------------------------------------------------- |
| `wait_seconds`     | `number` | `0`  | 大于 `0` 时同步等待结果返回（上限 `300` 秒）；超时仍返回已创建任务   |
| `max_output_bytes` | `number` | `0`  | 同步模式下每台节点输出截断上限（字节），`0` 表示不截断               |

异步响应（`wait_seconds` 为 `0` 或省略）：

```json
{
  "status": "success",
  "message": "",
  "data": {
    "task_id": "7cS2QmW8xKp4nA1v",
    "clients": ["d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d"],
    "queued_clients": []
  }
}
```

同步模式（`wait_seconds > 0`）会额外返回 `offline_clients`、`completed`、`timed_out` 与 `results` 数组。

离线节点会直接写入 `Client offline!` 结果；全部节点离线时返回参数错误。

#### 5.2.3 查询任务

| 接口                                        | 说明                   |
| ------------------------------------------- | ---------------------- |
| `GET /api/admin/task/:task_id`              | 查询单个任务及结果     |
| `GET /api/admin/task/:task_id/result`       | 查询任务的全部结果     |
| `GET /api/admin/task/:task_id/result/:uuid` | 查询指定节点的一次结果 |
| `GET /api/admin/task/client/:uuid`          | 查询指定节点的任务     |

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  "$BASE/api/admin/task/<task-id>"
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  "$BASE/api/admin/task/<task-id>/result"
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  "$BASE/api/admin/task/<task-id>/result/<uuid>"
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  "$BASE/api/admin/task/client/<uuid>"
```

### 5.3 设置

#### 5.3.1 读取全部设置

**接口：** `GET /api/admin/settings/`

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  "$BASE/api/admin/settings/"
```

#### 5.3.2 修改设置

**接口：** `POST /api/admin/settings/`

请求体为设置键值对象，仅提交需要修改的字段：

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/settings/" \
  -H "Content-Type: application/json" \
  -d '{
    "sitename": "Komari Monitor",
    "private_site": true
  }'
```

若修改 metrics 数据库连接，接口会先测试连接并尝试热加载。结构升级需要重启时返回：

```json
{
  "status": "success",
  "message": "",
  "data": {
    "restart_required": true,
    "guide_path": "/admin/database-migration"
  }
}
```

`1.7.0` 新增 / 变更的主要设置键：

| 设置键                     | 类型      | 默认     | 说明                                                                                              |
| -------------------------- | --------- | -------- | ------------------------------------------------------------------------------------------------- |
| `mcp_enabled`              | `boolean` | `false`  | 是否启用 `/api/mcp` 与 MCP OAuth 2.1 端点                                                         |
| `traffic_default_timezone` | `string`  | `""`     | 流量统计默认 IANA 时区（如 `Asia/Shanghai`）；留空回退服务端本地时区                              |
| `geo_ip_provider`          | `string`  | `"ipinfo"` | 可选 `""`、`mmdb`、`ip-api`、`geojs`、`ipinfo`、`ip2location`（可选环境变量 `KOMARI_IP2LOCATION_API_KEY`）、`internetdata` |

早期设置键 `low_resource_mode` 已退役，启动迁移时会删除，提交该键也会被静默忽略。

### 5.4 Provider 配置

#### 5.4.1 OIDC Provider

**接口：**

- `GET /api/admin/settings/oidc`
- `POST /api/admin/settings/oidc`

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  "$BASE/api/admin/settings/oidc?provider=github"

curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/settings/oidc" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "github",
    "addition": "{\"client_id\":\"...\",\"client_secret\":\"...\"}"
  }'
```

消息发送渠道已迁移至通知渠道接口，见 [5.7.1 通知渠道](#_5-7-1-通知渠道)。

### 5.5 会话管理

#### 5.5.1 会话列表

**接口：** `GET /api/admin/session/get`

**响应：** flat。自 `1.7.0` 起，数据库仅保存会话令牌的 SHA-256 哈希，列表不再返回明文 `session_token`，而是返回脱敏后的公开不透明标识 `sess_...`（同时填入 `id` 与 `session` 字段）。

```json
{
  "status": "success",
  "current": "sess_0123456789abcdef01234567",
  "data": [
    {
      "id": "sess_0123456789abcdef01234567",
      "session": "sess_0123456789abcdef01234567",
      "uuid": "8b55e7f0-6f9c-4b1a-a5f2-63f09c04bca4",
      "user_agent": "Mozilla/5.0 ...",
      "ip": "203.0.113.10",
      "login_method": "password",
      "latest_online": "2026-12-22T08:00:00Z",
      "latest_user_agent": "Mozilla/5.0 ...",
      "latest_ip": "203.0.113.10",
      "expires": "2027-01-21T08:00:00Z",
      "created_at": "2026-12-22T07:50:00Z"
    }
  ]
}
```

#### 5.5.2 删除会话

**接口：**

- `POST /api/admin/session/remove`
- `POST /api/admin/session/remove/all`

`remove` 接受 `session` 或 `id`（可使用 `sess_...` 公开 ID，也兼容传入原始令牌）。

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/session/remove" \
  -H "Content-Type: application/json" \
  -d '{"session":"sess_0123456789abcdef01234567"}'

curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/session/remove/all"
```

### 5.6 审计日志

**接口：** `GET /api/admin/logs`

**Query 参数：**

| 参数       | 类型      | 默认  | 说明                              |
| ---------- | --------- | ----- | --------------------------------- |
| `limit`    | `integer` | `100` | 每页数量                          |
| `page`     | `integer` | `1`   | 页码                              |
| `msg_type` | `string`  | -     | 按消息类型精确过滤                |
| `q`        | `string`  | -     | 按消息内容、IP 或 UUID 模糊搜索   |

`msg_type` 与 `q` 需要 Komari `1.6.2` 及以上版本。

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  "$BASE/api/admin/logs?limit=20&page=1"
```

组合筛选：

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  "$BASE/api/admin/logs?limit=20&msg_type=terminal&q=203.0.113.10"
```

**响应：**

```json
{
  "status": "success",
  "message": "",
  "data": {
    "logs": [],
    "total": 0
  }
}
```

终端会话在审计日志中只占一条记录：会话建立时写入，重连、挂起、结束时原地更新时长、重连次数与结束原因，可用 `msg_type=terminal` 单独筛选。

### 5.7 通知渠道与规则

#### 5.7.1 通知渠道

系统内置 `webhook` 与 `Javascript` 渠道，也支持插件通过 `server.registerNotificationChannel` 动态注册渠道。

| 方法   | 接口                                          | 说明             |
| ------ | --------------------------------------------- | ---------------- |
| `GET`  | `/api/admin/notification/channels`            | 已注册渠道列表   |
| `GET`  | `/api/admin/notification/channel/configuration?id=` | 读取渠道配置与值 |
| `POST` | `/api/admin/notification/channel/configuration`     | 保存渠道配置     |

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  "$BASE/api/admin/notification/channels"

curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  "$BASE/api/admin/notification/channel/configuration?id=webhook"

curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/notification/channel/configuration" \
  -H "Content-Type: application/json" \
  -d '{
    "id": "webhook",
    "data": {
      "url": "https://example.com/hook",
      "method": "POST"
    }
  }'
```

#### 5.7.2 离线通知

| 方法   | 接口                                      | 说明       |
| ------ | ----------------------------------------- | ---------- |
| `GET`  | `/api/admin/notification/offline`         | 列表       |
| `POST` | `/api/admin/notification/offline/edit`    | 新建或更新 |
| `POST` | `/api/admin/notification/offline/enable`  | 启用       |
| `POST` | `/api/admin/notification/offline/disable` | 停用       |

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/notification/offline/edit" \
  -H "Content-Type: application/json" \
  -d '[{
    "client": "<uuid>",
    "enable": true,
    "grace_period": 180
  }]'

curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/notification/offline/enable" \
  -H "Content-Type: application/json" \
  -d '["<uuid>"]'
```

### 5.8 Ping 任务

| 方法   | 接口                     | 说明 |
| ------ | ------------------------ | ---- |
| `GET`  | `/api/admin/ping/`       | 列表 |
| `POST` | `/api/admin/ping/add`    | 新建 |
| `POST` | `/api/admin/ping/edit`   | 编辑 |
| `POST` | `/api/admin/ping/delete` | 删除 |
| `POST` | `/api/admin/ping/order`  | 排序 |

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/ping/add" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Cloudflare",
    "target": "1.1.1.1",
    "type": "icmp",
    "interval": 60,
    "clients": ["<uuid>"],
    "default_on": false
  }'

curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/ping/delete" \
  -H "Content-Type: application/json" \
  -d '{"id":[1]}'
```

### 5.9 主题管理

| 方法   | 接口                                   | 说明               |
| ------ | -------------------------------------- | ------------------ |
| `GET`  | `/api/admin/theme/list`                | 主题列表           |
| `GET`  | `/api/admin/theme/set?theme=`          | 设置当前主题       |
| `POST` | `/api/admin/theme/delete`              | 删除主题           |
| `POST` | `/api/admin/theme/update`              | 更新主题           |
| `POST` | `/api/admin/theme/import?preview=true` | 预览或安装远程主题 |
| `POST` | `/api/admin/theme/settings?theme=`     | 保存主题配置       |

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  "$BASE/api/admin/theme/list"

curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/theme/import?preview=true" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://example.com/theme.zip"}'
```

### 5.10 主题市场

| 方法     | 接口                                           | 说明       |
| -------- | ---------------------------------------------- | ---------- |
| `GET`    | `/api/admin/theme/market/sources`              | 数据源列表 |
| `POST`   | `/api/admin/theme/market/sources`              | 新建数据源 |
| `PUT`    | `/api/admin/theme/market/sources/:id`          | 更新数据源 |
| `DELETE` | `/api/admin/theme/market/sources/:id`          | 删除数据源 |
| `GET`    | `/api/admin/theme/market/catalog?refresh=true` | 市场目录   |
| `POST`   | `/api/admin/theme/market/install`              | 安装主题   |

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  "$BASE/api/admin/theme/market/catalog?refresh=true"

curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/theme/market/install" \
  -H "Content-Type: application/json" \
  -d '{
    "source_id": "official",
    "short": "example-theme"
  }'
```

安装时服务器会重新下载 ZIP、校验 SHA-256，并核对 manifest 的 `short` 与 `version`。

### 5.11 插件管理

| 方法   | 接口                                     | 说明               |
| ------ | ---------------------------------------- | ------------------ |
| `GET`  | `/api/admin/plugin/list`                 | 插件列表           |
| `POST` | `/api/admin/plugin/enabled`              | 启用或停用         |
| `GET`  | `/api/admin/plugin/logs?short=`          | 运行日志           |
| `POST` | `/api/admin/plugin/delete`               | 删除插件           |
| `GET`  | `/api/admin/plugin/configuration?short=` | 配置声明与已保存值 |
| `POST` | `/api/admin/plugin/configuration`        | 保存配置           |
| `GET`  | `/api/admin/plugin/:short/*filepath`     | 插件管理页面静态文件 |

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/plugin/enabled" \
  -H "Content-Type: application/json" \
  -d '{
    "short": "status-extension",
    "enabled": true,
    "approved": true
  }'

curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/plugin/configuration" \
  -H "Content-Type: application/json" \
  -d '{
    "short": "status-extension",
    "data": {
      "message": "hello"
    }
  }'
```

权限声明发生变化时，启用请求可能返回：

```json
{
  "status": "success",
  "message": "",
  "data": {
    "requires_approval": true
  }
}
```

调用方确认权限后，带 `approved: true` 重试。

### 5.12 插件市场

| 方法     | 接口                                            | 说明       |
| -------- | ----------------------------------------------- | ---------- |
| `GET`    | `/api/admin/plugin/market/sources`              | 数据源列表 |
| `POST`   | `/api/admin/plugin/market/sources`              | 新建数据源 |
| `PUT`    | `/api/admin/plugin/market/sources/:id`          | 更新数据源 |
| `DELETE` | `/api/admin/plugin/market/sources/:id`          | 删除数据源 |
| `GET`    | `/api/admin/plugin/market/catalog?refresh=true` | 市场目录   |
| `POST`   | `/api/admin/plugin/market/install`              | 安装插件   |

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/plugin/market/install" \
  -H "Content-Type: application/json" \
  -d '{
    "source_id": "official",
    "short": "status-extension"
  }'
```

### 5.13 通用分片上传

管理员备份恢复、插件安装和主题上传共用以下接口：

| 接口                            | 用途                 |
| ------------------------------- | -------------------- |
| `POST /api/admin/upload/init`   | 初始化上传           |
| `POST /api/admin/upload/chunk`  | 上传分片             |
| `POST /api/admin/upload/merge`  | 合并并执行安装或恢复 |
| `POST /api/admin/upload/cancel` | 取消上传             |

`purpose` 可选：

| 值       | 合并后的动作                  |
| -------- | ----------------------------- |
| `backup` | 校验备份并安排 2 秒后重启恢复 |
| `plugin` | 安装插件 ZIP                  |
| `theme`  | 安装主题 ZIP                  |

初始化：

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/upload/init" \
  -H "Content-Type: application/json" \
  -d '{
    "purpose": "plugin",
    "filename": "status-extension.zip",
    "size": 1234567
  }'
```

响应：

```json
{
  "status": "success",
  "message": "",
  "data": {
    "upload_id": "8b2d8a72-80b7-43c5-a57c-67c7a8f04c10",
    "chunk_size": 5242880
  }
}
```

上传分片：

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/upload/chunk" \
  -F "upload_id=<upload-id>" \
  -F "chunk_index=0" \
  -F "chunk_data=@chunk-0.bin"
```

除最后一片外，每片必须恰好为 `5242880` 字节。合并：

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/upload/merge" \
  -H "Content-Type: application/json" \
  -d '{"upload_id":"<upload-id>"}'
```

取消：

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/upload/cancel" \
  -H "Content-Type: application/json" \
  -d '{"upload_id":"<upload-id>"}'
```

### 5.14 备份

**接口：** `GET /api/admin/download/backup`

**响应：** `application/zip` 文件下载。

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -o backup.zip \
  "$BASE/api/admin/download/backup"
```

恢复使用 `POST /api/admin/upload/*`，并设置 `purpose: "backup"`。

### 5.15 节点文件管理

节点文件功能分为两层：

- 目录、属性和修改操作通过 JSON-RPC 调用，方法位于 `admin:*` 命名空间。
- 文件内容通过 HTTP 流接口上传、下载，避免把大文件放进 JSON-RPC 消息。

#### 5.15.1 操作一览

| 操作               | 调用方式 | 接口或方法                                       | 主要参数                                           |
| ------------------ | -------- | ------------------------------------------------ | -------------------------------------------------- |
| 列出文件系统根目录 | JSON-RPC | `admin:fileListRoots`                            | `uuid`                                             |
| 列出目录           | JSON-RPC | `admin:fileList`                                 | `uuid`、`path`                                     |
| 读取文件或目录属性 | JSON-RPC | `admin:fileStat`                                 | `uuid`、`path`                                     |
| 创建目录           | JSON-RPC | `admin:fileMkdir`                                | `uuid`、`path`、`mode?`                            |
| 删除文件或目录     | JSON-RPC | `admin:fileDelete`                               | `uuid`、`path`                                     |
| 移动或重命名       | JSON-RPC | `admin:fileMove`                                 | `uuid`、`source`、`destination`                    |
| 复制文件           | JSON-RPC | `admin:fileCopy`                                 | `uuid`、`source`、`destination`                    |
| 修改权限           | JSON-RPC | `admin:fileChmod`                                | `uuid`、`path`、`mode`                             |
| 修改属主或属组     | JSON-RPC | `admin:fileChown`                                | `uuid`、`path`、`uid?`、`gid?`、`owner?`、`group?` |
| 搜索路径或文件内容 | JSON-RPC | `admin:fileSearch`                               | `uuid`、`path`、`query`、`content?`                |
| 读取有界文件内容   | JSON-RPC | `admin:fileRead`                                 | `uuid`、`path`、`offset?`、`limit?`、`encoding?`   |
| 写入小文件内容     | JSON-RPC | `admin:fileWrite`                                | `uuid`、`path`、`content`、`encoding?`             |
| 创建临时传输令牌   | JSON-RPC | `admin:fileCreateTransferToken`                  | `uuid`、`path`、`action?`、`ttl_seconds?`          |
| 上传文件内容       | HTTP     | `POST /api/admin/client/:uuid/file/upload`       | `operation`                                        |
| 下载文件内容       | HTTP     | `GET/HEAD /api/admin/client/:uuid/file/download` | `path`                                             |
| 创建预览/传输令牌  | HTTP     | `GET /api/admin/client/:uuid/file/preview-token` | `path`、`action?`、`ttl_seconds?`                  |
| 令牌上传文件       | HTTP     | `POST/PUT /api/preview/client/:uuid/file/upload` | `preview_token`、`operation?`                      |

所有操作都要求目标 Agent 在线，并支持对应的文件操作能力。

#### 5.15.2 列出目录与读取属性

列出 Agent 暴露的文件系统根目录：

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/rpc2" \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "method": "admin:fileListRoots",
    "params": {
      "uuid": "<uuid>"
    },
    "id": 1
  }'
```

列出指定目录：

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/rpc2" \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "method": "admin:fileList",
    "params": {
      "uuid": "<uuid>",
      "path": "/var/log"
    },
    "id": 2
  }'
```

读取单个路径的属性：

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/rpc2" \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "method": "admin:fileStat",
    "params": {
      "uuid": "<uuid>",
      "path": "/var/log/syslog"
    },
    "id": 3
  }'
```

创建目录、移动或删除路径：

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/rpc2" \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "method": "admin:fileMkdir",
    "params": {
      "uuid": "<uuid>",
      "path": "/tmp/releases",
      "mode": "0755"
    },
    "id": 4
  }'

curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/rpc2" \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "method": "admin:fileMove",
    "params": {
      "uuid": "<uuid>",
      "source": "/tmp/package.tar.gz",
      "destination": "/tmp/releases/package.tar.gz"
    },
    "id": 5
  }'

curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/rpc2" \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "method": "admin:fileDelete",
    "params": {
      "uuid": "<uuid>",
      "path": "/tmp/releases/package.tar.gz"
    },
    "id": 6
  }'
```

完整的参数和结果说明见 [Admin RPC 节点文件操作](#_14-11-节点文件操作)。

#### 5.15.3 上传文件内容

**接口：** `POST /api/admin/client/:uuid/file/upload?operation=`

`operation` 可选：

| 值       | 请求                                                                 |
| -------- | -------------------------------------------------------------------- |
| `init`   | JSON：`{"path":"/tmp/file.bin","size":123456,"chunk_size":26214400}` |
| `chunk`  | 二进制请求体；Query：`upload_id`、`chunk_index`                      |
| `merge`  | JSON：`{"upload_id":"<upload-id>"}`                                  |
| `cancel` | Query：`upload_id`，也兼容 JSON：`{"upload_id":"<upload-id>"}`       |

初始化：

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/client/<uuid>/file/upload?operation=init" \
  -H "Content-Type: application/json" \
  -d '{
    "path": "/tmp/package.tar.gz",
    "size": 104857600,
    "chunk_size": 26214400
  }'
```

上传分片：

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/client/<uuid>/file/upload?operation=chunk&upload_id=<upload-id>&chunk_index=0" \
  --data-binary @chunk-0.bin
```

合并：

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/client/<uuid>/file/upload?operation=merge" \
  -H "Content-Type: application/json" \
  -d '{"upload_id":"<upload-id>"}'
```

#### 5.15.4 下载文件内容

**接口：**

- `GET /api/admin/client/:uuid/file/download?path=`
- `HEAD /api/admin/client/:uuid/file/download?path=`

支持单段 `Range` 请求，响应包含 `Accept-Ranges`、`Content-Range`、`ETag` 和 `X-Komari-Transfer-Chunk-Size`。

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -o package.tar.gz \
  "$BASE/api/admin/client/<uuid>/file/download?path=/tmp/package.tar.gz"

curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -H "Range: bytes=0-1048575" \
  -o part.bin \
  "$BASE/api/admin/client/<uuid>/file/download?path=/tmp/package.tar.gz"
```

#### 5.15.5 创建预览与传输令牌

**接口：** `GET /api/admin/client/:uuid/file/preview-token?path=&action=&ttl_seconds=`

| Query 参数    | 类型      | 默认       | 说明                                      |
| ------------- | --------- | ---------- | ----------------------------------------- |
| `path`        | `string`  | 必填       | 绑定的远端文件路径                        |
| `action`      | `string`  | `download` | `download` 或 `upload`                    |
| `ttl_seconds` | `integer` | `1800`     | 令牌有效期（秒），允许范围 `10`–`86400`   |

```json
{
  "status": "success",
  "message": "",
  "data": {
    "token": "0123456789abcdef0123456789abcdef0123456789abcdef",
    "action": "download",
    "expires_in": 1800,
    "expires_at": "2026-12-22T08:30:00Z"
  }
}
```

公开下载接口：

```text
GET /api/preview/client/:uuid/file/download?preview_token=<token>&filename=<ascii-name>
HEAD /api/preview/client/:uuid/file/download?preview_token=<token>&filename=<ascii-name>
```

```bash
curl -s \
  "$BASE/api/preview/client/<uuid>/file/download?preview_token=<token>&filename=report.docx"
```

公开上传接口（需要 `action=upload` 的令牌，单文件上限 `8 GiB`）：

- **分片上传（推荐）**：`POST /api/preview/client/:uuid/file/upload?preview_token=<token>&operation=init|chunk|merge|cancel`（流程与管理员上传接口一致，`init` 无需重复指定与令牌不同的 `path`）。
- **直传流**：`PUT /api/preview/client/:uuid/file/upload?preview_token=<token>` 或 `POST ...&operation=direct`，请求体为原始字节流。

### 5.16 节点终端

**接口：** `GET /api/admin/client/:uuid/terminal`

**协议：** WebSocket。

终端由浏览器侧 WebSocket、Agent 侧 WebSocket 和服务器内存中的 `request_id` 会话组成。浏览器侧连接：

```text
GET /api/admin/client/:uuid/terminal
```

Agent 侧反向连接：

```text
GET /api/clients/terminal?id=<request_id>
```

#### 5.16.1 新建会话

新建会话时不能提供 `request_id`，并且需要通过 2FA 校验（允许 Step-Up；具备 `terminal:access` Scope 的 API Key 豁免）。2FA code 可放在 Query、`X-2FA-Code` 请求头或 `X-Two-Factor-Code` 请求头中。

可选 Query 参数（`1.7.0` 起）：

| 参数                | 类型      | 默认   | 说明                                                               |
| ------------------- | --------- | ------ | ------------------------------------------------------------------ |
| `client_id`         | `string`  | -      | 浏览器实例标识，用于多标签页接管或关闭标签页时清理                 |
| `shell_integration` | `boolean` | `true` | 是否向 Agent 请求启用 Shell Integration；传 `0`/`false`/`no`/`off` 关闭 |
| `keepalive_seconds` | `integer` | `1800` | 断线保留时长（秒），钳制范围 `10`–`86400`；别名 `retention_seconds` |

```js
const params = new URLSearchParams();
params.set("2fa_code", "123456");

const ws = new WebSocket(
  `${location.origin.replace(/^http/, "ws")}/api/admin/client/${uuid}/terminal?${params}`,
);

ws.onmessage = (event) => {
  console.log(event.data);
};
```

服务端首条文本帧是 `assigned` 控制消息：

```json
{
  "type": "assigned",
  "request_id": "0e9f95c9f7f34b27a0ec85a818fec2b3"
}
```

:::warning 注意
Komari `1.6.2` 起首条消息由 `{ "request_id": "..." }` 改为带 `type` 的 `assigned` 控制帧。按 `type` 分发、忽略未知类型即可同时兼容新旧格式。
:::

此后二进制帧是终端内容，文本帧是控制消息，完整帧类型见 [Agent 终端帧](#_15-6-agent-终端帧)。

新建流程：

1. 浏览器连接管理员终端接口，服务端生成 `request_id` 并立即下发 `assigned`。
2. 服务端向对应 Agent 下发 `agent.terminal.request` 事件。
3. Agent 使用 Client Token 连接 `/api/clients/terminal?id=<request_id>`。
4. 浏览器和 Agent 两侧都连接后，服务端向浏览器下发 `ready`，开始双向转发终端数据。
5. Agent 离线或事件投递失败时，服务端直接下发 `terminate` 并关闭会话。

:::warning 注意
Komari `1.6.2` 起不再向浏览器写入 `Client offline!`、`等待被控端连接 waiting for agent...` 等纯文本提示——新协议下非 JSON 文本会被当作终端内容。请以 `assigned`、`ready`、`abort`、`terminate` 四种控制消息判断会话状态。
:::

#### 5.16.2 浏览器重连

浏览器 WebSocket 断开后，终端会话不会立即销毁。任一侧断开时，服务器会挂起转发并按会话保留时长保留会话（自 `1.7.0` 起默认为 **30 分钟**，可通过 `keepalive_seconds` / `retention_seconds` 在 `10s`–`24h` 范围内自定义；旧版本为 5 分钟），并向仍然在线的一方发送 `abort`。

重连时必须复用原来的 `request_id`：

```js
const params = new URLSearchParams();
params.set("request_id", requestId);

const ws = new WebSocket(
  `${location.origin.replace(/^http/, "ws")}/api/admin/client/${uuid}/terminal?${params}`,
);

ws.onmessage = (event) => {
  console.log(event.data);
};
```

重连规则：

- 浏览器重连不要求新的 2FA code。
- 普通管理员只能重连自己创建的会话；API Key 可以重连匹配 `uuid` 的任意会话。
- 重连成功后同样会收到 `assigned`；若 Agent 已在位，紧接着收到 `ready`。
- 服务端会重新通知 Agent 回连，在 Agent 就位前不发送 `ready`。
- 浏览器和 Agent 都重新连接后，取消清理定时器并继续转发。

同一 `request_id` 已被其他浏览器连接占用时，服务端会直接下发 `terminate` 并关闭连接而不是返回错误；非 WebSocket 探测请求则返回 `409` 和 `Terminal session is already attached`。若需要多标签页共用，可在新建与重连时带上相同的 `client_id` Query 参数，服务端会视为同一浏览器实例并允许接管。

如果 `request_id` 不存在或已经超过保留期，接口返回 `404` 和 `Terminal session not found`。此时不要继续使用旧 ID，需要重新创建会话并重新完成 2FA。

#### 5.16.3 Agent 重连

Agent WebSocket 断开后，服务器会按会话保留时长（默认 **30 分钟**）保留会话，并向仍然在线的浏览器下发 `abort`，同时立即重新下发 `agent.terminal.request` 以唤醒 Agent 回连。

恢复顺序是：

1. 浏览器保持在原连接上等待，或使用原 `request_id` 重新连接管理员终端接口。
2. 服务器重新向 Agent 下发 `agent.terminal.request`。
3. Agent 使用相同 Client Token 和原 `request_id` 连接：

```text
GET /api/clients/terminal?id=<request_id>
```

规则：

- Client Token 对应的 UUID 必须与会话目标节点一致。
- 会话必须在保留期内，否则服务端下发 `terminate` 并返回 `404 Session not found`。
- Agent 重连不会创建新的终端会话或更换 `request_id`。
- 浏览器尚未重新附加时，Agent 无法单独恢复会话。
- 浏览器和 Agent 都重新连接后，服务端下发 `ready` 并恢复双向转发。

#### 5.16.4 会话失效

浏览器和 Agent 中任一侧断开后会启动清理计时（默认 **30 分钟**）；两侧在期限内重新连接时取消计时。超过保留期仍未恢复时：

- 删除服务器内存中的终端会话。
- 向两端下发 `terminate` 并关闭连接。
- 原 `request_id` 失效，后续重连返回 `404`。

保留期内的会话可以通过 [终端会话恢复与无头 PTY](#_14-12-终端会话恢复与无头-pty) 中的 RPC 列出并主动终止。

### 5.17 2FA

:::warning 注意
`/api/admin/2fa/*` 所有接口自 `1.7.0` 起**仅允许交互式用户会话访问**，使用 API Key 调用将返回 `403`。
:::

| 方法     | 接口                                      | 说明                                                                 |
| -------- | ----------------------------------------- | -------------------------------------------------------------------- |
| `GET`    | `/api/admin/2fa/status`                   | 获取当前用户 2FA 状态、启用/最近使用时间、剩余恢复码数及 `step_up_expires_at` |
| `POST`   | `/api/admin/2fa/setup`                    | 发起绑定（10 分钟有效），返回 `setup_token`、`secret`、`manual_key`、`otpauth_url`、`qr_code`（Data URL） |
| `GET`    | `/api/admin/2fa/generate`                 | 兼容旧版：返回 PNG 二维码并设置 30 分钟 `2fa_secret` Cookie           |
| `POST`   | `/api/admin/2fa/enable`                   | 确认绑定：推荐 JSON `{ "setup_token": "...", "code": "123456" }`，也兼容旧版 `2fa_secret` Cookie + `?code=`；成功后返回 10 个一次性 `recovery_codes` 并授予 Step-Up |
| `POST`   | `/api/admin/2fa/verify`                   | 单独执行 Step-Up 验证（JSON `code` / `2fa_code` 或 `X-2FA-Code`），返回 5 分钟 `step_up_expires_at` |
| `DELETE` | `/api/admin/2fa/verify`                   | 主动撤销当前会话的 Step-Up 窗口                                       |
| `POST`   | `/api/admin/2fa/recovery-codes/regenerate` | 重新生成 10 个一次性恢复码（要求 2FA，允许 Step-Up）                 |
| `POST`   | `/api/admin/2fa/disable`                  | 停用 2FA（**严格验证**：不接受 Step-Up，接受新鲜 TOTP 或恢复码），成功后清空恢复码并吊销其他会话 |

```bash
# 发起绑定
curl -s -b cookies.txt -X POST "$BASE/api/admin/2fa/setup"

# 确认绑定
curl -s -b cookies.txt \
  -X POST "$BASE/api/admin/2fa/enable" \
  -H "Content-Type: application/json" \
  -d '{"setup_token":"<setup-token>","code":"123456"}'

# 停用 2FA（不接受 Step-Up，需传新鲜 TOTP 或恢复码）
curl -s -b cookies.txt \
  -X POST "$BASE/api/admin/2fa/disable" \
  -H "X-2FA-Code: 123456"
```

### 5.18 OAuth 绑定

:::warning 注意
`/api/admin/oauth2/*` 仅允许交互式用户会话 + 2FA 二次确认（允许 Step-Up），使用 API Key 调用返回 `403`。
:::

| 方法   | 接口                       | 说明                                                                 |
| ------ | -------------------------- | -------------------------------------------------------------------- |
| `POST` | `/api/admin/oauth2/bind`   | 初始化绑定意图（5 分钟有效）并返回 JSON `{ "auth_url": "..." }`，由前端跳转 |
| `POST` | `/api/admin/oauth2/unbind` | 解绑外部账号                                                         |

```bash
curl -s -b cookies.txt \
  -X POST "$BASE/api/admin/oauth2/bind" \
  -H "X-2FA-Code: 123456"

curl -s -b cookies.txt \
  -X POST "$BASE/api/admin/oauth2/unbind" \
  -H "X-2FA-Code: 123456"
```

### 5.19 用户与 GeoIP

#### 5.19.1 更新用户

**接口：** `POST /api/admin/update/user`

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/update/user" \
  -H "Content-Type: application/json" \
  -d '{
    "uuid": "<user-uuid>",
    "username": "admin"
  }'
```

修改密码时额外提供 `password` 与 `2fa_code`：

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/update/user" \
  -H "Content-Type: application/json" \
  -d '{
    "uuid": "<user-uuid>",
    "password": "NewPassword123",
    "2fa_code": "123456"
  }'
```

#### 5.19.2 更新 GeoIP 数据库与诊断测试

**接口：**

- `POST /api/admin/update/mmdb`：更新本地 MMDB GeoIP 数据库
- `GET /api/admin/test/geoip?ip=`：测试 GeoIP 查询（默认使用调用者 IP）
- `POST /api/admin/test/sendMessage`：发送一条测试通知

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/update/mmdb"
```

#### 5.19.3 Favicon

| 方法   | 接口                        | 说明                           |
| ------ | --------------------------- | ------------------------------ |
| `PUT`  | `/api/admin/update/favicon` | 上传 `favicon.ico`，最大 5 MiB |
| `POST` | `/api/admin/update/favicon` | 删除 favicon                   |

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X PUT "$BASE/api/admin/update/favicon" \
  --data-binary @favicon.ico

curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/update/favicon"
```

### 5.20 数据库维护

#### 5.20.1 数据库容量

**接口：** `GET /api/admin/database/size`

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  "$BASE/api/admin/database/size"
```

**响应：**

```json
{
  "status": "success",
  "message": "",
  "data": {
    "type": "sqlite",
    "size": 1048576,
    "main": {
      "driver": "sqlite",
      "location": "local",
      "size": 1048576,
      "action": "vacuum"
    },
    "monitoring": {
      "driver": "sqlite",
      "location": "local",
      "size": 2097152,
      "action": "vacuum"
    },
    "local_total": 3145728
  }
}
```

#### 5.20.2 压缩数据库

**接口：** `POST /api/admin/database/vacuum`

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/database/vacuum"
```

### 5.21 诊断 pprof

所有接口要求管理员身份。

| 方法  | 接口                                  | 说明                |
| ----- | ------------------------------------- | ------------------- |
| `GET` | `/api/admin/pprof/summary`            | 配置概览            |
| `GET` | `/api/admin/pprof/profile?seconds=10` | CPU profile，二进制 |
| `GET` | `/api/admin/pprof/trace?seconds=10`   | 执行 trace，二进制  |
| `GET` | `/api/admin/pprof/allocs`             | 内存分配 profile    |
| `GET` | `/api/admin/pprof/block`              | 阻塞 profile        |
| `GET` | `/api/admin/pprof/goroutine`          | goroutine profile   |
| `GET` | `/api/admin/pprof/heap`               | 堆 profile          |
| `GET` | `/api/admin/pprof/mutex`              | mutex profile       |
| `GET` | `/api/admin/pprof/threadcreate`       | 线程创建 profile    |

CPU profile 与 trace 支持 `seconds=1..30`；Runtime profile 可使用 `?format=text` 获取文本预览。当文本输出超过 `256 KiB` 预览上限时，接口不再返回 `413`，而是返回 `200 text/plain` 的截断摘要（最多 `64 KiB` / `30` 条完整堆栈块），并附带响应头 `X-Pprof-Truncated: true` 与 `X-Pprof-Preview-Mode: summary`；需要完整分析请下载 `.pprof` 二进制文件。

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -o cpu.pprof \
  "$BASE/api/admin/pprof/profile?seconds=10"

curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  "$BASE/api/admin/pprof/goroutine?format=text"
```

### 5.22 API Key 管理

:::warning 注意
`/api/admin/api-keys*` **仅允许交互式用户会话访问**，使用 API Key 调用返回 `403`。
:::

| 方法     | 接口                             | 2FA 要求 | 说明                                                                 |
| -------- | -------------------------------- | -------- | -------------------------------------------------------------------- |
| `GET`    | `/api/admin/api-keys`            | 否       | 列出全部 API Key 与 MCP OAuth 授权（`source`: `"api_key"` / `"mcp_oauth"`），同时返回全部可用 `scopes` 定义 |
| `POST`   | `/api/admin/api-keys`            | 是（允许 Step-Up） | 创建新 API Key（前缀 `kmk_`，仅返回一次明文 `secret`）；默认 `data_masking: true` |
| `PATCH`  | `/api/admin/api-keys/:id`        | 变更 `scopes` 或关闭 `data_masking` 时要求 | 更新名称、描述、`scopes`、`allowed_ips`（仅 `api_key`）、`data_masking`、`enabled`、过期时间 |
| `POST`   | `/api/admin/api-keys/:id/rotate` | 是（允许 Step-Up） | 轮换 API Key 密钥并仅返回一次新 `secret`（`mcp_oauth` 授权不支持轮换，需撤销后重新授权） |
| `DELETE` | `/api/admin/api-keys/:id`        | 否       | 删除 API Key 或撤销 MCP OAuth 授权                                   |

创建示例：

```bash
curl -s -b cookies.txt \
  -X POST "$BASE/api/admin/api-keys" \
  -H "Content-Type: application/json" \
  -H "X-2FA-Code: 123456" \
  -d '{
    "name": "readonly-monitor",
    "description": "CI diagnostics",
    "scopes": ["nodes:read", "tasks:read"],
    "allowed_ips": ["203.0.113.0/24"],
    "data_masking": true,
    "expires_in_days": 90
  }'
```

支持字段：`expires_in_days`（`<= 0` 表示不设置过期）、`expires_at`（RFC3339 时间戳）以及更新/轮换时的 `clear_expiration: true`。

MCP 与 OAuth 2.1 相关端点见 [16. MCP（Streamable HTTP 与 OAuth 2.1）](#_16-mcp-streamable-http-与-oauth-2-1)。

## 6. 引导模式接口

这些接口仅在安装、数据库恢复或数据库迁移模式中临时启用。

### 6.1 安装向导

| 方法   | 接口                         | 说明                     |
| ------ | ---------------------------- | ------------------------ |
| `GET`  | `/api/install/status`        | 安装状态                 |
| `POST` | `/api/install/complete`      | 创建管理员并写入初始设置 |
| `POST` | `/api/install/upload/init`   | 初始化备份恢复上传       |
| `POST` | `/api/install/upload/chunk`  | 上传恢复分片             |
| `POST` | `/api/install/upload/merge`  | 合并并安排恢复           |
| `POST` | `/api/install/upload/cancel` | 取消恢复上传             |

完成安装：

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

密码长度为 8 到 256 个字符，且必须同时包含大写字母、小写字母和数字。

### 6.2 数据库恢复

| 方法   | 接口                                  | 说明           |
| ------ | ------------------------------------- | -------------- |
| `GET`  | `/api/admin/database-recovery/auth`   | 可用登录方式   |
| `GET`  | `/api/admin/database-recovery/status` | 恢复状态       |
| `POST` | `/api/admin/database-recovery`        | 提交监控库 DSN |

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/database-recovery" \
  -H "Content-Type: application/json" \
  -d '{
    "dsn": "postgresql://user:pass@db:5432/komari"
  }'
```

### 6.3 数据库迁移向导

| 方法   | 接口                                    | 说明                  |
| ------ | --------------------------------------- | --------------------- |
| `GET`  | `/api/admin/database-migration/auth`    | 登录方式与迁移模式    |
| `GET`  | `/api/admin/database-migration/status`  | 迁移进度              |
| `POST` | `/api/admin/database-migration/start`   | 开始迁移              |
| `POST` | `/api/admin/database-migration/discard` | 丢弃历史 metrics 数据 |

Legacy 监控数据迁移：

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/database-migration/start" \
  -H "Content-Type: application/json" \
  -d '{
    "driver": "postgresql",
    "dsn": "postgresql://user:pass@db:5432/komari",
    "confirm_sqlite_risk": false,
    "confirm_large_dataset": false
  }'
```

Metric Store 结构升级模式使用空请求体开始迁移：

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  -X POST "$BASE/api/admin/database-migration/start" \
  -H "Content-Type: application/json" \
  -d '{}'
```

轮询进度：

```bash
curl -s \
  -H "Authorization: Bearer $KOMARI_API_KEY" \
  "$BASE/api/admin/database-migration/status"
```

状态字段包括 `mode`、`state`、`phase`、`progress`、`error`，以及对应模式下的行数、指标数、字节数等统计字段。

## 7. JSON-RPC 快速开始

### 7.1 Base URL

```text
http(s)://<komari-server>/api/rpc2
```

### 7.2 发起请求

```bash
export BASE="http://127.0.0.1:8080"

curl -s "$BASE/api/rpc2" \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "method": "public:getVersion",
    "params": {},
    "id": 1
  }'
```

响应：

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

### 7.3 使用 Session Cookie

管理员登录成功后，将服务端返回的 `session_token` 作为 Cookie 发送：

```bash
curl -s \
  -H "Cookie: session_token=<session-token>" \
  "$BASE/api/rpc2" \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "method": "admin:listClients",
    "params": {},
    "id": "clients"
  }'
```

### 7.4 使用 API Key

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

## 8. JSON-RPC 协议约定

### 8.1 Request

```json
{
  "jsonrpc": "2.0",
  "method": "common:getNodes",
  "params": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d"
  },
  "id": 1
}
```

| 字段      | 类型                       | 必填 | 说明                                 |
| --------- | -------------------------- | ---- | ------------------------------------ |
| `jsonrpc` | `string`                   | 是   | 固定为 `"2.0"`                       |
| `method`  | `string`                   | 是   | 完整方法名，例如 `admin:listClients` |
| `params`  | `object \| array`          | 否   | 命名参数或位置参数                   |
| `id`      | `string \| number \| null` | 否   | 请求标识，原样返回                   |

本文默认使用命名参数对象。位置参数也可使用：

```json
{
  "jsonrpc": "2.0",
  "method": "admin:getClient",
  "params": ["d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d"],
  "id": 2
}
```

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

### 8.4 Batch Request

POST 请求体可以是数组：

```bash
curl -s "$BASE/api/rpc2" \
  -H "Content-Type: application/json" \
  -d '[
    {
      "jsonrpc": "2.0",
      "method": "rpc.ping",
      "id": 1
    },
    {
      "jsonrpc": "2.0",
      "method": "rpc.version",
      "id": 2
    }
  ]'
```

响应也是数组，顺序与请求一致。

### 8.5 WebSocket

`GET /api/rpc2` 升级为 WebSocket。每条消息为单个 JSON-RPC 请求，服务端逐条返回响应。

```js
const ws = new WebSocket(`${location.origin.replace(/^http/, "ws")}/api/rpc2`);

ws.onopen = () => {
  ws.send(
    JSON.stringify({
      jsonrpc: "2.0",
      method: "rpc.ping",
      id: 1,
    }),
  );
};

ws.onmessage = (event) => {
  console.log(JSON.parse(event.data));
};
```

### 8.6 方法发现

```json
{
  "jsonrpc": "2.0",
  "method": "rpc.methods",
  "params": {
    "internal": true
  },
  "id": 1
}
```

## 9. JSON-RPC 鉴权与权限

### 9.1 身份来源

HTTP RPC 使用与 REST 相同的身份识别顺序：

```text
API Key > session_token Cookie > Client Token > 匿名访问
```

`/api/mcp` 额外接受 MCP OAuth 2.1 访问令牌（`Authorization: Bearer kmo_at_...`），其鉴权、Scope 与数据脱敏模型与 scoped API Key 相同，但限流桶独立于普通 API Key。

Client Token 支持：

```text
?token=<client-token>
?Authorization=<client-token>
Authorization: Bearer <client-token>
body.params.token
```

### 9.2 角色、Scope 与数据脱敏

| 角色     | 等级 | 说明       |
| -------- | ---- | ---------- |
| `guest`  | `0`  | 匿名访客   |
| `client` | `1`  | Agent 节点 |
| `admin`  | `2`  | 管理员     |

默认命名空间权限：

| Pattern    | 最低角色 |
| ---------- | -------- |
| `common:*` | `guest`  |
| `guest:*`  | `guest`  |
| `rpc.*`    | `guest`  |
| `rpc:*`    | `guest`  |
| `public:*` | `guest`  |
| `client:*` | `client` |
| `admin:*`  | `admin`  |
| `*`        | `admin`  |

#### API Key Scope

`admin:*` 方法除角色外还会检查 API Key 的 `scopes`（未显式登记的方法默认要求 `*`）：

| Scope                 | 分组            | 隐含 Scope    | 危险操作 |
| --------------------- | --------------- | ------------- | -------- |
| `nodes:read`          | `nodes`         | -             | 否       |
| `nodes:write`         | `nodes`         | `nodes:read`  | 否       |
| `tasks:read`          | `tasks`         | -             | 否       |
| `tasks:write`         | `tasks`         | `tasks:read`  | 否       |
| `exec:run`            | `operations`    | -             | 是       |
| `terminal:access`     | `operations`    | -             | 是       |
| `notifications:read`  | `notifications` | -             | 否       |
| `notifications:write` | `notifications` | `notifications:read` | 否 |
| `system:read`         | `system`        | -             | 否       |
| `system:write`        | `system`        | `system:read` | 是       |
| `*`                   | `admin`         | 以上全部      | 是       |

以下 RPC 方法为 **`UserSessionOnly`**（仅交互式管理员会话可调用，即使持有 `*` 的 API Key 也被拒绝）：

```text
admin:dbTables
admin:dbQuery
admin:dbExec
```

#### 数据脱敏（`data_masking`）

当调用方 API Key 或 MCP OAuth 授权开启 `data_masking`（新建默认 `true`）时，RPC 响应（含错误信息）会递归脱敏：密钥/令牌/密码、`remark`、`script`、`body`、`headers`、IP/CIDR、DSN、URL、自由文本中的私钥/Bearer/`kmk_` 密钥/IP 字面量以及 `columns/rows` 表格结果均会被替换为 `[REDACTED]` 或掩码形式（如 `203.*.*.*`）。唯一例外是 `admin:fileCreateTransferToken`（需要向调用方返回可用临时传输令牌与 URL）。

### 9.3 私有站点限制

在 RPC2 Dispatcher 内部，私有站点白名单允许匿名调用：

```text
public:getMe
public:getPublicSettings
public:getVersion
```

持有有效 `temp_key` 的匿名访客可继续调用 `public:*` 方法。但通过 HTTP/WS 访问 `/api/rpc2` 时，请求会先经过全局 `PrivateSiteMiddleware`，因此匿名访客仍需携带有效 `temp_key` Cookie 或先完成登录。`/api/mcp`、`/api/mcp/oauth/`、`/.well-known/oauth-`、`/.well-known/openid-configuration` 在全局白名单中放行，由各自处理器校验 `mcp_enabled` 与鉴权信息。

### 9.4 敏感操作

当前敏感 RPC 方法：

```text
admin:exec
admin:getAgentStartupConfig
admin:dbExec
```

- `admin:getAgentStartupConfig` 需要 Komari `1.6.0` 及以上版本，返回 Agent 完整启动参数（含凭据），按敏感操作处理。
- `admin:dbExec` 在 `1.7.0` 起标记为敏感操作且仅限交互式管理员会话。
- 管理员调用敏感方法时需通过 2FA 验证（允许 5 分钟 Step-Up 宽限窗口）。具备对应 Scope 的 API Key 调用 `admin:exec` / `admin:getAgentStartupConfig` 时豁免 2FA；未启用 2FA 的管理员账号也不需要额外 code。

2FA code 查找顺序：

1. `params.2fa_code`
2. `params.two_factor_code`
3. `params.otp`
4. `X-2FA-Code`
5. `X-Two-Factor-Code`
6. Query 参数 `2fa_code`、`two_factor_code` 或 `otp`

```json
{
  "jsonrpc": "2.0",
  "method": "admin:exec",
  "params": {
    "command": "uptime",
    "clients": ["d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d"],
    "2fa_code": "123456"
  },
  "id": 1
}
```

## 10. JSON-RPC 错误码

### 10.1 JSON-RPC 标准错误

| Code     | 名称             | 说明                  |
| -------- | ---------------- | --------------------- |
| `-32700` | `ParseError`     | JSON 解析失败         |
| `-32600` | `InvalidRequest` | JSON-RPC 请求结构无效 |
| `-32601` | `MethodNotFound` | 方法不存在            |
| `-32602` | `InvalidParams`  | 参数缺失或格式错误    |
| `-32603` | `InternalError`  | 服务端内部错误        |

### 10.2 Komari 错误

| Code     | 名称               | 说明               |
| -------- | ------------------ | ------------------ |
| `-32010` | `Cancelled`        | 操作已取消         |
| `-32011` | `DeadlineExceeded` | 操作超时           |
| `-32021` | `Aborted`          | 并发冲突或事务中断 |
| `-32022` | `OutOfRange`       | 数值或索引越界     |
| `-32040` | `Unauthenticated`  | 未认证             |
| `-32041` | `PermissionDenied` | 权限不足           |
| `-32044` | `NotFound`         | 资源不存在         |
| `-32045` | `AlreadyExists`    | 资源已存在         |
| `-32050` | `Unimplemented`    | 尚未实现           |
| `-32051` | `Unavailable`      | 依赖服务不可用     |
| `-32052` | `DataLoss`         | 不可恢复的数据丢失 |

### 10.3 HTTP 状态映射

JSON-RPC 直连始终返回 HTTP `200`；REST 桥接接口按错误码映射：

| JSON-RPC Code                                   | HTTP  |
| ----------------------------------------------- | ----- |
| `InvalidParams`、`InvalidRequest`、`ParseError` | `400` |
| `PermissionDenied`、`Unauthenticated`           | `401` |
| `NotFound`                                      | `404` |
| `AlreadyExists`                                 | `409` |
| `DeadlineExceeded`                              | `504` |
| `Unavailable`                                   | `503` |
| `Unimplemented`                                 | `501` |
| `Cancelled`                                     | `408` |
| 其他                                            | `500` |

## 11. Internal RPC

内部方法使用 `rpc.` 前缀，guest 可访问。

### 11.1 `rpc.ping`

健康检查，返回 `"pong"`。

```json
{
  "jsonrpc": "2.0",
  "method": "rpc.ping",
  "id": 1
}
```

### 11.2 `rpc.version`

返回 JSON-RPC 协议版本 `"2.0"`。

```json
{
  "jsonrpc": "2.0",
  "method": "rpc.version",
  "id": 1
}
```

### 11.3 `rpc.methods`

**参数：**

| 字段       | 类型      | 默认    | 说明                      |
| ---------- | --------- | ------- | ------------------------- |
| `internal` | `boolean` | `false` | 是否包含 `rpc.*` 内部方法 |

```json
{
  "jsonrpc": "2.0",
  "method": "rpc.methods",
  "params": {
    "internal": true
  },
  "id": 1
}
```

### 11.4 `rpc.help`

**参数：**

| 字段     | 类型     | 说明                                 |
| -------- | -------- | ------------------------------------ |
| `method` | `string` | 指定方法名；省略时返回全部方法元数据 |

```json
{
  "jsonrpc": "2.0",
  "method": "rpc.help",
  "params": {
    "method": "admin:addClient"
  },
  "id": 1
}
```

## 12. Common RPC

### 12.1 `common:getNodes`

**参数：**

| 字段   | 类型     | 必填 | 说明                                  |
| ------ | -------- | ---- | ------------------------------------- |
| `uuid` | `string` | 否   | 指定节点 UUID；省略时返回全部可见节点 |

指定节点：

```json
{
  "jsonrpc": "2.0",
  "method": "common:getNodes",
  "params": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d"
  },
  "id": 1
}
```

**返回：** 单个 `Client` 或 `{ [uuid]: Client }`。非管理员看不到 Hidden 节点，敏感字段会被清空。

### 12.2 `common:getNodesLatestStatus`

**参数：**

| 字段    | 类型       | 必填 | 说明                       |
| ------- | ---------- | ---- | -------------------------- |
| `uuid`  | `string`   | 否   | 单个节点 UUID              |
| `uuids` | `string[]` | 否   | 多个节点 UUID；`uuid` 优先 |

```json
{
  "jsonrpc": "2.0",
  "method": "common:getNodesLatestStatus",
  "params": {
    "uuids": ["d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d"]
  },
  "id": 1
}
```

**返回：** 单个状态对象或 `{ [uuid]: Status }`。状态包含 CPU、内存、磁盘、网络、在线状态及 Ping 统计。

### 12.3 `common:getMe`

返回当前身份的详细状态。

```json
{
  "jsonrpc": "2.0",
  "method": "common:getMe",
  "id": 1
}
```

### 12.4 `common:getPublicInfo`

返回公开站点信息。

```json
{
  "jsonrpc": "2.0",
  "method": "common:getPublicInfo",
  "id": 1
}
```

### 12.5 `common:getVersion`

返回服务端版本与构建 Hash。

```json
{
  "jsonrpc": "2.0",
  "method": "common:getVersion",
  "id": 1
}
```

### 12.6 `common:getNodeRecentStatus`

**参数：**

| 字段   | 类型     | 必填 | 说明        |
| ------ | -------- | ---- | ----------- |
| `uuid` | `string` | 是   | Client UUID |

```json
{
  "jsonrpc": "2.0",
  "method": "common:getNodeRecentStatus",
  "params": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d"
  },
  "id": 1
}
```

**返回：** `{ count, records }`，数据来自内存中的最近上报。

### 12.7 `common:getRecords`

**参数：**

| 字段        | 类型      | 默认     | 说明                                                                                            |
| ----------- | --------- | -------- | ----------------------------------------------------------------------------------------------- |
| `type`      | `string`  | `load`   | `load` 或 `ping`                                                                                |
| `uuid`      | `string`  | 全部     | Client UUID                                                                                     |
| `hours`     | `integer` | `1`      | 回溯小时数；未提供 `start`、`end` 时使用                                                        |
| `start`     | `string`  | -        | RFC3339 时间，必须带时区                                                                        |
| `end`       | `string`  | 当前时间 | RFC3339 时间，必须带时区                                                                        |
| `load_type` | `string`  | -        | `cpu`、`gpu`、`ram`、`swap`、`load`、`temp`、`disk`、`network`、`process`、`connections`、`all` |
| `task_id`   | `integer` | `-1`     | Ping Task ID                                                                                    |
| `maxCount`  | `integer` | `4000`   | 最大返回点数；`-1` 表示不限制                                                                   |

负载记录：

```json
{
  "jsonrpc": "2.0",
  "method": "common:getRecords",
  "params": {
    "type": "load",
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d",
    "load_type": "cpu",
    "hours": 6,
    "maxCount": 1000
  },
  "id": 1
}
```

Ping 记录：

```json
{
  "jsonrpc": "2.0",
  "method": "common:getRecords",
  "params": {
    "type": "ping",
    "task_id": 1,
    "start": "2026-09-16T00:00:00+08:00",
    "end": "2026-09-16T12:00:00+08:00"
  },
  "id": 2
}
```

## 13. Public RPC

Public 方法对 guest 开放，返回内容会自动过滤 Hidden 节点和敏感字段。

### 13.1 `public:getMe`

未登录返回 Guest 占位；已登录返回用户名、UUID、SSO 和 2FA 状态。

```json
{
  "jsonrpc": "2.0",
  "method": "public:getMe",
  "id": 1
}
```

### 13.2 `public:getNodesInformation`

返回可见节点基础信息。

```json
{
  "jsonrpc": "2.0",
  "method": "public:getNodesInformation",
  "id": 1
}
```

### 13.3 `public:getPublicSettings`

返回公开站点设置。

```json
{
  "jsonrpc": "2.0",
  "method": "public:getPublicSettings",
  "id": 1
}
```

### 13.4 `public:getVersion`

返回公开版本信息。

```json
{
  "jsonrpc": "2.0",
  "method": "public:getVersion",
  "id": 1
}
```

### 13.5 `public:getClientRecentRecords`

**参数：**

| 字段   | 类型     | 必填 | 说明        |
| ------ | -------- | ---- | ----------- |
| `uuid` | `string` | 是   | Client UUID |

```json
{
  "jsonrpc": "2.0",
  "method": "public:getClientRecentRecords",
  "params": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d"
  },
  "id": 1
}
```

### 13.6 `public:getRecordsByUUID`

**参数：**

| 字段        | 类型               | 必填 | 默认 | 说明         |
| ----------- | ------------------ | ---- | ---- | ------------ |
| `uuid`      | `string`           | 是   | -    | Client UUID  |
| `load_type` | `string`           | 否   | 全部 | 记录字段投影 |
| `hours`     | `string \| number` | 否   | `4`  | 回溯小时数   |

```json
{
  "jsonrpc": "2.0",
  "method": "public:getRecordsByUUID",
  "params": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d",
    "load_type": "ram",
    "hours": 4
  },
  "id": 1
}
```

**返回：** `{ records, count, load_type? }`，可能附加 `gpu_devices` 与 `has_gpu_data`。

### 13.7 `public:getPingRecords`

**参数：**

| 字段      | 类型               | 必填     | 默认 | 说明         |
| --------- | ------------------ | -------- | ---- | ------------ |
| `uuid`    | `string`           | 条件必填 | -    | Client UUID  |
| `task_id` | `string \| number` | 条件必填 | -    | Ping Task ID |
| `hours`   | `string \| number` | 否       | `4`  | 回溯小时数   |

`uuid` 与 `task_id` 至少提供一个。

```json
{
  "jsonrpc": "2.0",
  "method": "public:getPingRecords",
  "params": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d",
    "hours": 4
  },
  "id": 1
}
```

**返回：** `{ count, basic_info?, records, tasks? }`。

`public:getPingRecords` 和 `common:getRecords`（`type=ping`）的 `records` 保留每个时间桶最后一次探测值，失败时为 `-1`。`count` 是返回的图表点数。`basic_info` 和 `tasks` 汇总可见节点的全部探测，抽样上限不影响丢包率或延迟统计。

### 13.8 `public:getPublicPingTasks`

```json
{
  "jsonrpc": "2.0",
  "method": "public:getPublicPingTasks",
  "id": 1
}
```

**返回：** `{ id, weight, name, clients, default_on, type, interval }[]`。

### 13.9 `public:listMetricDefinitions`

返回所有指标定义和保留策略。

```json
{
  "jsonrpc": "2.0",
  "method": "public:listMetricDefinitions",
  "id": 1
}
```

### 13.10 `public:queryMetrics`

**参数：**

| 字段                        | 类型       | 默认          | 说明                                                   |
| --------------------------- | ---------- | ------------- | ------------------------------------------------------ |
| `metric_key`                | `string`   | -             | 单个指标名                                             |
| `metric_keys`               | `string[]` | -             | 多个指标名                                             |
| `metrics`                   | `string[]` | -             | `metric_keys` 的别名                                   |
| `entity_id`                 | `string`   | 全部可见节点  | 单个实体 UUID                                          |
| `entity_ids`                | `string[]` | 全部可见节点  | 多个实体 UUID                                          |
| `start` / `start_time`      | `string`   | `end - hours` | RFC3339 时间                                           |
| `end` / `end_time`          | `string`   | 当前时间      | RFC3339 时间                                           |
| `hours`                     | `number`   | `4`           | 回溯小时数                                             |
| `tags`                      | `object`   | -             | 标签过滤                                               |
| `fill_empty`                | `boolean`  | `false`       | 是否插入空点                                           |
| `max_points`                | `integer`  | `500`         | 每个 series 最大点数                                   |
| `points_by_metric`          | `object`   | -             | 按指标覆盖点数                                         |
| `max_points_by_metric`      | `object`   | -             | 按指标覆盖点数                                         |
| `aggregation` / `algorithm` | `string`   | `avg`         | `avg`、`min`、`max`、`last`、`p50`、`p99`、`stddev` 等 |
| `aggregation_by_metric`     | `object`   | -             | 按指标覆盖聚合                                         |
| `algorithm_by_metric`       | `object`   | -             | 按指标覆盖聚合                                         |

```json
{
  "jsonrpc": "2.0",
  "method": "public:queryMetrics",
  "params": {
    "metric_keys": ["cpu", "ram"],
    "entity_ids": ["d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d"],
    "hours": 12,
    "max_points": 300,
    "aggregation": "avg",
    "fill_empty": true
  },
  "id": 1
}
```

**返回：**

```json
{
  "start": "2026-09-15T20:30:00Z",
  "end": "2026-09-16T08:30:00Z",
  "server_downsample_default": true,
  "default_points": 500,
  "series": [],
  "count": 0
}
```

### 13.11 `public:getPingMetricStats`

**参数：**

| 字段                   | 类型               | 默认          | 说明           |
| ---------------------- | ------------------ | ------------- | -------------- |
| `uuid` / `entity_id`   | `string`           | 全部可见节点  | 单个节点       |
| `entity_ids`           | `string[]`         | 全部可见节点  | 多个节点       |
| `task_id`              | `string \| number` | 全部任务      | 单个 Ping Task |
| `task_ids`             | `array`            | 全部任务      | 多个 Ping Task |
| `start` / `start_time` | `string`           | `end - hours` | RFC3339 时间   |
| `end` / `end_time`     | `string`           | 当前时间      | RFC3339 时间   |
| `hours`                | `number`           | `4`           | 回溯小时数     |
| `max_points`           | `integer`          | `500`         | 最大聚合点数   |

```json
{
  "jsonrpc": "2.0",
  "method": "public:getPingMetricStats",
  "params": {
    "entity_id": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d",
    "task_id": 1,
    "hours": 24
  },
  "id": 1
}
```

**返回：** `{ start, end, interval_seconds, stats, count }`。

`total` 包含失败探测，`valid` 只统计成功探测，`loss` 以百分比表示。延迟统计保留 0 ms，排除失败探测。标准差按整个时间范围的成功探测计算。P50 和 P99 根据合并后的延迟分布估算。旧版压缩数据可能无法精确还原最小成功延迟。

## 14. Admin RPC

Admin 方法仅管理员可调用。下列示例均可通过 `/api/rpc2`、session Cookie 或 API Key 调用。

### 14.1 节点管理

#### `admin:addClient`

**参数：**

| 字段   | 类型     | 必填 | 说明     |
| ------ | -------- | ---- | -------- |
| `name` | `string` | 否   | 节点名称 |

```json
{
  "jsonrpc": "2.0",
  "method": "admin:addClient",
  "params": {
    "name": "Tokyo-01"
  },
  "id": 1
}
```

**返回：** `{ uuid, token }`。

#### `admin:editClient`

**参数：** `uuid` 加任意可更新节点字段。

```json
{
  "jsonrpc": "2.0",
  "method": "admin:editClient",
  "params": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d",
    "name": "Tokyo-01",
    "hidden": false,
    "weight": 10
  },
  "id": 1
}
```

#### `admin:removeClient`

```json
{
  "jsonrpc": "2.0",
  "method": "admin:removeClient",
  "params": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d"
  },
  "id": 1
}
```

#### `admin:getClient`

```json
{
  "jsonrpc": "2.0",
  "method": "admin:getClient",
  "params": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d"
  },
  "id": 1
}
```

#### `admin:listClients`

```json
{
  "jsonrpc": "2.0",
  "method": "admin:listClients",
  "id": 1
}
```

#### `admin:getClientToken`

```json
{
  "jsonrpc": "2.0",
  "method": "admin:getClientToken",
  "params": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d"
  },
  "id": 1
}
```

**返回：** `{ token }`。

#### `admin:clearRecords`

清除全部负载记录。

```json
{
  "jsonrpc": "2.0",
  "method": "admin:clearRecords",
  "id": 1
}
```

#### `admin:clearAllRecords`

清除负载记录与 Ping 记录。

```json
{
  "jsonrpc": "2.0",
  "method": "admin:clearAllRecords",
  "id": 1
}
```

#### `admin:orderClients`

支持直接传 `{ "<uuid>": <weight> }` 或包裹对象 `{ "order": { "<uuid>": <weight> } }`。

```json
{
  "jsonrpc": "2.0",
  "method": "admin:orderClients",
  "params": {
    "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d": 10,
    "f9c41c25-8b87-44bc-99c7-536d36a2cc3a": 20
  },
  "id": 1
}
```

#### 流量周期与校准 RPC

| 方法                              | 参数                                                                                              | 返回                                 |
| --------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `admin:getClientTraffic`          | `{ uuid, check_agent_config? }`                                                                   | 周期配置、当前用量、配额与可选 Agent `month_rotate` 检测结果 |
| `admin:updateClientTrafficConfig` | `{ uuid, mode, reset_day?, reset_time?, interval_days?, anchor_date?, anchor_at?, timezone?, traffic_limit?, traffic_limit_type?, preserve_current_usage? }` | `null` |
| `admin:calibrateClientTraffic`    | `{ uuid, target_up?, target_down?, target_total?, delta_up?, delta_down?, suppress_alert?, note? }` | `{ before, after, calibration }`     |
| `admin:resetClientTrafficCycle`   | `{ uuid, note? }`                                                                                 | `null`                               |

`reset_time` 为月周期重置时间（严格 `HH:mm:ss`，默认 `"00:00:00"`）；`mode` 取值 `agent`、`monthly`、`fixed_days`、`manual`。详细约束见 [5.1.8 流量周期与校准](#_5-1-8-流量周期与校准)。

### 14.2 会话与设置

| 方法                       | 参数              | 返回                                         |
| -------------------------- | ----------------- | -------------------------------------------- |
| `admin:getSessions`        | -                 | `{ current: "sess_...", data: SessionInfo[] }` |
| `admin:deleteSession`      | `{ session \| id }` | `null`                                     |
| `admin:deleteAllSessions`  | -                 | `null`                                       |
| `admin:getSettings`        | -                 | 设置对象                                     |
| `admin:editSettings`       | 部分设置键值      | `null` 或 `{ restart_required, guide_path }` |

删除会话：

```json
{
  "jsonrpc": "2.0",
  "method": "admin:deleteSession",
  "params": {
    "session": "sess_0123456789abcdef01234567"
  },
  "id": 1
}
```

更新设置：

```json
{
  "jsonrpc": "2.0",
  "method": "admin:editSettings",
  "params": {
    "sitename": "Komari Monitor",
    "private_site": true
  },
  "id": 2
}
```

### 14.3 远程任务

| 方法                           | 参数                                                         | 返回                                                                               |
| ------------------------------ | ------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| `admin:getTasks`               | -                                                            | 任务及结果列表                                                                     |
| `admin:getTaskById`            | `{ task_id }`                                                | 单条任务                                                                           |
| `admin:getTasksByClientId`     | `{ uuid }`                                                   | 节点任务列表                                                                       |
| `admin:getTaskResultsByTaskId` | `{ task_id }`                                                | 结果列表                                                                           |
| `admin:getSpecificTaskResult`  | `{ task_id, uuid }`                                          | 单条结果                                                                           |
| `admin:exec`                   | `{ command, clients, wait_seconds?, max_output_bytes?, 2fa_code? }` | 异步：`{ task_id, clients, queued_clients }`；同步额外含 `offline_clients`, `completed`, `timed_out`, `results` |

执行命令：

```json
{
  "jsonrpc": "2.0",
  "method": "admin:exec",
  "params": {
    "command": "uptime",
    "clients": ["d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d"],
    "2fa_code": "123456"
  },
  "id": 1
}
```

查询结果：

```json
{
  "jsonrpc": "2.0",
  "method": "admin:getTaskResultsByTaskId",
  "params": {
    "task_id": "7cS2QmW8xKp4nA1v"
  },
  "id": 2
}
```

### 14.4 Ping 任务

| 方法                    | 参数                                                      | 返回          |
| ----------------------- | --------------------------------------------------------- | ------------- |
| `admin:addPingTask`     | `{ name, target, type, interval, clients?, default_on? }` | `{ task_id }` |
| `admin:deletePingTask`  | `{ id: number[] }`                                        | `null`        |
| `admin:editPingTask`    | `{ tasks: PingTask[] }`                                   | `null`        |
| `admin:getAllPingTasks` | -                                                         | `PingTask[]`  |
| `admin:orderPingTask`   | `{ [id]: weight }` 或 `{ order: { [id]: weight } }`       | `null`        |

```json
{
  "jsonrpc": "2.0",
  "method": "admin:addPingTask",
  "params": {
    "name": "Cloudflare",
    "target": "1.1.1.1",
    "type": "icmp",
    "interval": 60,
    "clients": ["d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d"],
    "default_on": false
  },
  "id": 1
}
```

### 14.5 通知

| 方法                                       | 参数                      | 返回                            |
| ------------------------------------------ | ------------------------- | ------------------------------- |
| `admin:listNotificationChannels`           | -                         | `NotificationChannelInfo[]`     |
| `admin:getNotificationChannelConfiguration`| `{ id }`                  | `{ configuration, data }`       |
| `admin:setNotificationChannelConfiguration`| `{ id, data }`            | `null`                          |
| `admin:listOfflineNotifications`           | -                         | `OfflineNotification[]`         |
| `admin:editOfflineNotification`            | `OfflineNotification[]` 或 `{ notifications: [...] }` | `null`                      |
| `admin:enableOfflineNotification`          | `string[]` 或 `{ uuids: string[] }`       | `null`                          |
| `admin:disableOfflineNotification`         | `string[]` 或 `{ uuids: string[] }`       | `null`                          |
| `admin:sendNotification`                   | `{ event: EventMessage }` | `null`                          |

保存通知渠道配置：

```json
{
  "jsonrpc": "2.0",
  "method": "admin:setNotificationChannelConfiguration",
  "params": {
    "id": "webhook",
    "data": {
      "url": "https://example.com/hook",
      "method": "POST"
    }
  },
  "id": 1
}
```

发送通知：

```json
{
  "jsonrpc": "2.0",
  "method": "admin:sendNotification",
  "params": {
    "event": {
      "event": "Custom",
      "clients": [],
      "time": "2026-09-16T08:30:00Z",
      "message": "Custom notification",
      "emoji": ""
    }
  },
  "id": 2
}
```

### 14.6 Provider

| 方法                    | 参数                 | 返回                    |
| ----------------------- | -------------------- | ----------------------- |
| `admin:getOidcProvider` | `{ provider? }`      | Provider 配置或模板列表 |
| `admin:setOidcProvider` | `{ name, addition }` | `{ message }`           |

```json
{
  "jsonrpc": "2.0",
  "method": "admin:setOidcProvider",
  "params": {
    "name": "github",
    "addition": "{\"client_id\":\"...\",\"client_secret\":\"...\"}"
  },
  "id": 1
}
```

### 14.7 数据库

:::warning 注意
`admin:dbQuery`、`admin:dbExec`、`admin:dbTables` **仅限交互式管理员会话调用**（所有 API Key 均被拒绝）；其中 `admin:dbExec` 为敏感操作（要求 2FA，允许 Step-Up）。
:::

| 方法                    | 参数                                | 返回             |
| ----------------------- | ----------------------------------- | ---------------- |
| `admin:getDatabaseSize` | -                                   | 主库与监控库容量 |
| `admin:vacuumDatabase`  | -                                   | 回收空间结果     |
| `admin:dbQuery`         | `{ database?, sql, args?, limit? }` | 查询结果（单语句只读 `SELECT`/`WITH`/`EXPLAIN`/`VALUES`/`SHOW`/`DESCRIBE`/`DESC`，走只读连接） |
| `admin:dbExec`          | `{ database?, sql, args? }`         | 执行结果         |
| `admin:dbTables`        | `{ database? }`                     | 表名列表         |

`database` 可选 `main` 或 `metrics`，默认 `main`。

查询：

```json
{
  "jsonrpc": "2.0",
  "method": "admin:dbQuery",
  "params": {
    "database": "main",
    "sql": "SELECT uuid, name FROM clients WHERE hidden = ? LIMIT ?",
    "args": [false, 10],
    "limit": 100
  },
  "id": 1
}
```

**返回：**

```json
{
  "database": "main",
  "driver": "sqlite",
  "columns": ["uuid", "name"],
  "rows": [],
  "row_count": 0,
  "truncated": false
}
```

### 14.8 系统与诊断

| 方法                    | 参数                                        | 返回                       |
| ----------------------- | ------------------------------------------- | -------------------------- |
| `admin:getLogs`         | `{ limit?, page?, msg_type?, q? }`          | `{ logs, total }`          |
| `admin:testSendMessage` | -                                           | `null`                     |
| `admin:testGeoip`       | `{ ip? }`                                   | GeoIP 记录                 |
| `admin:getLastRunVersion`| -                                          | `{ last_run_version }`     |

`q` 参数需要 Komari `1.6.2` 及以上版本；更早版本只接受 `limit`、`page` 和 `msg_type`。

```json
{
  "jsonrpc": "2.0",
  "method": "admin:getLogs",
  "params": {
    "limit": "20",
    "page": "1",
    "msg_type": "login"
  },
  "id": 1
}
```

关键词搜索（匹配消息内容、IP 或 UUID）：

```json
{
  "jsonrpc": "2.0",
  "method": "admin:getLogs",
  "params": {
    "limit": "20",
    "q": "Tokyo-01"
  },
  "id": 1
}
```

### 14.9 插件

| 方法                           | 参数                            | 返回                                    |
| ------------------------------ | ------------------------------- | --------------------------------------- |
| `admin:listPlugins`            | -                               | `Plugin[]`                              |
| `admin:setPluginEnabled`       | `{ short, enabled, approved? }` | `null` 或 `{ requires_approval: true }` |
| `admin:getPluginLogs`          | `{ short }`                     | `{ logs }`                              |
| `admin:deletePlugin`           | `{ short }`                     | `null`                                  |
| `admin:getPluginConfiguration` | `{ short }`                     | `{ configuration, data }`               |
| `admin:setPluginConfiguration` | `{ short, data }`               | `null`                                  |

```json
{
  "jsonrpc": "2.0",
  "method": "admin:setPluginEnabled",
  "params": {
    "short": "status-extension",
    "enabled": true,
    "approved": true
  },
  "id": 1
}
```

### 14.10 Metrics 定义与迁移

| 方法                             | 参数                              | 返回                  |
| -------------------------------- | --------------------------------- | --------------------- |
| `admin:listMetricDefinitions`    | -                                 | 指标定义列表          |
| `admin:updateMetricDefinition`   | `{ name, retention_days }`        | 更新后的定义          |
| `admin:getMetricMigrationStatus` | -                                 | 迁移状态              |
| `admin:startMetricMigration`     | `{ source_driver?, source_dsn? }` | `{ status, message }` |
| `admin:cancelMetricMigration`    | -                                 | `{ status, message }` |

```json
{
  "jsonrpc": "2.0",
  "method": "admin:updateMetricDefinition",
  "params": {
    "name": "cpu",
    "retention_days": 30
  },
  "id": 1
}
```

`retention_days: 0` 会异步删除该指标历史数据。

### 14.11 节点文件操作

节点文件功能采用控制面与数据面分离：

- 目录、属性和修改操作通过本节 RPC 提供。
- 文件内容上传与下载通过 HTTP 流接口提供，见 [HTTP 节点文件管理](#_5-15-节点文件管理)。
- 所有 RPC 都要求管理员身份，并要求目标 Agent 在线且支持文件操作。

#### 14.11.1 操作一览

| 方法                  | 参数                                         | 返回               | 说明                    |
| --------------------- | -------------------------------------------- | ------------------ | ----------------------- |
| `admin:fileListRoots` | `{ uuid }`                                   | 文件系统根目录列表 | 获取 Agent 暴露的根目录 |
| `admin:fileList`      | `{ uuid, path }`                             | 目录内容           | 列出指定目录            |
| `admin:fileStat`      | `{ uuid, path }`                             | 文件元数据         | 读取文件或目录属性      |
| `admin:fileMkdir`     | `{ uuid, path, mode? }`                      | Agent 操作结果     | 创建目录                |
| `admin:fileDelete`    | `{ uuid, path }`                             | Agent 操作结果     | 删除文件或目录          |
| `admin:fileMove`      | `{ uuid, source, destination }`              | Agent 操作结果     | 移动或重命名            |
| `admin:fileCopy`      | `{ uuid, source, destination }`              | Agent 操作结果     | 复制文件                |
| `admin:fileChmod`     | `{ uuid, path, mode }`                       | Agent 操作结果     | 修改权限                |
| `admin:fileChown`     | `{ uuid, path, uid?, gid?, owner?, group? }` | Agent 操作结果     | 修改属主或属组          |
| `admin:fileSearch`              | `{ uuid, path, query, content? }`                    | 搜索结果                 | 搜索路径或文件内容                                               |
| `admin:fileRead`                | `{ uuid, path, offset?, limit?, encoding? }`         | `{ path, offset, bytes_read, total_size, eof, encoding, utf8_valid?, content }` | 有界读取（默认 `64 KiB`、上限 `1 MiB`；负 `offset` 从末尾读取；`utf8`/`base64`） |
| `admin:fileWrite`               | `{ uuid, path, content, encoding? }`                 | `{ path, bytes_written, encoding }` | 写入/覆盖小文件（上限 `4 MiB`；`utf8`/`base64`）                 |
| `admin:fileCreateTransferToken` | `{ uuid, path, action?, ttl_seconds? }`              | `{ token, action, uuid, path, expires_in, expires_at, url, relative_url, max_upload_bytes, recommended_chunk_size, guide }` | 生成临时 HTTP 上传/下载令牌（默认 `1800s`，范围 `10..86400`）     |

参数约束：

| 方法                            | 约束                                                                  |
| ------------------------------- | --------------------------------------------------------------------- |
| `admin:fileListRoots`           | `uuid` 必填                                                           |
| `admin:fileList`                | `uuid`、非空 `path` 必填                                              |
| `admin:fileStat`                | `uuid`、非空 `path` 必填                                              |
| `admin:fileMkdir`               | `uuid`、非空 `path` 必填；`mode` 可选                                 |
| `admin:fileDelete`              | `uuid`、非空 `path` 必填                                              |
| `admin:fileMove`                | `uuid`、非空 `source`、非空 `destination` 必填                        |
| `admin:fileCopy`                | `uuid`、非空 `source`、非空 `destination` 必填                        |
| `admin:fileChmod`               | `uuid`、非空 `path`、非空 `mode` 必填                                 |
| `admin:fileChown`               | `uuid`、非空 `path` 必填；`uid`、`gid`、`owner`、`group` 至少提供一个 |
| `admin:fileSearch`              | `uuid`、非空 `path`、非空 `query` 必填；`content` 可选                |
| `admin:fileRead`                | `uuid`、非空 `path` 必填；`encoding` 为 `utf8` 或 `base64`            |
| `admin:fileWrite`               | `uuid`、非空 `path`、`content` 必填；解码后不超过 `4 MiB`             |
| `admin:fileCreateTransferToken` | `uuid`、非空 `path` 必填；`action` 为 `download` 或 `upload`          |

#### 14.11.2 列出根目录

```json
{
  "jsonrpc": "2.0",
  "method": "admin:fileListRoots",
  "params": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d"
  },
  "id": 1
}
```

不同 Agent 平台返回的根目录结构可能不同。Windows Agent 通常返回盘符，Unix Agent 通常返回根目录或可用挂载点。

#### 14.11.3 列出目录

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

返回内容由 Agent 定义，通常包含目录项的名称、路径、目录标记、大小、权限和修改时间。

#### 14.11.4 读取属性

```json
{
  "jsonrpc": "2.0",
  "method": "admin:fileStat",
  "params": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d",
    "path": "/var/log/syslog"
  },
  "id": 1
}
```

下载接口在读取内容前也通过同类元数据操作确认目标是文件、大小和修改时间。

#### 14.11.5 创建目录

```json
{
  "jsonrpc": "2.0",
  "method": "admin:fileMkdir",
  "params": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d",
    "path": "/tmp/releases",
    "mode": "0755"
  },
  "id": 1
}
```

`mode` 是否生效取决于 Agent 平台和文件系统。省略时由 Agent 使用默认权限。

#### 14.11.6 删除路径

```json
{
  "jsonrpc": "2.0",
  "method": "admin:fileDelete",
  "params": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d",
    "path": "/tmp/releases/old-package.tar.gz"
  },
  "id": 1
}
```

删除目录时是否递归、目录是否必须为空等行为由 Agent 的文件操作实现决定。

#### 14.11.7 移动或重命名

```json
{
  "jsonrpc": "2.0",
  "method": "admin:fileMove",
  "params": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d",
    "source": "/tmp/package.tar.gz",
    "destination": "/tmp/releases/package.tar.gz"
  },
  "id": 1
}
```

目标路径与被移动路径同目录时，可作为重命名使用。

#### 14.11.8 复制文件

```json
{
  "jsonrpc": "2.0",
  "method": "admin:fileCopy",
  "params": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d",
    "source": "/tmp/package.tar.gz",
    "destination": "/tmp/package.backup.tar.gz"
  },
  "id": 1
}
```

#### 14.11.9 修改权限

```json
{
  "jsonrpc": "2.0",
  "method": "admin:fileChmod",
  "params": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d",
    "path": "/tmp/releases/package.tar.gz",
    "mode": "0644"
  },
  "id": 1
}
```

权限语义由 Agent 平台决定；Windows Agent 可能不支持该操作。

#### 14.11.10 修改属主或属组

```json
{
  "jsonrpc": "2.0",
  "method": "admin:fileChown",
  "params": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d",
    "path": "/tmp/releases/package.tar.gz",
    "owner": "www-data",
    "group": "www-data"
  },
  "id": 1
}
```

可以传 `uid`、`gid`、`owner`、`group` 的任意组合，但至少提供一个。Unix Agent 支持该操作；Windows Agent 可能返回 `Unimplemented`。

#### 14.11.11 搜索路径或文件内容

```json
{
  "jsonrpc": "2.0",
  "method": "admin:fileSearch",
  "params": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d",
    "path": "/var/log",
    "query": "error",
    "content": true
  },
  "id": 1
}
```

- `content: false` 或省略时搜索路径名。
- `content: true` 时同时搜索文件内容，由 Agent 决定匹配方式和结果上限。
- 搜索超时为 90 秒，超时返回 `DeadlineExceeded`。

#### 14.11.12 错误

文件方法可能返回：

| Code               | 场景                                   |
| ------------------ | -------------------------------------- |
| `InvalidParams`    | `uuid`、路径、模式、查询条件等参数无效 |
| `NotFound`         | 节点、远端路径或文件传输会话不存在     |
| `PermissionDenied` | Agent 拒绝读取或修改目标路径           |
| `Unimplemented`    | Agent 不支持该文件操作或平台能力       |
| `Unavailable`      | Agent 离线                             |
| `DeadlineExceeded` | Agent 操作超时                         |
| `Cancelled`        | 调用取消                               |

文件内容上传、下载与预览令牌使用 HTTP 接口，见 [HTTP 节点文件管理](#_5-15-节点文件管理)。

### 14.12 终端会话恢复与无头 PTY

用于列出和清理浏览器侧已断开、但服务端仍在保留期内的终端会话（自 `1.7.0` 起默认 **30 分钟**，可按会话自定义 `10s`–`24h`）。会话本身的建立与重连见 [节点终端](#_5-16-节点终端)。

这两个恢复方法需要 Komari `1.6.2` 及以上版本；无头 PTY 方法需要 Komari `1.7.0` 及以上版本。

#### `admin:listRecoverableTerminalSessions`

**参数：**

| 字段   | 类型     | 必填 | 说明                 |
| ------ | -------- | ---- | -------------------- |
| `uuid` | `string` | 否   | 按节点 UUID 过滤     |

```json
{
  "jsonrpc": "2.0",
  "method": "admin:listRecoverableTerminalSessions",
  "id": 1
}
```

**返回：** `RecoverableSession[]`。

| 字段              | 类型      | 说明                                       |
| ----------------- | --------- | ------------------------------------------ |
| `request_id`      | `string`  | 可用于重连的会话 ID                        |
| `uuid`            | `string`  | 终端目标节点                               |
| `agent_connected` | `boolean` | Agent 是否仍保持连接；`false` 表示等待回连 |

```json
[
  {
    "request_id": "0e9f95c9f7f34b27a0ec85a818fec2b3",
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d",
    "agent_connected": true
  }
]
```

只返回调用者有权接管的会话：普通管理员仅能看到自己创建的会话，API Key 可看到匹配 `uuid` 的全部会话。

#### `admin:terminateTerminalSessions`

**参数：**

| 字段          | 类型       | 必填 | 说明                                                               |
| ------------- | ---------- | ---- | ------------------------------------------------------------------ |
| `request_ids` | `string[]` | 否   | 要终止的会话 ID 列表                                               |
| `request_id`  | `string`   | 否   | 要终止的单个会话 ID                                                |
| `client_id`   | `string`   | 否   | 可选浏览器实例 ID，用于允许终止仍附着在同一标签页上的半开连接会话  |

`request_ids` 与 `request_id` 至少提供一个，两者可同时使用。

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

**返回：** `{ terminated: string[] }`，仅包含实际被终止的会话 ID。

终止是不可恢复的：服务端会向仍然在线的 Agent 发送 `terminate` 并关闭连接，该 `request_id` 立即失效，后续重连返回 `404`。

#### 无头交互终端（Headless PTY）

面向脚本与 AI Agent（如 MCP `terminal` 工具）的持久化交互终端会话，无需浏览器 WebSocket；均要求 `terminal:access` Scope：

| 方法                  | 主要参数                                                                                                              | 返回                          |
| --------------------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `admin:terminalOpen`  | `{ uuid, keepalive_seconds?, cols?, rows?, shell_integration?, wait_ready_seconds? }`                                 | `HeadlessSessionSnapshot`     |
| `admin:terminalInput` | `{ request_id, input?, append_newline?, ctrl?, cols?, rows?, wait_ms?, idle_ms?, strip_ansi?, keepalive_seconds? }`   | `HeadlessReadResult`          |
| `admin:terminalRead`  | `{ request_id, cursor?, max_bytes?, wait_ms?, idle_ms?, strip_ansi?, keepalive_seconds? }`                            | `HeadlessReadResult`          |
| `admin:terminalClose` | `{ request_id }`                                                                                                      | `{ closed, request_id }`      |
| `admin:terminalList`  | `{ uuid? }`                                                                                                           | `{ sessions: HeadlessSessionSnapshot[] }` |

默认值与限制：`keepalive_seconds` 默认 `1800`（`10..86400`），`cols` 默认 `120`（`10..500`），`rows` 默认 `36`，`shell_integration` 默认 `false`，`wait_ready_seconds` 默认 `10`（上限 `30`），输出环形缓冲上限 `2 MiB`，`max_bytes` 默认 `65536`（上限 `524288`），`wait_ms` 上限 `30000`，`idle_ms` 默认 `250`，`strip_ansi` 默认 `true`。`HeadlessReadResult` 同时返回最新 `meta`（若 Agent 支持 `meta` 控制帧）。

### 14.13 Agent 配置与版本

对应 Agent v2 协议中的 `agent.startupConfig` 与 `agent.switchVersion`，协议细节见 [服务端下发事件](#_15-3-服务端下发事件)。

这两个 RPC 自 Komari `1.6.0` 起提供，但要求 Agent `1.6.20` 及以上版本才有实际效果。更早的 Agent 会忽略这两个事件，调用方会收到 `Unavailable` 或超时错误。

#### `admin:getAgentStartupConfig`

**参数：**

| 字段   | 类型     | 必填 | 说明       |
| ------ | -------- | ---- | ---------- |
| `uuid` | `string` | 是   | Agent UUID |

```json
{
  "jsonrpc": "2.0",
  "method": "admin:getAgentStartupConfig",
  "params": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d"
  },
  "id": 1
}
```

**返回：** 扁平对象，为 Agent 当前进程全部生效的启动参数，**包含凭据且不脱敏**。

该方法是敏感操作，会记录审计日志。服务端等待上限为 20 秒。

| Code               | 场景                         |
| ------------------ | ---------------------------- |
| `InvalidParams`    | `uuid` 缺失                  |
| `Unavailable`      | Agent 离线                   |
| `DeadlineExceeded` | Agent 未在 20 秒内回传配置   |
| `InternalError`    | Agent 回传错误或配置为空     |

#### `admin:switchAgentVersion`

**参数：**

| 字段      | 类型     | 必填 | 说明                                                          |
| --------- | -------- | ---- | ------------------------------------------------------------- |
| `uuid`    | `string` | 是   | Agent UUID                                                    |
| `version` | `string` | 是   | `latest`、版本线（如 `1.6.*`）、精确版本、`snapshot` 或快照标签 |

```json
{
  "jsonrpc": "2.0",
  "method": "admin:switchAgentVersion",
  "params": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d",
    "version": "1.6.*"
  },
  "id": 1
}
```

**返回：** `{ queued: true }`。

这是**单向下发**，只表示事件已投递，不代表安装成功。确认是否生效需查看该节点后续上报的 `version`。Agent 安装成功后自行重启；容器环境会跳过自更新。

| Code            | 场景                             |
| --------------- | -------------------------------- |
| `InvalidParams` | `uuid` 或 `version` 缺失         |
| `Unavailable`   | Agent 离线，或事件投递失败       |
| `InternalError` | Agent 不支持 v2 版本切换         |

## 15. Agent v2 RPC

Agent v2 使用 `POST /api/clients/v2/rpc` 或 `GET /api/clients/v2/rpc` WebSocket。其 JSON-RPC 包络与 `/api/rpc2` 相同，但方法属于 Agent 协议，不是 `admin:*` 或 `public:*` ACL 命名空间。

> 行为基线：`komari-monitor/komari-agent` `main` 提交 `90ce9ce`（`release/prep-1.7.0`；上一正式 tag 为 `1.6.20`）。
>
> 仍需兼容 `1.6.20`（默认 5 分钟终端保留、无 `meta` 帧与 Shell Integration）与 `1.5.10`（额外缺少 `agent.startupConfig`、`agent.switchVersion` 与终端控制帧），见各小节标注。

### 15.1 传输模式

Agent 优先连接：

```text
GET /api/clients/v2/rpc?token=<client-token>
```

WebSocket 连接方式：

- Agent 每隔 `interval` 秒发送一次无 `id` 的 `agent.report` notification。
- Agent 每 30 秒发送 WebSocket Ping。
- 服务端下发事件时，可以直接通过当前 WebSocket 推送；回复型请求则要求 Agent 单独上报结果。

WebSocket 建立失败并达到最大重试次数后，Agent 进入 POST fallback：

- 使用 `POST /api/clients/v2/rpc?token=<client-token>` 定期发送带 `id` 的 `agent.report`。
- 并行运行 `agent.pull` 长轮询，在 HTTP 下最长等待 25 秒。
- `agent.report` 和 `agent.pull` 都有 `Content-Encoding: gzip`，除非 Agent 使用 `--disable-compression`。
- 网络测试事件在 Agent `1.5.10` 中未实现。
- `agent.pull` 的 `capabilities` 中，Agent `1.6.20` 起额外声明 `startup_config` 与 `switch_version`。

### 15.2 Agent 主动上报

| 方法                        | 参数                                                | 成功返回                               |
| --------------------------- | --------------------------------------------------- | -------------------------------------- |
| `agent.report`              | `{ report, ack_event_ids? }`                        | `{ status:"success", events:Event[] }` |
| `agent.basicInfo`           | `{ info }`                                          | `{ status:"success" }`                 |
| `agent.pingResult`          | `{ task_id, ping_type, value, finished_at }`        | `{ status:"success" }`                 |
| `agent.taskResult`          | `{ task_id, result, exit_code, finished_at }`       | `{ status:"success" }`                 |
| `agent.pull`                | `{ capabilities?, ack_event_ids?, last_event_id? }` | `{ events:Event[] }`                   |
| `agent.file.result`         | `FileResult`                                        | `{ status:"success" }`                 |
| `agent.startupConfig.result`| `{ request_id, config?, error? }`                   | `{ status:"success" }`                 |

`agent.startupConfig.result` 需要 Agent `1.6.20` 及以上版本。

WebSocket 下 Agent 的 `agent.report`、`agent.basicInfo`、`agent.pingResult` 和 `agent.taskResult` 通常是无 `id` 的 notification；HTTP POST 模式下则可能带 `id` 并等待 JSON-RPC 响应。

即使主连接已经使用 WebSocket，`agent.basicInfo` 和 `agent.taskResult` 也固定通过 `POST /api/clients/v2/rpc` 发送；`agent.pingResult` 在 WebSocket 可用时通过当前连接发送，否则回退到 POST。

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

Agent 的实际 `report` 字段：

| 字段                              | 类型     | 说明                                |
| --------------------------------- | -------- | ----------------------------------- |
| `cpu.usage`                       | `number` | CPU 使用率百分比                    |
| `ram.total` / `ram.used`          | `number` | 内存总容量与已用量，单位字节        |
| `swap.total` / `swap.used`        | `number` | Swap 总容量与已用量，单位字节       |
| `load.load1` / `load5` / `load15` | `number` | 1、5、15 分钟负载                   |
| `disk.total` / `disk.used`        | `number` | 磁盘总容量与已用量，单位字节        |
| `network.up` / `down`             | `number` | 当前上传、下载速率，单位字节/秒     |
| `network.totalUp` / `totalDown`   | `number` | 累计上传、下载流量                  |
| `connections.tcp` / `udp`         | `number` | TCP、UDP 连接数                     |
| `gpu`                             | `object` | 可选；未启用详细 GPU 监控时通常省略 |
| `uptime`                          | `number` | 系统运行时间，单位秒                |
| `process`                         | `number` | 进程数量                            |
| `message`                         | `string` | Agent 采集过程中的警告信息          |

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

`value` 是毫秒整数；`-1` 表示丢包或测量失败。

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

Agent 执行命令后上报。即使主连接是 WebSocket，`agent.taskResult` 仍通过 `POST /api/clients/v2/rpc` 发送。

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

结果字符串会合并 stdout 与 stderr，并将 CRLF 转为 LF。远程控制关闭时返回：

```json
{
  "task_id": "7cS2QmW8xKp4nA1v",
  "result": "Remote control is disabled.",
  "exit_code": -1,
  "finished_at": "2026-09-16T08:30:00.123456789Z"
}
```

空命令返回 `No command provided`，退出码为 `0`。

#### `agent.pull`

HTTP fallback 下由 Agent 发起：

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

响应：

```json
{
  "jsonrpc": "2.0",
  "result": {
    "events": []
  },
  "id": "pull-1789547400123456789"
}
```

`events` 中每个事件的真实结构：

| 字段         | 类型     | 说明                          |
| ------------ | -------- | ----------------------------- |
| `id`         | `string` | 事件 ID，用于 `ack_event_ids` |
| `method`     | `string` | 事件方法名                    |
| `params`     | `any`    | 方法参数                      |
| `created_at` | `string` | 创建时间                      |
| `expires_at` | `string` | 过期时间                      |

### 15.3 服务端下发事件

Server 下发的普通通知通常不带 `id`；需要结果的事件由 Agent 另外发起 RPC 上报。

| 方法                     | 参数                                       | Agent 行为                                          | 结果上报              |
| ------------------------ | ------------------------------------------ | --------------------------------------------------- | --------------------- |
| `agent.exec`             | `{ task_id, command }`                     | Unix 使用 `sh -s`；Windows 使用临时 PowerShell 脚本 | `agent.taskResult`    |
| `agent.ping`             | `{ ping_task_id, ping_type, ping_target }` | 执行 `icmp`、`tcp` 或 `http` 探测                   | `agent.pingResult`    |
| `agent.terminal.request` | `{ request_id, shell_integration?, retention_seconds? }` | 连接 `/api/clients/terminal?...&id=<request_id>` | 通过终端 WebSocket 流 |
| `agent.file`             | `{ uuid, request_id, op, args? }`          | 执行文件控制操作                                    | `agent.file.result`   |
| `agent.startupConfig`    | `{ request_id }`                           | 回传本进程的全部生效启动参数                        | `agent.startupConfig.result` |
| `agent.switchVersion`    | `{ version }`                              | 下载并替换二进制，随后重启进程                      | 无                    |
| `agent.message`          | `{ type, message, data? }`                 | 记录日志，不产生 RPC 回包                           | 无                    |
| `agent.event`            | `{ type, data? }`                          | 记录日志，不产生 RPC 回包                           | 无                    |
| `networkTest.*`          | 见协议定义                                 | Agent `1.5.10` 未实现                               | 无                    |

`agent.startupConfig` 与 `agent.switchVersion` 需要 Agent `1.6.20` 及以上版本；`1.5.10` 收到这两个方法时会记录 `unknown v2 event method` 并忽略。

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

Ping 类型行为：

| `ping_type` | 实现                                                                        |
| ----------- | --------------------------------------------------------------------------- |
| `icmp`      | 解析目标后执行单包 ICMP                                                     |
| `tcp`       | TCP 建连耗时；目标未写端口时默认 `80`                                       |
| `http`      | HTTP GET 耗时；目标无 Scheme 时补 `http://`，状态码 `2xx` 或 `3xx` 视为成功 |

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

`shell_integration` 与 `retention_seconds` 为可选字段（`1.7.0` 起下发；旧 Agent 会忽略）。

#### `agent.startupConfig`

需要 Agent `1.6.20` 及以上版本。

Server 请求 Agent 回传当前进程全部生效的启动参数。Agent 以新事件 `agent.startupConfig.result` 回复，`request_id` 原样带回。

```json
{
  "jsonrpc": "2.0",
  "method": "agent.startupConfig",
  "params": {
    "request_id": "cfg-1789547400123456789"
  }
}
```

Agent 的回包：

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

- `config` 为扁平对象，包含默认值与凭据，**不做脱敏**。
- Agent 无法提供配置时回传 `error` 字符串，此时不返回 `config`。
- Server 侧等待上限为 20 秒，超时或 Agent 回传 `error` 时统一返回失败，不回显 Agent 的原始文本，避免泄露凭据。
- 对应的管理员 RPC 为 `admin:getAgentStartupConfig`，该方法已标记为敏感操作。

#### `agent.switchVersion`

需要 Agent `1.6.20` 及以上版本。

Server 请求 Agent 切换到指定的版本目标。Agent 复用自身的升级链路完成下载、校验与替换，成功后重启进程生效。

```json
{
  "jsonrpc": "2.0",
  "method": "agent.switchVersion",
  "params": {
    "version": "1.6.*"
  }
}
```

`version` 的取值：

| 取值                       | 含义                                     |
| -------------------------- | ---------------------------------------- |
| `latest` 或 `*`            | 最新稳定版                               |
| `1.6.*` 或 `1.6`           | 指定版本线的最新稳定版                   |
| `1.6.20`                   | 精确版本；可升可降                       |
| `snapshot`                 | 最新快照版                               |
| `Snapshot-2611190200`      | 指定的快照版本                           |

行为说明：

- 本方法无回包。服务端返回 `{ queued: true }` 只表示事件已投递，不代表安装成功；确认结果需观察 Agent 后续上报的 `version`。
- 下载内容按 GitHub Releases API 返回的 SHA-256 `digest` 校验，并拒绝大于 128 MiB 的产物。
- 安装成功后 Agent 以退出码 `42` 退出，由 systemd、nssm 等托管方式拉起新版本。
- 运行在容器中的 Agent 会跳过二进制自更新，仅记录日志，需更换镜像。
- Agent 启动时若带了 `--disable-web-ssh`，该请求会被忽略。
- 对应的管理员 RPC 为 `admin:switchAgentVersion`，要求 Agent 在线且支持 v2 协议。

### 15.4 Agent 文件控制面

文件元数据与修改操作通过 `agent.file` 下发。Agent 执行后始终通过 `agent.file.result` 回报。

#### `agent.file`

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

支持的 `op`：

| `op`              | `args`                                                                                                              | `result`                                         |
| ----------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `list_roots`      | `{}`                                                                                                                | `FileInfo[]`                                     |
| `list`            | `{ path }`                                                                                                          | `FileInfo[]`                                     |
| `stat`            | `{ path }`                                                                                                          | `FileInfo`                                       |
| `create`          | `{ path }`                                                                                                          | `{ created:true, size:0 }`                       |
| `mkdir`           | `{ path, mode? }`                                                                                                   | `{ created:true }`                               |
| `delete`          | `{ path }`                                                                                                          | `{ deleted:true }`                               |
| `move`            | `{ source, destination }`                                                                                           | `{ moved:true }`                                 |
| `copy`            | `{ source, destination }`                                                                                           | `{ copied:true }`                                |
| `chmod`           | `{ path, mode }`                                                                                                    | `{ mode:"0644" }`                                |
| `chown`           | `{ path, uid?, gid?, owner?, group? }`                                                                              | `{ uid, gid }`                                   |
| `search`          | `{ path, query, content? }`                                                                                         | `{ matches:SearchMatch[], limited:boolean }`     |
| `download_stream` | `{ transfer_id, transfer_token, path, offset, length, file_size?, modified_at? }`                                   | `{ sent:number }`                                |
| `upload_stream`   | `{ transfer_id, transfer_token, path, upload_id, offset, chunk_index, chunk_count, total_size, chunk_size, first }` | `{ received:number, offset:number }`             |
| `upload_commit`   | `{ path, upload_id, chunk_count, total_size, chunk_size, offset }`                                                  | `{ received:number, final:true, offset:number }` |
| `upload_cancel`   | `{ path?, upload_id }`                                                                                              | `{ cancelled:true }`                             |

Windows 文件路径是虚拟路径：

```text
/C/Users/Administrator
```

这与 Server 对外展示的路径一致；Unix 继续使用原生的 `/var/log` 形式。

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

符号链接会额外返回 `target`。

#### `SearchMatch`

```json
{
  "path": "/var/log/syslog",
  "line": 42,
  "text": "2026-09-16 error: example",
  "is_dir": false
}
```

`search` 最多返回 500 条；达到上限时 `limited` 为 `true`。

#### `agent.file.result`

成功：

```json
{
  "jsonrpc": "2.0",
  "method": "agent.file.result",
  "params": {
    "uuid": "d4c8d9a1-4ec5-4c1b-9b95-4c1c8f930b0d",
    "request_id": "f4f2f0d5-4bb3-4da4-9ec5-2ca778d31b12",
    "ok": true,
    "result": [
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
        "modified_at": "2026-09-16T08:30:00Z"
      }
    ]
  }
}
```

失败：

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

### 15.5 Agent 文件数据面

`download_stream` 与 `upload_stream` 只在 Agent 和 Server 之间转发原始字节，实际地址为：

```text
POST /api/clients/transfer/:id?token=<client-token>&transfer_token=<transfer-token>
```

下载时：

1. Server 建立一次性 transfer，并向 Agent 发送 `agent.file`。
2. Agent 校验 `transfer_id`、`transfer_token`、文件大小和修改时间。
3. Agent 使用请求体把指定 byte range 推送给 `/api/clients/transfer/:id`。
4. Agent 收到 2xx 后回报 `agent.file.result`，`result.sent` 为发送字节数。

上传时：

1. Server 建立 transfer 后发送 `agent.file`。
2. Agent 向 `/api/clients/transfer/:id` 发起 `POST`，请求体为空。
3. Server 把浏览器上传分片作为响应体流式返回。
4. Agent 校验响应长度，将分片写入临时 `.part` 文件。
5. 所有分片完成后，Server 再通过 `upload_commit` 触发原子替换。

文件流操作具备以下限制：

| 项目              | 值      |
| ----------------- | ------- |
| Agent 并发流数量  | 8       |
| 单流超时          | 30 分钟 |
| 默认下载/上传分片 | 25 MiB  |
| 最大分片          | 128 MiB |

### 15.6 Agent 终端帧

Agent 连接终端 WebSocket 后，浏览器与 Agent 之间的数据帧如下。

终端协议自 Komari `1.6.2` / Agent `1.6.20` 起改为按帧类型分流：

- **二进制帧**：终端内容（PTY 输入输出），双向原样转发，从不解析。
- **文本帧**：控制消息，即下列 JSON。

控制消息不会写入终端缓冲区；非 JSON 文本帧按终端内容处理。两端都必须忽略不认识的 `type`，因此新增消息类型不需要兼容代码。旧版 Agent 会把 `input`、`close` 当作控制帧，新协议仍接受这两个别名。

浏览器 → 服务端：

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

服务端 → 浏览器：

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

服务端 → Agent：`resize`、`heartbeat`、`abort`、`terminate`。

Agent → 服务端：`heartbeat`（带 `id` 时原样回显，用于端到端 RTT）、`meta`（`1.7.0` 起可选上报前台进程与 Shell 元数据，服务端原样透传给浏览器并记录到无头会话）、`terminate`（PTY 结束，如用户 `exit`）。

`meta` 帧示例：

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

消息语义：

| 消息        | 方向             | 含义                                                     |
| ----------- | ---------------- | -------------------------------------------------------- |
| `assigned`  | 服务端 → 浏览器  | 会话已分配，回传 `request_id`，此后可断线重连            |
| `ready`     | 服务端 → 浏览器  | 对端已就位，转发开始                                     |
| `abort`     | 服务端 → 存活方  | 对端意外断开，会话进入保留期，等待重连                   |
| `terminate` | 任意方向         | 会话终态，立即关闭且不再重连                             |
| `heartbeat` | 双向             | 保活；Agent 带 `id` 回显时可用于 RTT 测量                |
| `meta`      | Agent → 浏览器   | 透传 PTY 前台进程、工作目录与 Shell Integration 状态     |
| `resize`    | 浏览器 → Agent   | 调整 PTY 窗口尺寸                                        |

Agent 返回终端输出时统一使用 WebSocket 二进制帧，不包装为 JSON。

断线处理：

- 自 `1.7.0` 起，Server 与 Agent 均默认保留同一 `request_id` 的 PTY **30 分钟**，且支持通过 `retention_seconds` / `keepalive_seconds`（`10s`–`24h`）按会话自定义；`1.6.20` 固定为 5 分钟。
- Agent 重连同一 `request_id` 时重附着原 PTY，并关闭旧连接。
- 浏览器侧断开后也会按同一保留时长保留 `request_id`。
- 浏览器恢复时先重连，Server 重新下发 `agent.terminal.request`，之后 Agent 才重连终端 WebSocket。
- `heartbeat` 只用于保活，不写入终端；`terminate` 会触发会话关闭和 PTY 清理。

Agent `1.5.10` 与 `1.5.11` 同样会保留 PTY 5 分钟并支持重附着，但不识别 `abort`、`assigned`、`ready`、`meta`，也不会主动发送 `heartbeat`。与这类 Agent 通信时，断线恢复完全依赖服务端重新下发 `agent.terminal.request`，浏览器侧不会收到来自 Agent 的保活信号。

### 15.7 网络测试支持状态

Server 已定义以下网络测试协议：

| 方法                          | Agent `1.5.10` 状态 |
| ----------------------------- | ------------------- |
| `networkTest.nextTrace`       | 未实现              |
| `networkTest.iperf3`          | 未实现              |
| `networkTest.meshTrace`       | 未实现              |
| `networkTest.getMeshTraceJob` | 未实现              |

Agent 的 `server/websocket.go` 目前没有上述事件分支。收到这些方法时会记录 `unknown v2 event method`，并且不会产生 `agent.taskResult`、`agent.file.result` 或其他回复。

因此这些方法只能视为 Server 端预留协议。在 Agent 实现并发布对应版本前，不应将其视为可用功能。

## 16. MCP（Streamable HTTP 与 OAuth 2.1）

Komari `1.7.0` 新增无状态 Streamable HTTP MCP 入口，`main` 进一步新增标准 OAuth 2.1 授权（支持 RFC 7591 动态客户端注册与 CIMD）。所有 MCP 与 OAuth 2.1 端点均受设置项 `mcp_enabled`（默认 `false`）门控，关闭时 `/api/mcp` 返回 `403`、元数据端点返回 `404`。

### 16.1 传输入口与鉴权

**入口：** `/api/mcp`

| 方法     | 行为                                                                       |
| -------- | -------------------------------------------------------------------------- |
| `POST`   | 处理单条或批量 JSON-RPC 2.0 MCP 消息；通知类请求返回 `202`                 |
| `GET`    | 返回 `405 Method Not Allowed`（无状态端点不提供 SSE 流；附带 `Allow: POST, DELETE`） |
| `DELETE` | 校验鉴权后返回 `204 No Content`                                            |

- 支持的 `MCP-Protocol-Version`：`2025-11-25`、`2025-06-18`、`2025-03-26`（默认）、`2024-11-05`。
- 请求体上限：`8 MiB`。
- 鉴权方式：`Authorization: Bearer <token>`，同时接受普通 API Key（`kmk_...`）与 MCP OAuth 2.1 访问令牌（`kmo_at_...`）。未通过鉴权时返回 `401` 与 `WWW-Authenticate` 头。
- 限流：MCP OAuth token 与普通 API Key 拥有独立的 IP 失败限流桶（`30` 次 / `5` 分钟）。
- 支持的 MCP 方法：`initialize`、`ping`、`tools/list`、`tools/call`、`prompts/list`、`prompts/get`、`resources/list`（返回空列表）。

### 16.2 对外工具与 Prompts

`tools/list` 仅按当前调用方的 Scope 暴露以下精简工具集（其他已注册业务 RPC 仍可通过 `rpc_call` 或旧工具名调用）：

| 工具名              | 映射方法 / 说明                                                                   |
| ------------------- | --------------------------------------------------------------------------------- |
| `list_nodes`        | `common:getNodes`                                                                 |
| `get_node`          | `admin:getClient`                                                                 |
| `get_status`        | `common:getNodesLatestStatus`                                                     |
| `get_traffic`       | `admin:getClientTraffic`                                                          |
| `update_node`       | `admin:editClient`                                                                |
| `query_metrics`     | `public:queryMetrics`                                                             |
| `list_metrics`      | `public:listMetricDefinitions`                                                    |
| `get_ping_records`  | `public:getPingRecords`                                                           |
| `list_ping_tasks`   | `public:getPublicPingTasks`                                                       |
| `exec`              | `admin:exec`（默认 `wait_seconds=20`、`max_output_bytes=65536`；`0` 为异步）      |
| `read_file`         | `admin:fileRead`                                                                  |
| `write_file`        | `admin:fileWrite`                                                                 |
| `transfer_file`     | `admin:fileCreateTransferToken`                                                   |
| `get_task`          | `admin:getTaskById`                                                               |
| `get_settings`      | `admin:getSettings`                                                               |
| `update_settings`   | `admin:editSettings`                                                              |
| `get_logs`          | `admin:getLogs`                                                                   |
| `send_notification` | `admin:sendNotification`                                                          |
| `terminal`          | 通过 `action` 聚合 `open` / `input` / `read` / `close` / `list` / `list_recoverable` / `terminate` |
| `rpc_call`          | `action`: `list`（按名称或摘要搜索已授权方法）、`describe`（查看 Schema）、`call`（默认，调用任意已授权 RPC） |

内置 Prompts（按权限可见）：

- `node-diagnostics`：节点诊断流程（可选参数 `uuid`）
- `large-file-transfer`：通过临时 `preview_token` 分片/直传大文件指引（参数 `uuid`、`path`、`action`）
- `interactive-shell`：使用无头持久化 `terminal` 会话的操作指引（参数 `uuid`）

### 16.3 OAuth 2.1 发现与授权端点

| 方法   | 路径                                                                                  | 说明                                                                   |
| ------ | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `GET`  | `/.well-known/oauth-protected-resource`、`/.well-known/oauth-protected-resource/api/mcp` | RFC 9728 受保护资源元数据（`resource: <origin>/api/mcp`） |
| `GET`  | `/.well-known/oauth-authorization-server`、`/.well-known/oauth-authorization-server/api/mcp`、`/.well-known/openid-configuration`、`/.well-known/openid-configuration/api/mcp` | RFC 8414 / OIDC 发现兼容元数据 |
| `POST` | `/api/mcp/oauth/register`                                                             | RFC 7591 动态客户端注册（DCR）；限流 `20` 次/分钟/IP，请求体上限 `64 KiB` |
| `GET`  | `/api/mcp/oauth/authorize`                                                            | 校验授权请求（强制 `response_type=code`、PKCE `S256`），重定向至 `/mcp/authorize` 同意页 |
| `GET`  | `/api/mcp/oauth/authorize/info`                                                       | 同意页拉取客户端与 Scope 元数据（要求交互式用户会话）                  |
| `POST` | `/api/mcp/oauth/decision`                                                             | 提交批准/拒绝决策（要求交互式用户会话；批准时校验 2FA，允许 Step-Up）  |
| `POST` | `/api/mcp/oauth/token`                                                                | 交换授权码或刷新令牌（支持 `authorization_code` + PKCE `S256`、`refresh_token` 轮换） |
| `POST` | `/api/mcp/oauth/revoke`                                                               | RFC 7009 撤销令牌                                                      |

主要参数与默认值：

- **Token 前缀**：访问令牌 `kmo_at_`、刷新令牌 `kmo_rt_`、DCR 客户端 ID `kmc_`、客户端密钥 `kms_`。
- **有效期**：授权码 `60s`、访问令牌 `3600s`（1 小时）、默认刷新令牌 `30 天`（同意页传入 `expires_in_days <= 0` 时不设过期时间）。
- **认证方法**：支持 `none`、`client_secret_post`、`client_secret_basic`。
- **默认 Scope 与脱敏**：同意页默认勾选 `nodes:read`、`tasks:read`、`notifications:read`、`system:read`，且默认开启 **`data_masking: true`**。
- **CIMD 支持**：已声明 `client_id_metadata_document_supported: true`，允许 HTTPS Client ID Metadata Document（内置 SSRF 公网 IP 校验、缓存 `10m` / 最多 `256` 条、响应上限 `64 KiB`、最多 `3` 次重定向、超时 `5s`）。
- **授权管理**：已签发的 OAuth 授权会合并展示在 `GET /api/admin/api-keys` 中（`source: "mcp_oauth"`），支持修改名称/Scope/脱敏/启停/过期时间及撤销删除，不支持 `rotate`。
