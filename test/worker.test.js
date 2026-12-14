import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import worker from "../worker.js";

const sOrigin = "https://example.github.io";
const oEnv = {
  API_KEY: "SECRETKEY",
  ALLOWED_ORIGINS: `https://other.github.io, ${sOrigin}`,
  DEBUG: "false",
};

const fJson = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const fAsk = (oInit = {}, oEnvChanges = {}, sQuery = "?lat=1&lon=2") =>
  worker.fetch(
    new Request(`https://api.example/${sQuery}`, {
      headers: { origin: sOrigin },
      ...oInit,
    }),
    { ...oEnv, ...oEnvChanges }
  );

// Answer every API with { data: 1 }, except CURRENT when fCurrent is given
const fMockApis = (fCurrent) =>
  mock.method(globalThis, "fetch", async (sUrl) =>
    fCurrent && sUrl.includes("/2.5/weather") ? fCurrent() : fJson({ data: 1 })
  );

beforeEach(() => mock.method(console, "error", () => {}));
afterEach(() => mock.restoreAll());

describe("who can use the API", () => {
  it("rejects missing and unknown origins without calling the APIs", async () => {
    const oFetch = fMockApis();
    for (const headers of [{}, { origin: "https://evil.example" }]) {
      assert.equal((await fAsk({ headers })).status, 403);
    }
    assert.equal(oFetch.mock.callCount(), 0);
  });

  it("rejects everyone when ALLOWED_ORIGINS isn't set", async () => {
    fMockApis();
    const oResponse = await fAsk({}, { ALLOWED_ORIGINS: undefined });
    assert.equal(oResponse.status, 403);
  });

  it("names the allowed origin in the response", async () => {
    fMockApis();
    const { status, headers } = await fAsk();
    assert.equal(status, 200);
    assert.equal(headers.get("access-control-allow-origin"), sOrigin);
    assert.equal(headers.get("vary"), "Origin");
  });

  it("lets any origin in when DEBUG is true", async () => {
    fMockApis();
    for (const DEBUG of ["true", true]) {
      const { status, headers } = await fAsk({ headers: {} }, { DEBUG });
      assert.equal(status, 200);
      assert.equal(headers.get("access-control-allow-origin"), "*");
    }
  });
});

describe("methods", () => {
  it("answers OPTIONS and unsupported methods without calling the APIs", async () => {
    const oFetch = fMockApis();
    assert.equal((await fAsk({ method: "OPTIONS" })).status, 204);
    assert.equal((await fAsk({ method: "POST" })).status, 405);
    assert.equal(oFetch.mock.callCount(), 0);
  });
});

describe("API key", () => {
  it("sends its own key and ignores the visitor's", async () => {
    const oFetch = fMockApis();
    await fAsk({}, {}, "?lat=1&appid=EVIL&units=imperial&lang=gd");
    assert.equal(oFetch.mock.callCount(), 3);
    for (const { arguments: aArgs } of oFetch.mock.calls) {
      const { searchParams } = new URL(aArgs[0]);
      assert.deepEqual(searchParams.getAll("appid"), ["SECRETKEY"]);
      assert.equal(searchParams.get("lat"), "1");
      assert.equal(searchParams.get("lang"), "gd");
    }
    const { searchParams } = new URL(oFetch.mock.calls[0].arguments[0]);
    assert.deepEqual(searchParams.getAll("units"), ["metric"]);
  });

  it("says so when the key isn't set", async () => {
    const oFetch = fMockApis();
    const oResponse = await fAsk({}, { API_KEY: undefined });
    assert.equal(oResponse.status, 500);
    assert.equal(oResponse.headers.get("cache-control"), "no-store");
    assert.equal(oFetch.mock.callCount(), 0);
  });
});

describe("responses", () => {
  it("collates every API and lets browsers reuse the result", async () => {
    fMockApis();
    const oResponse = await fAsk();
    assert.deepEqual(await oResponse.json(), {
      CURRENT: { data: 1 },
      FORECAST: { data: 1 },
      AIR: { data: 1 },
    });
    assert.equal(
      oResponse.headers.get("cache-control"),
      "public, max-age=1500"
    );
  });

  const oFailures = {
    "a rate limit": () => fJson({ cod: 429 }, 429),
    "an HTML error page": () => new Response("<h1>Down</h1>", { status: 503 }),
    "malformed JSON": () =>
      new Response("{", { headers: { "content-type": "application/json" } }),
    "a failed request": () => {
      throw new TypeError("Too many redirects. https://x.example?appid=SECRETKEY");
    },
  };
  for (const [sName, fCurrent] of Object.entries(oFailures)) {
    it(`survives ${sName}, without caching it or leaking the key`, async () => {
      fMockApis(fCurrent);
      const oResponse = await fAsk();
      const sBody = await oResponse.text();
      const { CURRENT, AIR } = JSON.parse(sBody);
      assert.equal(oResponse.status, 200);
      assert.equal(oResponse.headers.get("cache-control"), "no-store");
      assert.ok(CURRENT.error || CURRENT.cod);
      assert.deepEqual(AIR, { data: 1 });
      assert.ok(!sBody.includes("SECRETKEY"));
    });
  }
});
