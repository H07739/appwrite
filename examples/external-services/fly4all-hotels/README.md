# Fly4all guest hotel services

The provider uses the Fly4all website's **Continue as guest** flow to search hotel availability by city, dates, nationality and guest count. It starts a separate browser context for each search and reads the website's first results page. Each result includes the stay total, nightly price, currency and whether the upstream search had finished.

## Deploy

Start [the internal browser bridge](../../../apps/fly4all-web) on the Docker network used by Appwrite Functions. Configure a random 64-character hexadecimal `FLY4ALL_BRIDGE_TOKEN` in a private Compose environment file.

```sh
docker compose --env-file /path/to/private/bridge.env -f apps/fly4all-web/compose.yml up -d --build
```

Deploy this directory as a Node.js 22 Function with `index.js` as its entry point, a 23-second timeout, and the same token stored as a **secret Function variable**. Assign that Function to an external service endpoint and paste [the request schema](./input-schema.json) into **Request input schema** to generate the search form. Set [the result contract](./result-schema.json) as **Result item schema**. The bridge is reachable by its internal Docker hostname and has no published port.

Deploy the same code in two more Functions, each with the same secret token and its own `FLY4ALL_HOTEL_OPERATION` variable. Create the operations under the main service `fly4all-hotels` and configure Test and Production as needed.

| Operation ID | Function variable value | Result item schema |
| --- | --- | --- |
| `fly4all-hotel-details` | `details` | [Hotel details](./details-result-schema.json) |
| `fly4all-hotel-rooms` | `rooms` | [Room offers](./rooms-result-schema.json) |

Both operations use the [selection request schema](./selection-input-schema.json). The project’s Playground automatically documents the saved search and both operations under **External service providers → Project services**.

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

Use future dates and English city and nationality names as shown in the website's search. The provider currently supports one room with one to six adults. Each selectable result includes a `detailsRef` for that hotel's stay and guest selection. The rates are from Fly4all and may change.

## Select a hotel

In the main service's **Test** tab, run a search and choose **Hotel details** or **Room offers** on the hotel's row. Details include the description, amenities and photo links when Fly4all supplies them. **View JSON response** includes the raw photo URLs. Room offers include availability, nightly and total prices, and any supplied meal, refund and cancellation terms.

For an application, call the main production search, take `detailsRef` from the selected item, and send the following body to `POST /v1/external-services/fly4all-hotels/operations/fly4all-hotel-details/production` or `POST /v1/external-services/fly4all-hotels/operations/fly4all-hotel-rooms/production`.

```json
{
  "input": {
    "detailsRef": "<detailsRef from the search result>"
  }
}
```

The reference is valid for up to 15 minutes. Run a new search if it expires. The operations return hotel information and offers for the originally selected dates and guests.
