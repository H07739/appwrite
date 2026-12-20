# External service providers

## Create a section and contract

1. Open **Build → External service providers**. Add a section with a name and an environment. Start in **Test** to try an integration with your Console session.
2. Open the section, add a named contract and define its operations. Each operation has an input schema and a schema for each returned item. Use the field editor or JSON, then save.
3. Deploy the Node.js, Python, or Go Functions for that contract. Choose **Add contract provider** and select a Function for each operation.
4. Open the provider test panel or [use the generated Playground documentation](#generated-contract-documentation). Review the operation, provider and environment before running a request.

For a working example, see [airport search](#airport-search-example). New installations contain no example sections or Functions. To maintain an existing integration using `/v1/external-services/`, see the [legacy endpoint reference](#legacy-endpoint-reference) below.

## Add a function provider to a contract

In **External service providers → Section → Contracts**, select the contract and choose **Add contract provider**. Enter a name and select an enabled Node.js, Python, or Go Function with an active deployment for every operation. You can reuse one Function for several operations. If you add a new operation, edit each provider to map that operation before calling the provider again. Configure credentials as secret Function environment variables.

Call the selected provider with `POST /v1/external-service-sections/{sectionId}/contracts/{contractId}/operations/{operationId}/{environment}`. Pass `providerId` and your schema fields in `input`. The environment must match the section. The Function receives `input`, `endpointId` (the operation ID), `providerId`, `environment` and `correlationId`, plus `offerId` when provided. Return a JSON object with a `data` array whose items match the saved result schema. Each operation can use a different runtime. The Playground lists both provider management and execution under **External services → Sections**.

In **Functions**, create a function from the Python or Go starter and deploy it. Open the contract provider editor to choose the deployed function. The default fork install enables Node.js 22, Python 3.12 and Go 1.24. On an existing install with a custom runtime allowlist, include the Python and Go runtime IDs you plan to deploy.

### IPWhois Free example

Deploy [the IPWhois adapter](../examples/external-services/ipwhois/index.js) as a Node.js Function with `index.js` as the entrypoint. Add a Function variable named `IP_CONTRACT_ID` with the ID of your IP contract. In the contract, save a provider that maps `get-ip`, `get-ip-country`, and `get-ip-isp` to that Function.

In Playground, open **External services → Sections → Execute a contract operation**. Select the corresponding operation ID and send `{"providerId":"<provider-id>","input":{}}` for `get-ip`. The adapter returns the caller address observed by Appwrite. For the other two operations, put a public IPv4 or IPv6 address in `input.ip`. The adapter sends that address to the [IPWhois Free endpoint](https://ipwhois.io/documentation), which has a shared limit of 1,000 requests per day per outbound IP. The `get-ip` operation uses no lookup quota.

### Test or delete contract operations

Open a provider and select **Test provider operation**. Choose an operation, fill the generated fields, and select **Run test**. The result uses the operation’s output schema. The test runs in the section’s configured environment, so running a Production operation can change live data.

Open an operation and select **Delete operation** to remove it and its provider mappings. **Delete contract** removes the contract, all its operations and provider mappings. Both actions require confirmation and preserve the linked Functions. The Playground lists both delete endpoints under **External services → Sections**.

### Generated contract documentation

Open a saved operation and select **View in Playground** to see its generated reference. Playground groups operations by section and displays the contract and operation names, environment, configured provider IDs, request schema, result schema, and a cURL command. Changes to a contract, operation schema, or provider mapping are reflected in the generated reference after saving. Deleting an operation removes its reference. Test operations use the section’s provider test panel or a Console administrator session.

Use **Section documentation** to open the guide for a section and browse its contracts. **Contract documentation** lists the saved operations and explains how to choose a provider. Follow an operation link for its POST URL, authentication instructions, sample JSON body, and output schema. These guides are generated even when a section has no contracts or a contract has no operations yet.

In the project Playground, use the **External service sections** menu to open a saved section. Follow the contract and operation links. A Test operation shows a provider selector and input fields above the reference. Choose **Run test** to execute it using the current Console session and display the result. Production operations use the standard request builder and the project’s configured permissions.

From the section overview, a contract or an operation in Playground, choose **Export section OpenAPI** to download an OpenAPI 3.1 JSON file. It includes the operations in the selected environment and groups them by contract. Paths and schemas follow the saved definitions at download time. The file lists eligible provider IDs and the required authentication method, without Function bindings, API keys or session values. Review project IDs, schema descriptions and defaults before sharing. Download a fresh file after changes. The button appears after the first operation is saved.

### Airport search example

The [OurAirports provider](../examples/external-services/airport-search/README.md) supplies a `search-airports` operation using bundled public airport data. Try `بغدا`, `الناصرية`, `مطار القيارة`, `Iraq`, `Bagdad`, or an IATA code such as `BGW` in Playground. The generated contract reference lists the request fields and response schema.

### Flight search example

The [flight search adapter](../examples/external-services/flight-search/README.md) supports one-way, round-trip, and multi-city searches with four cabin classes and separate counts for adults, children, and lap infants. In Playground, open `search-flights` under the flight contract and use the segment rows to select airports and dates. In Test, choose **Find departure airport** or **Find arrival airport** to look up a city or partial IATA code, then pick a result. This runs the selected provider’s compatible `search-airports` operation in the same contract only when you submit the lookup. Manual IATA entry remains available. The example adapter can return labelled demo results in Test. Add a Duffel token as a secret Function variable to query the provider.

### Pause or resume a contract provider

Under **Contract providers**, choose **Pause provider** to block new executions through that provider. Calls already running can finish. Its bindings, deployed Functions and metrics remain available. Editing a paused provider keeps it paused. **Resume provider** restores execution when all operations have mappings. New and existing providers default to enabled.

Project owners and administrators can use `PATCH /v1/external-service-sections/{sectionId}/contracts/{contractId}/providers/{providerId}/status` in admin mode with a Console session. Send `{"enabled":false}` to pause or `{"enabled":true}` to resume. The response includes the provider ID, name, bindings and enabled flag. Repeating the same request is safe. Playground only suggests enabled providers with a complete mapping.

### Set a contract provider timeout

Choose **Add provider** or **Edit provider** to set the wait limit for its operations. Send an integer `timeoutSeconds` from 1 to 24, or 0 to inherit the default. Omitting the field on update preserves the saved limit. A shorter Function timeout still applies. Timing out the caller does not undo side effects of an already running Function.

### Provider performance and removal

Open a contract provider and choose **Provider performance**. Select an operation to review request counts, average and range of provider wait times, and the ten most recent runs. Each run includes total elapsed time, the Function response status when available, result count, a safe error category for failures, and a correlation ID. The history starts when performance tracking is deployed. Requests rejected before provider execution, such as invalid contract inputs, do not appear.

The success rate uses all recorded requests for the selected operation and provider. Filter the ten recent entries by correlation ID or select **Show failures only**. The summary stays unchanged while filtering. Copy an ID to match it against server logs. **Refresh every 30 seconds** polls while the panel is open and the tab is visible.

Use **Delete provider** and confirm to remove the provider, its operation mappings, and its performance history. Linked Functions remain available. The administration endpoints are documented in **Playground → External service providers → Sections**.

## Legacy endpoint reference

This reference describes the previous endpoint model. Its setup screens refer to older Console versions. The current sections API uses the operation path above and a selected provider ID.

In your project, open **Build → External service providers** and create an endpoint such as `hotel-search`. Assign provider Functions to **Test** and **Production** separately. Add the provider Functions for each environment and select an optional result filter. Each Function runs its active deployment in its configured Appwrite runtime. Keep provider credentials in the Function's environment variables.

Use **New service** to name the service and choose a Function by name. The Console generates the endpoint ID when you save. Open **Try service** to send a test request, **Performance** to check timings, and **Setup** to change providers. The API URL, custom endpoint ID and schemas are under **Advanced settings** in Setup.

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

## Configure the test form

Set **Request input schema** on the endpoint and save it. In **Test**, the Console generates input fields from the schema's `properties`. It uses text, date, number, and choice controls, with JSON editors for arrays and objects. The API checks this same schema in both environments. Existing endpoints with an empty schema continue to accept a raw JSON object.

```json
{
  "type": "object",
  "properties": {
    "city": { "type": "string", "title": "Destination city", "minLength": 2 },
    "checkIn": { "type": "string", "title": "Check-in date", "format": "date" },
    "limit": { "type": "integer", "minimum": 1, "default": 10 }
  },
  "required": ["city", "checkIn"]
}
```

Input schemas support the item contract keywords below, plus `title` and `description` for field labels and help text, `default` for the initial form value, `format: "date"` and length bounds (`minLength`, `maxLength`) for strings, and range bounds (`minimum`, `maximum`) for numbers. Defaults populate the Console form. Direct API callers supply required values themselves. The API returns HTTP 400 when the input fails validation.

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

The project's **Playground → REST → External service providers → Project services** lists the saved main services and related operations. It generates their paths, request input and response data documentation from the saved endpoint configuration. If a parent result declares an operation action, the child documents which result field to copy into the request. Saved edits and deletions are reflected the next time the Playground reads the project configuration.

The Console generates its results table from the properties in **Result item schema**. Arrange those properties in the order you want them displayed. The `title` annotation labels a column, `description` adds a tooltip, and `x-hidden: true` hides a column from the table. A numeric field can use `x-currency` to name a sibling string field containing an ISO currency code. With no declared properties, the table takes column names from the returned records. **View JSON response** shows the full payload, including hidden and undeclared fields.

Use the result item schema's root `x-operations` annotation to add actions to Test results. Each entry has an `endpointId` for a child operation, a `label` for the button and a `field` for a string field declared on both the result item and the child operation's request schema. The Console passes the selected row's field to the child's Test endpoint. The action appears on rows with a value and when the operation has a Test provider. The field may be hidden from the results table.

In single-response JSON mode, providers execute in the configured order and share a 24-second request deadline with the filter. An endpoint accepts up to 64 KiB of input and up to 500 result items. The combined result and filter input are limited to 1 MiB.

For a result action that opens a direct contract operation, declare a string `providerId` in the result item schema and return the selected row's provider binding ID. The Console sends that provider ID to the child operation. If the child requires an offer reference, the Console also sends the selected action field as `offerId`.

## Monitor provider performance

Open an endpoint in the Console and switch between **Test** and **Production** to see each environment’s request counts, success rate, average duration and recent performance. Each provider and filter has its own counts and timings. **Latest test timing** shows the total pipeline time and how long each attempted stage took, including failures. The total includes the time spent combining and validating results.

Metrics accumulate from the time this feature is enabled. A provider skipped after an earlier failure is never counted as an attempted call. Endpoint metrics cover requests that reach the pipeline. Project owners and administrators can also read the counters at `GET /v1/external-services/:endpointId/metrics/:environment`. Test responses include the timing breakdown in `metrics`, while the production response keeps its existing shape.

## Group related operations

Open a main service and select **Service operations → New operation**. For example, use a main service for hotel search, then add operations for hotel details and booking. Give each operation its own input schema, providers, filter, and result schema. The parent does not run automatically when you call an operation.

The main service keeps its existing URL, such as `/external-services/hotels/production`. An operation's URL includes both endpoint IDs, such as `/external-services/hotels/operations/hotel-details/production`. Use the editor's **API URL** field to copy it. You can test each operation and inspect its performance separately. Remove a service's operations before deleting the main service.

## Grant access to service variables

In the main service, open **Service variables → Add variable**. Enter a name and a value of up to 4096 bytes, then select the provider functions allowed to read it. Each selection applies to one operation and one environment. You can also grant access to a provider on the main service itself. Use the group checkbox to select all the operation’s current providers in both environments together. Providers added later need their own grants. An empty selection grants no access. When editing a variable, leave the value blank to keep it and change only the access selections.

Appwrite encrypts the value in storage and sends it only to an authorized provider for that invocation. The value is write-only in the management API and Console. For Node.js providers, read it from `req.bodyJson.variables?.PARTNER_KEY`; other runtimes can read the same field from the JSON request body. Code running the provider can use the value to authenticate with its partner. Keep variable values out of provider logs and returned data.

## Receive results as providers finish

Send the same POST request with `"stream": true`. The endpoint runs up to eight providers concurrently within the existing 24-second deadline and returns `application/x-ndjson`. Use a streaming client such as `curl -N` and parse each line as a separate JSON object.

```bash
curl -N -X POST "$APPWRITE_ENDPOINT/external-services/hotel-search/production" \
  -H "X-Appwrite-Project: $APPWRITE_PROJECT_ID" \
  -H "X-Appwrite-JWT: $APPWRITE_USER_JWT" \
  -H 'Content-Type: application/json' \
  -d '{"input":{"city":"Baghdad"},"stream":true}'
```

- `started` reports `totalProviders` and whether the endpoint has a result filter.
- `provider` reports the configured provider number (starting at 1), its `itemCount`, and its `data` when the endpoint has no filter. The event order reflects completion order.
- `provider_error` reports a failed provider. Other providers continue within the deadline.
- `complete` is the last line. It gives the final `data`, `failedProviders`, and a `status` of `complete`, `partial`, or `failed`. Use the final array to reconcile earlier batches. An interrupted connection without this line does not confirm completion.

If a result filter is configured, provider events report progress only. The filter runs once on successful batches in configured provider order, and the final line carries its validated output. Raw provider rows stay inside the service. In test mode the final line also includes `metrics`. HTTP errors still apply to requests rejected before streaming begins. Omit `stream` to keep the existing single JSON response.

## Run a Section contract

A main service is the Section. Save a separate operation for each logical endpoint, such as search, details, booking or cancellation. Set **Operation mode** to **Stream provider results** or **Target one provider** in the operation's Setup. The same operation contract applies to Test and Production. Each environment keeps its own adapter Functions, provider bindings and optional filter.

Provide both `inputSchema` and `resultSchema`. Every object in these schemas must set `additionalProperties: false`, including nested objects. Use `required` to require fields and scalar `enum` constraints for values such as supported currencies. Adapter code maps supplier IDs, prices and currency codes into these fields before returning `{"data":[...]}`. Set an optional `providerSchema` if a filter expects a different intermediate shape. A contract filter runs on each successful provider batch within that provider's deadline. Only a batch that passes the final schema is sent to the caller.

In the management API, place `contract` alongside the schemas and `providerOptions` inside each profile. An operation can give the same provider a consistent public ID across its adapters and environments. Lower priority numbers get the first available execution slots. Provider completion determines delivery order. The timeout applies to both the adapter and its filter and is capped by the 24-second request deadline.

```json
{
  "contract": {"mode": "stream"},
  "production": {
    "providers": ["supplier-hotel-search"],
    "filter": "",
    "providerOptions": {
      "supplier-hotel-search": {"id": "supplier-a", "enabled": true, "priority": 0, "timeoutSeconds": 5}
    }
  }
}
```

Grant credentials via **Service variables** using the adapter Function, operation and environment. Keep credentials and raw supplier data inside the adapter. Contract execution rejects outputs containing known scoped or secret credentials. Adapter and filter Functions remain trusted project code.

### Configure provider settings

In an operation's **Setup**, pick **Test** or **Production** and open **Provider settings** under the adapter. Save a JSON object accepted by that Function. A Function can read it as `req.bodyJson.providerSettings`. The setting is attached only to that adapter's invocation. To remove it, clear the field and save the operation.

Settings are visible to administrators who can edit the operation. Store API keys and other credentials in **Service variables**. Use the input schema's `enum` to offer fixed choices in **Try service**. The form sends each choice with its declared JSON type.

### Streaming search

POST to the normal operation URL with `{"input":{...}}` and read NDJSON. The response begins with `started`. Every provider that succeeds emits `provider_result` with `providerId`, `latencyMs`, and `normalizedData`. Individual failures emit `provider_error` with the provider ID, latency, and an error code such as `timeout`, `unavailable`, `invalid_output`, or `result_limit`. The last event is `done`. It includes `totalProviders`, `queriedProviders`, `succeededProviders`, `failedProviders`, and the combined `data`. `queriedProviders` counts adapters dispatched before the request deadline. Every event shares a server-generated `correlationId`, also present in structured API logs. An interrupted stream without `done` leaves completion unconfirmed.

### Targeted details or booking

Set `contract.mode` to `direct`. Send the selected provider ID and its opaque offer reference alongside the operation's validated input.

```json
{
  "providerId": "supplier-a",
  "offerId": "selected-offer-reference",
  "input": {}
}
```

Set `contract.requireOfferId` when selecting a provider-specific offer is required. The success response includes `data`, `providerId`, and `correlationId`. A failed direct execution returns HTTP 502. To allow ordered fallback for a read-only lookup, explicitly set both `contract.readOnly` and `contract.fallback` to `true`. Requests carrying an offer ID always stay with the selected provider. Keep fallback off for booking and cancellation.

The Playground generates the request schema and transport instructions from the saved configuration. Existing endpoints without a contract mode keep their original execution and event format.
