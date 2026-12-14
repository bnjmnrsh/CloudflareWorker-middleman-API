/**
 * Cloudflare Worker middleman API
 *
 * @author https://github.com/bnjmnrsh
 * (c) 2021 Benjamin Rush/bnjmnrsh | MIT License | https://github.com/bnjmnrsh/CloudflareWorker-middleman-API
 *
 * ex: https://YOURWORKER.YOURACCOUNT.workers.dev/?lat=28.385233&lon=-81.563873
 * Environment variable: WB_KEY
 *
 */

/* Run in console on one of your 'aAllowed' origin domains to test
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

{
  // Debugging: set to true to disable origin whitelist checks
  const bDBG = false;

  // Cache: The length of time for Cloudflare to preserve a cached value (Time To Live)
  const nTTL = 1800; // (seconds), 30 min
  // Cache: The length of time for browsers to reuse a complete response
  const nBrowserTTL = 1500; // (seconds), 25 min

  // A named array of endpoints to fetch from
  // prettier-ignore
  const aToFetch = [
        [
            'USAGE',
            `https://api.weatherbit.io/v2.0/subscription/usage?key=${WB_KEY}`,
        ],
        [
            'CURRENT',
            `https://api.weatherbit.io/v2.0/current?key=${WB_KEY}`
        ],
        [
            'HOURLY',
            `https://api.weatherbit.io/v2.0/forecast/hourly?key=${WB_KEY}&hours=48`,
        ],
        [
            'DAILY',
            `https://api.weatherbit.io/v2.0/forecast/daily?key=${WB_KEY}&days=16`,
        ],
        [
            'ALERTS',
            `https://api.weatherbit.io/v2.0/alerts?key=${WB_KEY}`
        ],
    ]

  // Allowed origins whitelist
  const aAllowed = ["https://YOURPROJECT.github.io"];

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
   * @returns {object}
   */
  function fBuildResponseHeaders(sOrigin) {
    const oHeaders = {
      "Access-Control-Allow-Origin": bDBG ? "*" : sOrigin,
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "*",
      "Cache-Control": `public, max-age=${nBrowserTTL}`,
      "content-type": "application/json;charset=UTF-8",
    };

    if (!bDBG) {
      oHeaders.Vary = "Origin";
    }

    return oHeaders;
  }

  /**
   * Gather returning response from Weatherbit API fetch request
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
   * Fetch JSON from Weatherbit APIs
   *
   * @param {FetchEvent} event
   * @returns {Promise<Response>}
   */
  async function fHandleRequest(event) {
    const oRequest = event.request;
    const sOrigin = oRequest.headers.get("origin");

    // If origin domain is not whitelisted, return 403
    if (bDBG === false) {
      if (!aAllowed.includes(sOrigin)) {
        return new Response("Requests are not allowed from this domain.", {
          status: 403,
          statusText: "Not a whitelisted domain.",
        });
      }
    }

    const oResponseHeaders = fBuildResponseHeaders(sOrigin);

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

    const { searchParams } = new URL(oRequest.url);
    // Prevent clients from overriding the worker's API key query parameter
    searchParams.delete("key");
    const sQuery = searchParams.toString();

    // Capture and process any custom flags
    // const foo = searchParams.get('foo')
    // if (foo){
    //     console.log(foo)
    // }

    // Fetch from all the APIs
    const aResponses = await Promise.all(
      aToFetch.map(function (aURL) {
        const sTargetUrl = sQuery ? `${aURL[1]}&${sQuery}` : aURL[1];
        return fetch(sTargetUrl, oFetchInit)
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

  // Event listener
  addEventListener("fetch", (oEvent) => {
    oEvent.respondWith(fHandleRequest(oEvent));
  });
}
