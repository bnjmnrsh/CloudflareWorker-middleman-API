# A simple middleman API boilerplate for Cloudflare Workers

A recipe for a light middleman API using [Cloudflare Workers](https://blog.cloudflare.com/introducing-cloudflare-workers/), which includes whitelisting origin requests, fetching multiple third-party endpoints, caching, and a single collated JSON response. PRs welcome.

## Why?

### Keeping secrets, secret 👮🏼‍♂️

With Cloudflare Workers we can leverage [environment variables](https://developers.cloudflare.com/workers/configuration/environment-variables/) and [secrets](https://developers.cloudflare.com/workers/configuration/secrets/) [[1]](https://blog.cloudflare.com/workers-secrets-environment/), to keep these details out of your HTTP requests, codebase, and repos. 🎉

### Simplicity & Cost 💰

Cloudflare Workers are 'serverless', written in JavaScript, and are easy to spool up. This cuts out the setup and maintenance overhead of complex tooling. Cloudflare's generous free tier makes them perfect for side projects, GitHub Pages, etc.

### Speed 🏎

Cloudflare's global network of low-latency servers ensures that your requests are handled by a hub nearest to your users. Further, any subsequent 3rd party API fetch calls your worker makes use of Cloudflare's best-in-class global network, resulting in flaming hot tacos for response times 🌮🌮 (and who doesn't like tacos).

Anecdotal experience based on flaky broadband in rural Scotland and an even shoddier 3G network _proves_ that this middleman API approach greatly improved the responsiveness of my apps, especially when collating two or more asynchronous fetch requests. Also, I can now run faster, learn a new language in a day, and have lasers for my eyes... your mileage may vary. 🏃🏼‍♂️ 🕶️

## What's included?

### Roll your own API from multiple sources 🚪🚪🚪

The `fEndpoints` list in `worker.js` provides a mechanism for naming multiple API endpoints, and all the responses are returned as one unified JSON object.

### Hotlink protection ⛓️⛓️

You can also check the `Origin` header of incoming requests; if it's not from one of your `ALLOWED_ORIGINS` (i.e. your app), it's rejected with a `403` response -- No tacos for you, sir/ma'am!

### Caching 🚤

While Cloudflare Workers do have access to the powerful cache-control features of the [Cache API](https://developers.cloudflare.com/workers/runtime-apis/cache/), for Workers using [fetch](https://developers.cloudflare.com/workers/reference/how-the-cache-works/#fetch) (as we are), Cloudflare offers [a simplified caching API](https://developers.cloudflare.com/workers/examples/cache-using-fetch/). The Cache API could store the collated response as well, but it only works if your worker has its own domain, not on a `workers.dev` address.

### Errors 🚨

In addition to your Worker's console logs, HTTP and upstream API errors are passed through to the response object with handleable `{'error': response}` entries for each request. A single non-responsive endpoint won't bring the whole thing down, and a response with a failed request in it is sent with `Cache-Control: no-store`, so browsers will ask again.

## What's cooking in this recipe? 🍲 🥘

In this recipe, for demonstration, we use three of the [OpenWeather](https://openweathermap.org/api) APIs (current weather, a 5-day forecast and air pollution), and we keep the API key hidden in an encrypted [environment variable](https://gomakethings.com/how-to-use-environment-variables-with-cloudflare-workers-and-vanilla-js/).

You'll need:
- A [Cloudflare Workers account](https://dash.cloudflare.com/sign-up/workers)
- A free API key from [OpenWeather](https://home.openweathermap.org/users/sign_up). New keys can take up to two hours to start working.
- [Node.js](https://nodejs.org/) 22.19 or newer

### 1. Try it on your computer

Clone this repo, then:

```shell
npm install
cp .dev.vars.example .dev.vars
```

Add your shiny new API key to `.dev.vars`, which git ignores, and start the worker:

```shell
npm run dev
```

Open http://localhost:8787/?lat=28.385233&lon=-81.563873 in your browser. You should receive the following response:

> **200 OK** <br>
> **access-control-allow-headers:** `*` <br>
> **access-control-allow-methods:** `GET, OPTIONS` <br>
> **access-control-allow-origin:** `*`<br>
> **cache-control:** `public, max-age=1500`<br>
> **content-type:** `application/json;charset=UTF-8` <br>
> `{"CURRENT":{"weather": ⛄ ☀️⛅☔ ... },"FORECAST":{"list":[ ... ]},"AIR":{"list":[ ... ]}}`

If your key isn't working yet, each entry will have OpenWeather's error in it instead:

> `{"CURRENT":{"cod":401,"message":"Invalid API key. Please see https://openweathermap.org/faq#error401 for more info."}, ... }`

`npm run dev` sets `DEBUG` to `"true"`, which lets any origin in. Leave it as `"false"` in `wrangler.toml`, so that your live worker only answers your app.

### 2. Put it live

In `wrangler.toml`, set `name` to what you'd like to call your worker, and `ALLOWED_ORIGINS` to your app's address. For more than one, separate them with commas. Then publish it, and store your API key as a [secret](https://developers.cloudflare.com/workers/configuration/secrets/):

```shell
npm run deploy
npx wrangler secret put API_KEY
```

Now open `https://YOURWORKER.YOURACCOUNT.workers.dev` in your browser. As you're not visiting from your app, you should receive the following response:

> **403 Not a whitelisted domain.** <br>
> **content-length:** `42` <br>
> **content-type:** `text/plain;charset=UTF-8` <br>
> `Requests are not allowed from this domain.`<br>

If you use OpenWeather's data in your app, their free plan asks you to [credit them](https://openweathermap.org/faq) somewhere visible.

### Prefer to copy and paste?

`worker.js` has no dependencies, so you can skip the command line. Create a new worker in the Cloudflare dashboard, replace its code with `worker.js`, and deploy it. Then in its settings, add a variable named `ALLOWED_ORIGINS` and a secret named `API_KEY`.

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

## Updating from version 1

Version 1 was a single file using Cloudflare's older Service Worker format. Version 2 is an [ES module](https://developers.cloudflare.com/workers/reference/migrate-to-module-workers/), and its settings live outside the code:
- `bDBG` is now the `DEBUG` variable.
- `aAllowed` is now the `ALLOWED_ORIGINS` variable, separated by commas.
- `aToFetch` is now `fEndpoints`, which is given your secrets and variables.
- `WB_KEY` is now a secret named `API_KEY`. `npm run deploy` removes any plain variables that aren't in `wrangler.toml`.
- The example uses OpenWeather instead of Weatherbit, so the names and data in the response are different. To stay with Weatherbit, put your old URLs in `fEndpoints`.

## What happens when... 🔥🔥🔥🔥

### What happens if my Cloudflare worker uses up its quota?

At the time of writing, the free Workers plan has a limit of 100,000 requests a day, which resets at midnight UTC. What happens after that depends on how your route is set up: 'Fail closed' returns a Cloudflare error page (`1027`), while 'Fail open' responds as if there is no worker at all. Either way, your app won't get the JSON it's expecting, and should handle that gracefully.

Details on limits: [Daily requests](https://developers.cloudflare.com/workers/platform/limits/#daily-requests)

---

#### How many fetch subrequests can I make on a CF Worker?

CF caps the number of subrequests at 50 (on the Free plan), with each redirect counting towards this limit. This means that the total number of subrequests may be greater than the total number of `fetch(request)` calls in your Worker's code [[1]](https://developers.cloudflare.com/workers/platform/limits/#subrequests).

#### What if I go over quota on one of my 3rd party APIs?

Third parties may handle this differently, though rejection will likely come in the form of some flavour of `4XX`, with `429 Too Many Requests` typical for rate limiting. OpenWeather, for example, responds with:
`{ "cod": 429, "message": "Your account is temporary blocked due to exceeding of requests limitation of your subscription type. Please choose the proper subscription http://openweathermap.org/price" }`

But as you can see, it still returns a valid JSON object. So long as the response is JSON, our example passes it along for the client to handle. In this case, checking that `CURRENT.weather`, `FORECAST.list` and `AIR.list` are there before you use them should be sufficient to handle the issue gracefully.

#### What if I am using sloooowApi.com?

CF states that the average worker uses around 2.2ms of CPU time per request, with a cap of 10ms on the free plan, and 30 seconds by default on the paid plan [[2]](https://developers.cloudflare.com/workers/platform/limits/#cpu-time). So, long-running computing processes have a hard ceiling. However, this doesn't include response times. There's **no 'hard limit'** on the amount of "real-time" a Worker may use waiting for a fetch response, as long as the client that made the request remains connected [[3]](https://developers.cloudflare.com/workers/platform/limits/#subrequests).

## Further Reading

If you're new to Cloudflare Workers, these articles are a good place to start:
- [Introducing Cloudflare Workers: Run JavaScript Service Workers at the Edge](https://blog.cloudflare.com/introducing-cloudflare-workers/)
- [How Workers Work](https://developers.cloudflare.com/workers/reference/how-workers-works/)

This project was greatly inspired by these two articles by Chris Ferdinandi, who provides a great intro to the subject:
- [Getting started with serverless using Cloudflare Workers and vanilla JS](https://gomakethings.com/getting-started-with-serverless-using-cloudflare-workers-and-vanilla-js/)
- [How to create a middleman API with Cloudflare Workers and vanilla JS](https://gomakethings.com/how-to-create-a-middleman-api-with-cloudflare-workers-and-vanilla-js/)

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
