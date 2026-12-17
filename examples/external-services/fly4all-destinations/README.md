# Fly4All public destination lookups

One Node.js Function wraps the unauthenticated city and airport searches used by [Fly4All's public search page](https://fly4all.com/). The city lookup returns destination IDs. The airport lookup returns IATA codes and basic location labels. Each call returns up to 25 normalized records. It sends no browser cookies or partner credentials.

## Set up the provider in the Console

Deploy `index.js` as a Node.js 22 Function with a 10-second timeout. Grant execute permission to the authenticated users who are allowed to use the lookup. Under **Build → External service providers**, create the endpoints below. For each endpoint, select streaming contract mode, add the same Function to the desired Test and Production profiles, and set its **Provider settings**.

| Endpoint ID | Provider settings | Request schema | Result item schema |
| --- | --- | --- | --- |
| `fly4all-destinations` | `{"lookup":"cities"}` | [City input](city-input-schema.json) | [City result](result-schema.json) |
| `fly4all-airports` | `{"lookup":"airports"}` | [Airport input](airport-input-schema.json) | [Airport result](airport-result-schema.json) |

The Function defaults to the city lookup when no provider settings are supplied, preserving the original city contract. A single Function deployment serves both endpoints. Appwrite generates their request fields, schemas and example execution in **Playground → REST → External service providers** from the saved configuration.

## Try a lookup

With an Appwrite project session, use `POST /v1/external-services/fly4all-destinations/production` with:

```json
{"input":{"city":"Baghdad","countryCode":"IQ"}}
```

Use `POST /v1/external-services/fly4all-airports/production` with:

```json
{"input":{"query":"BGW","countryCode":"IQ"}}
```

The country filter is optional. Appwrite emits a `provider_result` containing normalized records and a terminal `done` event. An empty data array means there were no matches. An upstream refusal or network failure reports a provider error.

## Fares and availability

These operations populate destination and airport selectors. Live schedules, fares, availability and booking require a separate supplier integration with approved access. CodeScope's [travel partner program](https://codescope.dev/travel-api) lists flights as available to approved partners and the other products as upcoming.

## Tests

Run `node --test examples/external-services/fly4all-destinations/index.test.js` from the repository root.
