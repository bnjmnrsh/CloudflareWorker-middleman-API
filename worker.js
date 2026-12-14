/**
 * Cloudflare Worker middleman API
 *
 * @author https://github.com/bnjmnrsh
 * (c) 2021 Benjamin Rush/bnjmnrsh | MIT License | https://github.com/bnjmnrsh/CloudflareWorker-middleman-API
 *
 * ex: https://YOURWORKER.YOURACCOUNT.workers.dev/?lat=28.385233&lon=-81.563873
 *
 * Settings (wrangler.toml, or your Worker's settings in the Cloudflare dashboard):
 * - API_KEY: your OpenWeather API key, stored as a secret
 * - ALLOWED_ORIGINS: comma separated list of the origins that can use this API
 * - DEBUG: "true" lets any origin in, for local development only
 */

/* Run in console on one of your ALLOWED_ORIGINS to test
fetch('https://YOURWORKER.YOURACCOUNT.workers.dev/?lat=28.385233&lon=-81.563873')
    .then(function (response) {
        if (response.ok) {
            return response.json()
        }
        return Promise.reject(response)
    })
    .then(function (data) {
        console.log(data)
    })
    .catch(function (error) {
        console.warn(error)
    })
 */

// Cache: The length of time for Cloudflare to preserve a cached value (Time To Live)
const nTTL = 1800; // (seconds), 30 min
// Cache: The length of time for browsers to reuse a complete response
const nBrowserTTL = 1500; // (seconds), 25 min

/**
 * A named array of endpoints to fetch from, swap in your own
 *
 * The visitor's query (ex: lat and lon) is added to each URL. Anything already
 * in the URL here can't be changed by the visitor, including your API key.
 *
 * @param {object} oEnv
 * @returns {string[][]} [name, URL]
 */
const fEndpoints = ({ API_KEY }) => [
  [
    "CURRENT",
    `https://api.openweathermap.org/data/2.5/weather?appid=${API_KEY}&units=metric`,
  ],
  [
    "FORECAST",
    `https://api.openweathermap.org/data/2.5/forecast?appid=${API_KEY}&units=metric`,
  ],
  [
    "AIR",
    `https://api.openweathermap.org/data/2.5/air_pollution?appid=${API_KEY}`,
  ],
];

/**
 * Add the visitor's query to an endpoint's URL
 *
 * @param {string} sUrl
 * @param {URLSearchParams} searchParams
 * @returns {string}
 */
function fBuildUrl(sUrl, searchParams) {
  const oUrl = new URL(sUrl);
  const aOwn = [...oUrl.searchParams.keys()];
  for (const [sName, sValue] of searchParams) {
    if (!aOwn.includes(sName)) oUrl.searchParams.append(sName, sValue);
  }
  return oUrl.toString();
}

/**
 * @param {object} oEnv
 * @returns {string[]} allowed origins
 */
const fAllowedOrigins = ({ ALLOWED_ORIGINS }) =>
  (ALLOWED_ORIGINS || "")
    .split(",")
    .map((sOrigin) => sOrigin.trim())
    .filter(Boolean);

// Upstream fetch cache options
const oFetchInit = {
  cf: {
    // Not cacheTtl: that would also hold on to rate limit and error responses
    cacheTtlByStatus: { "200-299": nTTL, "300-599": -1 },
    cacheEverything: true,
  },
};

/**
 * Build response headers for the current request
 *
 * @param {string|null} sOrigin
 * @param {boolean} bDebug
 * @returns {object}
 */
function fBuildResponseHeaders(sOrigin, bDebug) {
  const oHeaders = {
    "Access-Control-Allow-Origin": bDebug ? "*" : sOrigin,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "*",
    "Cache-Control": `public, max-age=${nBrowserTTL}`,
    "content-type": "application/json;charset=UTF-8",
  };

  if (!bDebug) {
    oHeaders.Vary = "Origin";
  }

  return oHeaders;
}

/**
 * Gather returning response from an API fetch request
 *
 * @param {Response|Error} response
 * @returns {Promise<object>}
 */
async function fGatherResponse(response) {
  // Don't pass on the error's message, it can include the URL and your API key
  if (!response || response instanceof Error) {
    return { error: "Fetch error: no usable response from the API." };
  }

  const { headers } = response;
  const sContentType = headers.get("content-type") || "";
  const code = response.status;
  const text = response.statusText;
  const sUrl = (response.url || "").split("?")[0];

  // We're checking for JSON header as our API will return useful details for 2xx, 4xx
  if (sContentType.includes("application/json")) {
    try {
      return await response.json();
    } catch (oError) {
      console.error("JSON parse error", oError);
      return {
        error: `Invalid JSON response (HTTP ${code} ${text}): URL: ${sUrl}`,
      };
    }
  } else {
    return {
      error: `HTTP status: ${code} ${text}: URL: ${sUrl}`,
    };
  }
}

/**
 * Fetch JSON from all the APIs
 *
 * @param {Request} oRequest
 * @param {object} oEnv secrets and variables
 * @returns {Promise<Response>}
 */
async function fHandleRequest(oRequest, oEnv) {
  const bDebug = String(oEnv.DEBUG) === "true";
  const sOrigin = oRequest.headers.get("origin");

  // If origin domain is not whitelisted, return 403
  if (!bDebug && !fAllowedOrigins(oEnv).includes(sOrigin)) {
    return new Response("Requests are not allowed from this domain.", {
      status: 403,
      statusText: "Not a whitelisted domain.",
    });
  }

  const oResponseHeaders = fBuildResponseHeaders(sOrigin, bDebug);

  // Handle CORS preflight requests without calling upstream APIs
  if (oRequest.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: oResponseHeaders,
    });
  }

  if (oRequest.method !== "GET" && oRequest.method !== "HEAD") {
    return new Response("Method not allowed.", {
      status: 405,
      headers: { Allow: "GET, HEAD, OPTIONS" },
    });
  }

  if (!oEnv.API_KEY) {
    console.error("API_KEY is not set, see the readme");
    return new Response(JSON.stringify({ error: "API key not configured." }), {
      status: 500,
      headers: { ...oResponseHeaders, "Cache-Control": "no-store" },
    });
  }

  const { searchParams } = new URL(oRequest.url);

  // Capture and process any custom flags
  // const foo = searchParams.get('foo')
  // if (foo){
  //     console.log(foo)
  // }

  // Fetch from all the APIs
  const aToFetch = fEndpoints(oEnv);
  const aResponses = await Promise.all(
    aToFetch.map(function (aURL) {
      return fetch(fBuildUrl(aURL[1], searchParams), oFetchInit)
        .then((oResponse) => {
          return oResponse;
        })
        .catch(function (oError) {
          console.error("aResponses error", oError);
          return oError instanceof Error ? oError : new Error(String(oError));
        });
    })
  );

  // Gather responses into a results array
  const aResults = await Promise.all(
    aResponses.map((resp) => fGatherResponse(resp))
  );

  /**
   * Collate results into new object
   *
   * @returns {object}
   */
  const fCollated = function () {
    const oCollated = {};
    aResults.forEach((el, i) => {
      oCollated[aToFetch[i][0]] = el;
    });
    return oCollated;
  };

  // Don't let browsers hold on to a response with a failed request in it
  const bAllOK =
    aResponses.every((resp) => resp.ok) && aResults.every((el) => !el?.error);
  if (!bAllOK) oResponseHeaders["Cache-Control"] = "no-store";

  return new Response(JSON.stringify(fCollated()), {
    headers: oResponseHeaders,
  });
}

export default {
  fetch: (oRequest, oEnv) => fHandleRequest(oRequest, oEnv),
};
