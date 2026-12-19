# osynic-cors — OSU API CORS Proxy

[中文版本](README.md) | [English Version](README_EN.md)

## Project Overview

osynic-cors is a CORS proxy server built for the osu! API with Deno, running on
the new Deno Deploy platform. It lets browser applications call the osu! API
without cross-origin errors.

- Production URL: <https://osynic-cors.hakochest.deno.net>
- App coordinates: org `hakochest` / app `osynic-cors`
- Runtime entry point: `deploy.ts` (native `Deno.serve`)

## Features

- 🚀 Runs on the new Deno Deploy with automatic builds and releases through the
  platform's GitHub integration
- 🔒 Exact `Origin` matching against a CORS allowlist
- 🔄 Supports common HTTP methods (GET, POST, PUT, DELETE, OPTIONS)
- 🩺 Returns a 200 health message on the root path for platform warmup / health
  checks
- 🎯 Only forwards to URLs under `https://osu.ppy.sh/`

## How It Works

The proxy validates the target URL, forwards the request to the osu! API, and
writes the CORS headers controlled by this service on the way back.

```text
Client → osynic-cors.hakochest.deno.net → osu.ppy.sh → Client
```

## Usage

### Basic Usage

Append the full original osu! API URL to the proxy domain:

```text
https://osynic-cors.hakochest.deno.net/https://osu.ppy.sh/api/your-api-path?your-parameters
```

### Example

```text
https://osynic-cors.hakochest.deno.net/https://osu.ppy.sh/api/get_beatmaps?k=your-api-key&s=114514
```

### Important Notes

- The path must start with `https://osu.ppy.sh/`
- Production `WEBAPP_URLS` currently allows
  `https://osynic-osuapi.hakochest.deno.net`; other origins receive no
  `Access-Control-Allow-Origin` response header
- Query parameters on the proxy URL are preserved and passed to the target;
  duplicate names take the value from the proxy URL
- Upstream `Access-Control-Allow-Origin` and other CORS headers are replaced by
  this service's allowlist decision

## Endpoint Behavior

| Request                                       | Response                                                                       |
| --------------------------------------------- | ------------------------------------------------------------------------------ |
| `GET /`                                       | `200` with a running message, used for health checks                           |
| `OPTIONS /https://osu.ppy.sh/...`             | `204` with the CORS preflight headers                                          |
| Other methods on `/https://osu.ppy.sh/...`    | Forwarded to osu!, returning the upstream status code with this service's CORS |
| Paths not starting with `https://osu.ppy.sh/` | `400`                                                                          |
| Internal errors while proxying                | `500`                                                                          |

## Deployment (New Deno Deploy)

Deno Deploy Classic has shut down; `deployctl` and the old `deno.land/std/http`
`serve()` deployment path no longer apply. This project uses native
`Deno.serve()` and is hosted on the new Deno Deploy.

### Automatic Releases (Recommended)

The repository is connected to the new Deno Deploy GitHub integration:

- **Pull Request**: the platform creates a Preview build and reports a check
  such as `deploy/hakochest/osynic-cors`; production is not updated.
- **Merge to `main`**: the platform builds and creates a new Production
  revision, which goes live once it is `routed`.
- This repository does not use GitHub Actions for deployment and does not need
  `deployctl`.

### Manual Release

Install Deno 2.7+ and sign in to `deno deploy` (or set `DENO_DEPLOY_TOKEN` for
the current process with access to the target org):

```bash
deno --version
deno deploy whoami --json --non-interactive
deno deploy . --org hakochest --app osynic-cors --prod --json --non-interactive
```

> [!NOTE]
> Free organizations have a deployment rate limit, and failed attempts count
> too. Run local checks first; `deno deploy` may write org/app back to
> `deno.json`, so review `git diff` before committing.

### Environment Variables

| Environment Variable | Description                                          | Example                                        | Required |
| -------------------- | ---------------------------------------------------- | ---------------------------------------------- | -------- |
| `WEBAPP_URLS`        | CORS allowlist, multiple Origins separated by commas | `http://localhost:5173,https://yourdomain.com` | No       |

- Defaults to `http://localhost:5173` when unset
- Whitespace around commas is trimmed; an empty value falls back to `*`
  (recommended only for local development)
- Production does not read the repository's `.env` file; configure `WEBAPP_URLS`
  on the platform:

```bash
deno deploy env list --org hakochest --app osynic-cors --json --non-interactive
deno deploy env update-value WEBAPP_URLS "https://osynic-osuapi.hakochest.deno.net" --org hakochest --app osynic-cors --json --non-interactive
```

### Local Development

1. Install [Deno](https://deno.land/) 2.7+
2. Clone the repository
3. To test an allowlist locally, copy `.env.example` to `.env` and edit
   `WEBAPP_URLS`
4. From the project directory, run:

```bash
# Local debug server (proxy_server.ts, http://localhost:8000, allows all Origins)
deno task dev

# Run the production entry locally (deploy.ts, reads .env / process env)
deno task start

# Unit tests
deno task test

# Type check
deno task check

# Lint and format
deno task lint
deno task fmt
```

- `proxy_server.ts` and `deploy.ts` share the proxy logic in `handler.ts`
- `proxy_server.ts` allows every Origin (`*`) by default and is intended for
  local development only
- `deploy.ts` reads the exact allowlist from `WEBAPP_URLS` and defaults to
  `http://localhost:5173`

### Post-Deploy Verification

```bash
# Health check: 200
curl -i https://osynic-cors.hakochest.deno.net/

# Invalid target: 400
curl -i https://osynic-cors.hakochest.deno.net/not-osu

# Preflight: 204 and echoes the allowed Origin
curl -i -X OPTIONS \
  -H "Origin: https://osynic-osuapi.hakochest.deno.net" \
  https://osynic-cors.hakochest.deno.net/https://osu.ppy.sh/api/get_beatmaps
```

Confirm the latest Production revision is `routed` on the platform side:

```bash
deno deploy apps get --org hakochest --app osynic-cors --json --non-interactive
deno deploy deployments list --org hakochest --app osynic-cors --limit 5 --json --non-interactive
```

## Operations and Lifecycle

- The new Deno Deploy is officially planned to sunset in **2027-04** (lifecycle
  information checked on 2026-12-19); this hosting is not permanent.
- The entry point only relies on Web-standard `Request` / `Response` /
  `Deno.serve` and stays stateless, which keeps another migration
  straightforward.
- Triggers for the next migration: an official shutdown/freeze schedule,
  platform feature or limit changes, or sustained availability problems. At that
  point replace the entry-point adapter and update the domain, `WEBAPP_URLS`
  allowlist, and docs together.

## Security Considerations

- Use an explicit `WEBAPP_URLS` allowlist in production instead of `*`
- The proxy only forwards to `https://osu.ppy.sh/` and is not an open proxy for
  arbitrary URLs
- The service does not store or log API keys; do not paste secrets into public
  Issues

## Related Projects

- [osynic-osuapi](https://osynic-osuapi.hakochest.deno.net) - The OSU API
  frontend application that uses this proxy

## License

[MIT](LICENSE)

---

_This project is for learning and research purposes only and is not affiliated
with osu! official._
