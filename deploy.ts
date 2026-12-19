import { load } from "https://deno.land/std@0.224.0/dotenv/mod.ts";
import { createHandler } from "./handler.ts";

// 本地开发可从 .env 读取配置；新 Deno Deploy 上使用平台环境变量。
let env: Record<string, string> = {};
try {
  // 只读取 .env，不依赖可选的 .env.example / .env.defaults。
  env = await load({ envPath: ".env", examplePath: null, defaultsPath: null });
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.warn(`未加载到 .env（${message}），改用进程环境变量`);
}

const webappUrlsString = Deno.env.get("WEBAPP_URLS") || env.WEBAPP_URLS ||
  "http://localhost:5173";
const allowedOrigins = webappUrlsString
  .split(",")
  .map((url: string) => url.trim())
  .filter((url: string) => url.length > 0);
const origins = allowedOrigins.length > 0 ? allowedOrigins : ["*"];
console.log("允许的 Web 应用 URL:", origins);

// 新 Deno Deploy 会为动态应用注入端口；不要手动绑定 hostname/port。
Deno.serve(createHandler(origins));
