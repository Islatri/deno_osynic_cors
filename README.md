# osynic-cors — OSU API CORS 代理服务

[中文版本](README.md) | [English Version](README_EN.md)

## 项目简介

osynic-cors 是一个专为 osu! API 设计的 CORS 代理服务器，基于 Deno 构建，运行在新
Deno Deploy 平台。它解决浏览器直接访问 osu! API
时的跨域问题，让前端应用可以正常调用 osu! API。

- 生产地址：<https://osynic-cors.hakochest.deno.net>
- 应用坐标：组织 `hakochest` / 应用 `osynic-cors`
- 运行时入口：`deploy.ts`（原生 `Deno.serve`）

## 特性

- 🚀 运行在新 Deno Deploy，由平台 GitHub 集成自动构建和发布
- 🔒 按 `Origin` 精确匹配 CORS 白名单
- 🔄 支持常见 HTTP 方法（GET、POST、PUT、DELETE、OPTIONS）
- 🩺 根路径返回 200 运行提示，兼容平台 warmup / 健康检查
- 🎯 仅转发到 `https://osu.ppy.sh/` 下的地址

## 工作原理

代理服务接收客户端请求，校验目标地址后转发到 osu!
API，并在返回响应时写入由本服务控制的 CORS 头。

```text
客户端 → osynic-cors.hakochest.deno.net → osu.ppy.sh → 客户端
```

## 使用方法

### 基本用法

把原始 osu! API 请求的完整 URL 接在代理域名后面：

```text
https://osynic-cors.hakochest.deno.net/https://osu.ppy.sh/api/你的API路径?你的参数
```

### 示例

```text
https://osynic-cors.hakochest.deno.net/https://osu.ppy.sh/api/get_beatmaps?k=你的API密钥&s=114514
```

### 注意事项

- 路径必须以 `https://osu.ppy.sh/` 开头
- 生产环境的 `WEBAPP_URLS` 白名单当前配置为
  `https://osynic-osuapi.hakochest.deno.net`；未列入白名单的 `Origin` 不会收到
  `Access-Control-Allow-Origin` 响应头
- 代理 URL 上的查询参数会被保留并传给目标地址，同名参数以代理 URL 上的值为准
- 上游的 `Access-Control-Allow-Origin` 等 CORS 头会被本服务的白名单结果覆盖

## 接口行为

| 请求                                  | 响应                                                  |
| ------------------------------------- | ----------------------------------------------------- |
| `GET /`                               | `200`，返回运行提示，用于健康检查                     |
| `OPTIONS /https://osu.ppy.sh/...`     | `204`，返回预检所需的 CORS 头                         |
| 其他方法 `/https://osu.ppy.sh/...`    | 转发到 osu!，原样返回上游状态码并附加本服务的 CORS 头 |
| 不以 `https://osu.ppy.sh/` 开头的路径 | `400`                                                 |
| 代理过程中的内部错误                  | `500`                                                 |

## 部署（新 Deno Deploy）

Deno Deploy Classic 已关停，`deployctl` 和旧 `deno.land/std/http` 的 `serve()`
部署链路不再适用。本项目使用原生 `Deno.serve()`，由新 Deno Deploy 托管。

### 自动发布（推荐）

仓库已连接新 Deno Deploy 的 GitHub 集成：

- **Pull Request**：平台生成 Preview 构建，并回报形如
  `deploy/hakochest/osynic-cors` 的检查；不会更新生产环境。
- **合并到 `main`**：平台自动构建并生成新的 Production revision，状态为 `routed`
  后上线。
- 本仓库不使用 GitHub Actions 发布，也不需要 `deployctl`。

### 手动发布

需要先安装 Deno 2.7+ 并完成 `deno deploy`
登录（或为当前进程设置具有目标组织权限的 `DENO_DEPLOY_TOKEN`）：

```bash
deno --version
deno deploy whoami --json --non-interactive
deno deploy . --org hakochest --app osynic-cors --prod --json --non-interactive
```

