import { createHandler } from "./handler.ts";

const PORT = 8000;
// 本地开发允许任意来源；生产环境由 deploy.ts 从 WEBAPP_URLS 读取白名单。
const handler = createHandler(["*"]);

console.log(`CORS 代理服务器运行在 http://localhost:${PORT}`);
console.log(
  `使用示例: http://localhost:${PORT}/https://osu.ppy.sh/api/get_beatmaps?k=&s=114514`,
);
Deno.serve({ port: PORT }, handler);
