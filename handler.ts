const PROXY_METHODS = "GET, POST, PUT, DELETE, OPTIONS";
const EXCLUDED_REQUEST_HEADERS = new Set([
  "host",
  "origin",
  "referer",
  "connection",
  "sec-fetch-mode",
  "sec-fetch-site",
  "sec-fetch-dest",
]);

export type ProxyHandler = (request: Request) => Promise<Response>;

/**
 * Build the CORS proxy handler.
 *
 * `allowedOrigins` may contain "*" to allow any origin. Otherwise only exact
 * origin matches are echoed in Access-Control-Allow-Origin; requests from other
 * origins receive no Access-Control-Allow-Origin header at all.
 */
export function createHandler(allowedOrigins: string[] = ["*"]): ProxyHandler {
  const allowAllOrigins = allowedOrigins.includes("*");

  return async function handleRequest(request: Request): Promise<Response> {
    const origin = request.headers.get("origin") ?? "";
    const allowOrigin = allowAllOrigins
      ? "*"
      : allowedOrigins.includes(origin)
      ? origin
      : null;

    function corsHeaders(): Headers {
      const headers = new Headers();
      if (allowOrigin !== null) {
        headers.set("Access-Control-Allow-Origin", allowOrigin);
      }
      return headers;
    }

    const url = new URL(request.url);
    const pathname = url.pathname.slice(1);

    if (!pathname) {
      return new Response(
        "osynic-cors is running. Append https://osu.ppy.sh/... to the path.",
        { status: 200, headers: corsHeaders() },
      );
    }

    if (!pathname.startsWith("https://osu.ppy.sh/")) {
      return new Response(
        "请在路径中提供正确的osu!api调用 \n例如: /https://osu.ppy.sh/api/get_beatmaps?k=&s=114514",
        { status: 400, headers: corsHeaders() },
      );
    }

    let targetURL: URL;
    try {
      targetURL = new URL(pathname);
    } catch {
      return new Response("目标 URL 无效", {
        status: 400,
        headers: corsHeaders(),
      });
    }

    // 保留代理 URL 上的查询参数，并覆盖目标 URL 中同名的参数。
    for (const [key, value] of url.searchParams.entries()) {
      targetURL.searchParams.set(key, value);
    }
    const target = targetURL.toString();
    console.log(`代理请求到: ${target}`);

    try {
      if (request.method === "OPTIONS") {
        const headers = corsHeaders();
        headers.set("Access-Control-Allow-Methods", PROXY_METHODS);
        headers.set("Access-Control-Allow-Headers", "*");
        headers.set("Access-Control-Max-Age", "86400");
        return new Response(null, { status: 204, headers });
      }

      const requestHeaders = new Headers();
      for (const [key, value] of request.headers.entries()) {
        if (!EXCLUDED_REQUEST_HEADERS.has(key.toLowerCase())) {
          requestHeaders.set(key, value);
        }
      }

      const requestInit: RequestInit = {
        method: request.method,
        headers: requestHeaders,
      };
      if (["POST", "PUT", "PATCH"].includes(request.method)) {
        requestInit.body = await request.blob();
      }

      const response = await fetch(target, requestInit);
      const responseHeaders = new Headers(response.headers);

      // 上游的 CORS 头不可信：只回显本代理白名单允许的 Origin。
      if (allowOrigin !== null) {
        responseHeaders.set("Access-Control-Allow-Origin", allowOrigin);
      } else {
        responseHeaders.delete("Access-Control-Allow-Origin");
      }
      responseHeaders.set("Access-Control-Allow-Methods", PROXY_METHODS);
      responseHeaders.set("Access-Control-Allow-Headers", "*");
      responseHeaders.set("X-Proxied-By", "Deno CORS Proxy");

      return new Response(await response.arrayBuffer(), {
        status: response.status,
        statusText: response.statusText,
        headers: responseHeaders,
      });
    } catch (error) {
      console.error("代理错误:", error);
      return new Response(
        `代理错误: ${error instanceof Error ? error.message : String(error)}`,
        { status: 500, headers: corsHeaders() },
      );
    }
  };
}
