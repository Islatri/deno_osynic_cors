import assert from "node:assert/strict";
import { createHandler } from "./handler.ts";

const ALLOWED_ORIGIN = "https://osynic-osuapi.hakochest.deno.net";

Deno.test("root returns a 200 health response for an allowed origin", async () => {
  const response = await createHandler([ALLOWED_ORIGIN])(
    new Request("https://proxy.test/", {
      headers: { Origin: ALLOWED_ORIGIN },
    }),
  );

  assert.equal(response.status, 200);
  assert.match(await response.text(), /osynic-cors is running/);
  assert.equal(
    response.headers.get("Access-Control-Allow-Origin"),
    ALLOWED_ORIGIN,
  );
});

Deno.test("invalid proxy paths are rejected with 400", async () => {
  const response = await createHandler(["*"])(
    new Request("https://proxy.test/not-osu"),
  );

  assert.equal(response.status, 400);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "*");
});

Deno.test("preflight returns 204 with CORS headers", async () => {
  const response = await createHandler([ALLOWED_ORIGIN])(
    new Request("https://proxy.test/https://osu.ppy.sh/api/get_beatmaps", {
      method: "OPTIONS",
      headers: { Origin: ALLOWED_ORIGIN },
    }),
  );

  assert.equal(response.status, 204);
  assert.equal(
    response.headers.get("Access-Control-Allow-Origin"),
    ALLOWED_ORIGIN,
  );
  assert.equal(
    response.headers.get("Access-Control-Allow-Methods"),
    "GET, POST, PUT, DELETE, OPTIONS",
  );
  assert.equal(response.headers.get("Access-Control-Allow-Headers"), "*");
});

Deno.test("unlisted origins receive no Access-Control-Allow-Origin header", async () => {
  const response = await createHandler([ALLOWED_ORIGIN])(
    new Request("https://proxy.test/", {
      headers: { Origin: "https://not-allowed.example" },
    }),
  );

  assert.equal(response.headers.get("Access-Control-Allow-Origin"), null);
});

Deno.test("forwards osu! requests and replaces upstream CORS headers", async () => {
  const originalFetch = globalThis.fetch;
  let requestedUrl = "";
  let requestedMethod = "";

  globalThis.fetch = (input: string | URL | Request, init?: RequestInit) => {
    requestedUrl = input instanceof Request ? input.url : String(input);
    requestedMethod = init?.method ?? "GET";
    return Promise.resolve(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: {
          "content-type": "application/json",
          "access-control-allow-origin": "https://not-allowed.example",
        },
      }),
    );
  };

  try {
    const response = await createHandler([ALLOWED_ORIGIN])(
      new Request(
        "https://proxy.test/https://osu.ppy.sh/api/get_beatmaps?s=114514&m=0",
        { headers: { Origin: ALLOWED_ORIGIN } },
      ),
    );

    assert.equal(
      requestedUrl,
      "https://osu.ppy.sh/api/get_beatmaps?s=114514&m=0",
    );
    assert.equal(requestedMethod, "GET");
    assert.equal(response.status, 200);
    assert.equal(
      response.headers.get("Access-Control-Allow-Origin"),
      ALLOWED_ORIGIN,
    );
    assert.equal(response.headers.get("X-Proxied-By"), "Deno CORS Proxy");
    assert.deepEqual(await response.json(), { ok: true });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
