# A simple middleman API boilerplate for Cloudflare Workers

A recipe for a light middleman API using [Cloudflare Workers](https://blog.cloudflare.com/introducing-cloudflare-workers/). Your app makes one request to your worker, and your worker:
- checks that the request came from your app
- fetches from as many third-party APIs as you like, without giving away your API keys
- caches the results, and sends them back as a single JSON response

It's one file with no dependencies, so you can copy it, paste it, and get the ball rolling quickly. PRs welcome.

**[Get cooking](#whats-cooking-in-this-recipe--)** · **[Swap in your own APIs](#swap-in-your-own-apis-)** · **[Updating from version 1](#updating-from-version-1)**

## Why?

### Keeping secrets, secret 👮🏼‍♂️

With Cloudflare Workers we can leverage [environment variables](https://developers.cloudflare.com/workers/configuration/environment-variables/) and [secrets](https://developers.cloudflare.com/workers/configuration/secrets/) [[1]](https://blog.cloudflare.com/workers-secrets-environment/), to keep your API keys out of your HTTP requests, codebase, and repos. 🎉

### Simplicity & Cost 💰

Cloudflare Workers are 'serverless', written in JavaScript, and are easy to spool up. This cuts out the setup and maintenance overhead of complex tooling. Cloudflare's generous free tier makes them perfect for side projects, GitHub Pages, etc.

### Speed 🏎

Cloudflare's global network of low-latency servers ensures that your requests are handled by a hub nearest to your users. Further, any 3rd party API fetch calls your worker makes also use Cloudflare's best-in-class global network, resulting in flaming hot tacos for response times 🌮🌮 (and who doesn't like tacos).

Anecdotal experience based on flaky broadband in rural Scotland and an even shoddier 3G network _proves_ that this middleman API approach greatly improved the responsiveness of my apps, especially when collating two or more asynchronous fetch requests. Also, I can now run faster, learn a new language in a day, and have lasers for my eyes... your mileage may vary. 🏃🏼‍♂️ 🕶️

## What's included?

### Roll your own API from multiple sources 🚪🚪🚪

The `fEndpoints` list in `worker.js` provides a mechanism for naming multiple API endpoints, and all the responses are returned as one unified JSON object.

### Hotlink protection ⛓️⛓️

Your worker checks the `Origin` header of incoming requests; if it's not from one of your `ALLOWED_ORIGINS` (i.e. your app), it's rejected with a `403` response -- No tacos for you, sir/ma'am!

This stops other websites from using your API. It won't stop somebody determined, as the header can be faked outside of a browser, so don't use it to protect anything private.

### Caching 🚤

Cloudflare keeps successful responses from each API for 30 minutes, and browsers can reuse a complete response for 25. You can change both at the top of `worker.js`. If any of the APIs fail, browsers are told not to keep the response, so they'll ask again.

This uses Cloudflare's [simplified caching for fetch](https://developers.cloudflare.com/workers/examples/cache-using-fetch/). There's also a more powerful [Cache API](https://developers.cloudflare.com/workers/runtime-apis/cache/), but it only works if your worker has its own domain, not on a `workers.dev` address.

### Errors 🚨

A single non-responsive endpoint won't bring the whole thing down. If an API sends back an error as JSON, it's passed along as is. Anything else becomes an `{"error": "..."}` entry for that API, next to the results from the others. There's more detail in your worker's logs.

## What's cooking in this recipe? 🍲 🥘

In this recipe, for demonstration, we use three of the [OpenWeather](https://openweathermap.org/api) APIs (current weather, a 5-day forecast and air pollution). You'll need:
- A [Cloudflare Workers account](https://dash.cloudflare.com/sign-up/workers)
- A free API key from [OpenWeather](https://home.openweathermap.org/users/sign_up). New keys can take up to two hours to start working.

There are two ways to make it: copy and paste it into Cloudflare's dashboard, or use the command line.

### The quick way: copy and paste 📋

1. In the [Cloudflare dashboard](https://dash.cloudflare.com/?to=/:account/workers-and-pages), create a new worker and deploy it.
2. Edit its code, replace all of it with the contents of [`worker.js`](worker.js), and deploy again.
3. In the worker's **Settings**, under **Variables and Secrets**, add:

| Type | Name | Value |
|---|---|---|
| Secret | `API_KEY` | Your shiny new OpenWeather key |
| Text | `ALLOWED_ORIGINS` | Your app's address, ex: `https://YOURPROJECT.github.io`. Separate more than one with commas. |
| Text | `DEBUG` | `true`, just while you try it out |

Now open `https://YOURWORKER.YOURACCOUNT.workers.dev/?lat=28.385233&lon=-81.563873` in your browser. You should receive [this response](#what-you-should-see).

While `DEBUG` is `true`, anybody can use your API, so **remove it when you're done**. Then open the same address in a private window (your browser will have kept the last response), and you should [be turned away](#when-its-live).

### The command line way 🧑🏼‍💻

This lets you try your changes on your own computer first. You'll need [Node.js](https://nodejs.org/) 22.19 or newer.

Get your own copy, and install [Wrangler](https://developers.cloudflare.com/workers/wrangler/), Cloudflare's command line tool:

```shell
git clone https://github.com/bnjmnrsh/CloudflareWorker-middleman-API.git
cd CloudflareWorker-middleman-API
npm install
cp .dev.vars.example .dev.vars
```

Add your shiny new API key to `.dev.vars`, which git ignores, and start the worker:

```shell
npm run dev
```

Open http://localhost:8787/?lat=28.385233&lon=-81.563873 in your browser. You should receive [this response](#what-you-should-see).

`npm run dev` sets `DEBUG` to `"true"`, which lets any origin in. Leave it as `"false"` in `wrangler.toml`, so that your live worker only answers your app.

When you're ready to put it live, in `wrangler.toml`, set `name` to what you'd like to call your worker, and `ALLOWED_ORIGINS` to your app's address. For more than one, separate them with commas. Then publish it, and store your API key as a [secret](https://developers.cloudflare.com/workers/configuration/secrets/):

```shell
npm run deploy
npx wrangler secret put API_KEY
```

### What you should see

> **200 OK** <br>
> **access-control-allow-headers:** `*` <br>
> **access-control-allow-methods:** `GET, OPTIONS` <br>
> **access-control-allow-origin:** `*`<br>
> **cache-control:** `public, max-age=1500`<br>
> **content-type:** `application/json;charset=UTF-8` <br>
> `{"CURRENT":{"weather": ⛄ ☀️⛅☔ ... },"FORECAST":{"list":[ ... ]},"AIR":{"list":[ ... ]}}`

If your key isn't working yet, each entry will have OpenWeather's error in it instead:

> `{"CURRENT":{"cod":401,"message":"Invalid API key. Please see https://openweathermap.org/faq#error401 for more info."}, ... }`

### When it's live

If you open your worker's address in your browser, you're not visiting from your app, so you should receive the following response:

> **403 Not a whitelisted domain.** <br>
> **content-length:** `42` <br>
> **content-type:** `text/plain;charset=UTF-8` <br>
> `Requests are not allowed from this domain.`<br>

If you use OpenWeather's data in your app, their free plan asks you to [credit them](https://openweathermap.org/faq) somewhere visible.

🍸!

## Swap in your own APIs 🔀

The weather is only an example. To use something else, change the list in `fEndpoints`. Each entry has the name you'd like in the response, and a URL:

```javascript
const fEndpoints = ({ API_KEY }) => [
  ["BOOKS", `https://api.example.com/v1/books?key=${API_KEY}`],
  ["FILMS", "https://films.example.org/latest?limit=10"],
];
```

Anything in your visitor's query (like `?lat=28.385233&lon=-81.563873`) is added to every URL. Whatever is already in a URL, such as your key, can't be changed by the visitor.

If your APIs need more than one key, add another secret and use it in the same way: `({ API_KEY, OTHER_KEY }) =>`.

## Testing

`npm test` runs the worker against stand-in APIs, so it doesn't use up your OpenWeather quota.

To check your live API, pop open the console in your browser while on one of your `ALLOWED_ORIGINS` and run the following:

```javascript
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
```

## What happens when... 🔥🔥🔥🔥

### What happens if my Cloudflare worker uses up its quota?

At the time of writing, the free Workers plan has a limit of 100,000 requests a day, which resets at midnight UTC. What happens after that depends on how your route is set up: 'Fail closed' returns a Cloudflare error page (`1027`), while 'Fail open' responds as if there is no worker at all. Either way, your app won't get the JSON it's expecting, and should handle that gracefully. ([Daily requests](https://developers.cloudflare.com/workers/platform/limits/#daily-requests))

### How many fetch subrequests can I make on a CF Worker?

CF caps the number of subrequests at 50 on the free plan, with each redirect counting towards this limit. This means that the total number of subrequests may be greater than the total number of `fetch(request)` calls in your Worker's code. ([Subrequests](https://developers.cloudflare.com/workers/platform/limits/#subrequests))

### What if I go over quota on one of my 3rd party APIs?

Third parties may handle this differently, though rejection will likely come in the form of some flavour of `4XX`, with `429 Too Many Requests` typical for rate limiting. OpenWeather, for example, responds with:
`{ "cod": 429, "message": "Your account is temporary blocked due to exceeding of requests limitation of your subscription type. Please choose the proper subscription http://openweathermap.org/price" }`

But as you can see, it still returns a valid JSON object. So long as the response is JSON, our example passes it along for the client to handle. In this case, checking that `CURRENT.weather`, `FORECAST.list` and `AIR.list` are there before you use them should be sufficient to handle the issue gracefully.

### What if I am using sloooowApi.com?

CF states that the average worker uses around 2.2ms of CPU time per request, with a cap of 10ms on the free plan, and 30 seconds by default on the paid plan ([CPU time](https://developers.cloudflare.com/workers/platform/limits/#cpu-time)). So, long-running computing processes have a hard ceiling. However, this doesn't include response times. There's **no 'hard limit'** on the amount of "real-time" a Worker may use waiting for a fetch response, as long as the client that made the request remains connected.

## Updating from version 1

Version 1 was a single file using Cloudflare's older Service Worker format. Version 2 is an [ES module](https://developers.cloudflare.com/workers/reference/migrate-to-module-workers/), and its settings live outside the code:
- `bDBG` is now the `DEBUG` variable.
- `aAllowed` is now the `ALLOWED_ORIGINS` variable, separated by commas.
- `aToFetch` is now `fEndpoints`, which is given your secrets and variables.
- `WB_KEY` is now a secret named `API_KEY`. `npm run deploy` removes any plain variables that aren't in `wrangler.toml`.
- The example uses OpenWeather instead of Weatherbit, so the names and data in the response are different. To stay with Weatherbit, put your old URLs in `fEndpoints`.

## Further Reading

If you're new to Cloudflare Workers, these articles are a good place to start:
- [Introducing Cloudflare Workers: Run JavaScript Service Workers at the Edge](https://blog.cloudflare.com/introducing-cloudflare-workers/)
- [How Workers Work](https://developers.cloudflare.com/workers/reference/how-workers-works/)

This project was greatly inspired by these articles by Chris Ferdinandi, who provides a great intro to the subject. They use the older Service Worker format, but the ideas are the same:
- [Getting started with serverless using Cloudflare Workers and vanilla JS](https://gomakethings.com/getting-started-with-serverless-using-cloudflare-workers-and-vanilla-js/)
- [How to create a middleman API with Cloudflare Workers and vanilla JS](https://gomakethings.com/how-to-create-a-middleman-api-with-cloudflare-workers-and-vanilla-js/)
- [How to use environment variables with Cloudflare Workers and vanilla JS](https://gomakethings.com/how-to-use-environment-variables-with-cloudflare-workers-and-vanilla-js/)

Other links:
- Workers Docs: https://developers.cloudflare.com/workers/
- Workers Examples: https://developers.cloudflare.com/workers/examples/
- Recipe Exchange: https://blog.cloudflare.com/cloudflare-workers-recipe-exchange/

- Fetch JSON: https://developers.cloudflare.com/workers/examples/fetch-json/
- Return JSON: https://developers.cloudflare.com/workers/examples/return-json/

- Conditional Response: https://developers.cloudflare.com/workers/examples/conditional-response/
- Origin Proxy: https://developers.cloudflare.com/workers/examples/bulk-origin-proxy/
- Hotlink Protection: https://developers.cloudflare.com/workers/examples/hot-link-protection/

- How Workers Cache works: https://developers.cloudflare.com/workers/reference/how-the-cache-works/
- Fetch Caching: https://developers.cloudflare.com/workers/examples/cache-using-fetch/