> [!NOTE]
> 免费组织有部署频率限制，失败尝试也计数。请先在本地通过检查，再执行生产发布；`deno deploy`
> 可能会把 org/app 写回 `deno.json`，提交前请检查 `git diff`。

### 环境变量

| 环境变量      | 说明                                | 示例                                           | 是否必需 |
| ------------- | ----------------------------------- | ---------------------------------------------- | -------- |
| `WEBAPP_URLS` | CORS 白名单，多个 Origin 用逗号分隔 | `http://localhost:5173,https://yourdomain.com` | 否       |

- 未设置时默认值为 `http://localhost:5173`
- 逗号前后的空格会被清理；空值会回退为 `*`（仅建议本地开发使用）
- 生产环境不使用仓库里的 `.env` 文件，请在平台侧配置 `WEBAPP_URLS`：

```bash
deno deploy env list --org hakochest --app osynic-cors --json --non-interactive
deno deploy env update-value WEBAPP_URLS "https://osynic-osuapi.hakochest.deno.net" --org hakochest --app osynic-cors --json --non-interactive
```

### 本地开发

1. 安装 [Deno](https://deno.land/) 2.7+
2. 克隆代码库
3. 如需测试白名单配置，复制 `.env.example` 为 `.env` 并修改 `WEBAPP_URLS`
4. 在项目目录运行：

```bash
# 本地调试服务器（proxy_server.ts，http://localhost:8000，允许所有 Origin）
deno task dev

# 以生产入口在本机运行（deploy.ts，读取 .env / 环境变量）
deno task start

# 单元测试
deno task test

# 类型检查
deno task check

# 代码检查与格式化
deno task lint
deno task fmt
```

- `proxy_server.ts` 与 `deploy.ts` 共用 `handler.ts` 中的代理逻辑
- `proxy_server.ts` 默认允许所有 Origin（`*`），仅适合本地开发
- `deploy.ts` 从 `WEBAPP_URLS` 读取精确白名单，默认值是 `http://localhost:5173`

### 发布后验证

```bash
# 健康检查：200
curl -i https://osynic-cors.hakochest.deno.net/

# 非法目标：400
curl -i https://osynic-cors.hakochest.deno.net/not-osu

# 预检：204，且回显允许的 Origin
curl -i -X OPTIONS \
  -H "Origin: https://osynic-osuapi.hakochest.deno.net" \
  https://osynic-cors.hakochest.deno.net/https://osu.ppy.sh/api/get_beatmaps
```

平台侧可用以下命令确认最新 Production revision 为 `routed`：

```bash
deno deploy apps get --org hakochest --app osynic-cors --json --non-interactive
deno deploy deployments list --org hakochest --app osynic-cors --limit 5 --json --non-interactive
```

## 运维与生命周期

- 新 Deno Deploy 官方计划在 **2027-04**
  日落（生命周期信息核对日期：2026-12-19），当前托管不是永久方案。
- 入口只依赖 Web 标准 `Request` / `Response` /
  `Deno.serve`，保持无状态，便于再次迁移。
- 下一次迁移的触发条件：官方公布停服/冻结时间表、平台功能或限制变化、或可用性持续下降。届时替换入口适配，并同步更新域名、`WEBAPP_URLS`
  白名单与文档。

## 安全性考虑

- 生产环境应使用明确的 `WEBAPP_URLS` 白名单，不要使用 `*`
- 代理只转发到 `https://osu.ppy.sh/`，不会成为任意 URL 的开放代理
- 服务不存储或记录 API 密钥；请勿在公开 Issue 中粘贴密钥

## 相关项目

- [osynic-osuapi](https://osynic-osuapi.hakochest.deno.net) - 使用此代理服务的
  OSU API 前端应用

## 许可证

[MIT](LICENSE)

---

_此项目仅用于学习和研究目的，与 osu! 官方无关。_
