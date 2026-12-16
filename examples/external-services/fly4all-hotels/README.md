# Fly4all guest hotel search

The provider uses the Fly4all website's **Continue as guest** flow to search hotel availability by city, dates, nationality and guest count. It starts a separate browser context for each search and reads the website's first results page. Each result includes the stay total, nightly price, currency and whether the upstream search had finished.

## Deploy

Start [the internal browser bridge](../../../apps/fly4all-web) on the Docker network used by Appwrite Functions. Configure a random 64-character hexadecimal `FLY4ALL_BRIDGE_TOKEN` in a private Compose environment file.

```sh
docker compose --env-file /path/to/private/bridge.env -f apps/fly4all-web/compose.yml up -d --build
```

Deploy this directory as a Node.js 22 Function with `index.js` as its entry point, a 23-second timeout, and the same token stored as a **secret Function variable**. Assign that Function to an external service endpoint and paste [the request schema](./input-schema.json) into **Request input schema** to generate the search form. Set [the result contract](./result-schema.json) as **Result item schema**. The bridge is reachable by its internal Docker hostname and has no published port.

## Search input

```json
{
  "input": {
    "city": "Baghdad",
    "checkIn": "2027-01-13",
    "checkOut": "2027-01-15",
    "nationality": "Iraq",
    "adults": 2
  }
}
```

Use future dates and English city and nationality names as shown in the website's search. The provider currently supports one room with one to six adults. The Function returns only search results; the rates are from Fly4all and may change before a booking is made.
