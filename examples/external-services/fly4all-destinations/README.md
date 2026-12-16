# Fly4all destination lookup

This Appwrite Function searches for cities using the public destination lookup observed on the [Fly4all hotel search page](https://fly4all.com/?service=hotels). It returns destination IDs for use in a hotel search once search access is available.

Use Node.js 22 with `index.js` as the entry point. Attach the Function to a destination lookup endpoint and use [result-schema.json](./result-schema.json) as the result contract. The Function requires no environment variables.

Example request body

```json
{
  "input": {
    "city": "Baghdad",
    "countryCode": "IQ"
  }
}
```

The `countryCode` filter is optional. A successful lookup returns Appwrite's external service envelope `{"data":[...]}`. An empty array means the lookup found no matching city. Transport or upstream failures return HTTP 502.

## Hotel availability

The website uses a separate hotel availability request with the destination ID, check-in and check-out dates, nationality, and room occupancy. The public hotel availability request returned HTTP 403 during verification, so this Function serves destination lookup only. For date-specific hotel rates and availability, use the separate [Fly4all guest hotel provider](../fly4all-hotels), which opens the website and follows its guest search flow.
