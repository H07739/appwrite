# External service providers

In your project, open **Build → External service providers** and create an endpoint such as `hotel-search`. Assign provider Functions to **Test** and **Production** separately. You can add up to four providers to each environment and select one optional result filter. Each Function runs its active deployment in its configured Appwrite runtime. Keep provider credentials in the Function's environment variables.

## Make a request

Send a POST request to the URL shown in the endpoint editor. Production calls use an Appwrite user session, a user JWT, or a project API key with execution access. Each linked Function must grant its usual execution permissions to the caller. Use **Run test** in the Console as a project administrator to try the Test environment.

```bash
curl -X POST "$APPWRITE_ENDPOINT/external-services/hotel-search/production" \
  -H "X-Appwrite-Project: $APPWRITE_PROJECT_ID" \
  -H "X-Appwrite-JWT: $APPWRITE_USER_JWT" \
  -H 'Content-Type: application/json' \
  -d '{"input":{"city":"Baghdad"}}'
```

`APPWRITE_ENDPOINT` includes `/v1`. For browser requests, use a session or JWT. Keep API keys on trusted servers.

## Implement the Functions

Each provider receives `input`, `environment`, and `endpointId`. It returns an object containing a `data` array. This Node.js example returns one hotel; swap in your provider's API call and map its response to the same shape.

```js
module.exports = async ({ req, res }) => {
  const { input } = req.bodyJson;
  return res.json({
    data: [{ id: "hotel-1", name: input.city + " Hotel", currency: "USD", basePrice: 100 }],
  });
};
```

The optional filter receives the same request plus a `data` array containing the provider results in their configured order. It returns the complete replacement array.

```js
module.exports = async ({ req, res }) => {
  const { data } = req.bodyJson;
  return res.json({
    data: data.map(({ basePrice, ...hotel }) => ({
      ...hotel,
      price: Math.round(basePrice * 1.1 * 100) / 100,
    })),
  });
};
```

## Set the item contracts

The result schema describes one item in the final `data` array. For the example above, require `id`, `name`, and `currency` as strings and `price` as a number. Use a separate provider item schema with `basePrice` instead of `price` when the filter transforms the shape. Leaving that field blank applies the result schema to provider items too.

The schema editor accepts a subset of JSON Schema. Supported keywords are `type`, `properties`, `required`, `items`, and boolean `additionalProperties`. Supported types are `object`, `array`, `string`, `integer`, `number`, `boolean`, and `null`. Declared types are checked without coercion. The endpoint returns `502` if a provider or filter fails or returns items that violate the contract. The response identifies the stage, and Function execution logs provide runtime details.

Providers execute in the configured order and share a 24-second request deadline with the filter. An endpoint accepts up to 64 KiB of input and up to 500 result items. The combined result and filter input are limited to 1 MiB.
