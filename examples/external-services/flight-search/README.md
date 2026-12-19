# Flight search contract adapter

Deploy `index.js` as a Node.js 22 Appwrite Function with a 15-second timeout. Create the contract operation `search-flights` with the bundled schemas, then map it to the Function. Leave the airport lookup operation mapped to its own Function.

In Playground, select **الطيران → الطيران → search-flights**. Pick the journey type, cabin, and passenger counts. In Test, select **Find departure airport** or **Find arrival airport** when the same contract also provides a compatible `search-airports` operation. Enter a city or airport code, run the lookup, and choose a result to fill the code. You can also enter each IATA code manually. Choose **Run test** after entering the route.

| Journey type | Route fields |
| --- | --- |
| `one_way` | One item in `segments`, with origin, destination and departure date |
| `round_trip` | One outbound item and `returnDate`. The adapter reverses the airport codes for the return. |
| `multi_city` | Two to six items in `segments`, each with its own airports and departure date |

The four cabin values are `economy`, `premium_economy`, `business`, and `first`. Adults and children may occupy up to nine seats. Assign at most one lap infant per adult.

```json
{
  "providerId": "<provider-id>",
  "input": {
    "tripType": "round_trip",
    "cabin": "economy",
    "adults": 2,
    "children": 1,
    "infants": 0,
    "segments": [
      { "origin": "BGW", "destination": "IST", "date": "2027-01-10" }
    ],
    "returnDate": "2027-01-16"
  }
}
```

Add `DUFFEL_ACCESS_TOKEN` as a **secret Function variable** in the Appwrite Console to query [Duffel Flight Offers](https://duffel.com/docs/api/offer-requests/create-offer-request). The `source` field distinguishes Duffel sandbox offers (`duffel-test`) and live offers (`duffel-live`). Without a token, `FLIGHT_SEARCH_DEMO=true` enables an example offer in Test only. Example offers carry `source: "demo"` and are for verifying the form and request flow. Production requires a live token.

Run adapter tests with `node --test index.test.js`.

The Console and Playground validate airport codes before sending the request. Use IATA codes with three English letters. The return date is shown only for a round trip, and additional segments are available only for multi-city travel.

The adapter returns up to 20 usable offers in provider order. Incomplete offers are skipped. A non-empty list without any usable offer reports an upstream error, while an empty list is a successful search with no matches.
