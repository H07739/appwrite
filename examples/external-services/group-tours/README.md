# Group tours

Group tours combines public trip listings from Intrepid Travel, G Adventures and Exodus Adventure Travels. The adapters read the operators' public catalog and detail pages. The G Adventures adapter joins public destination tour codes with same-site sitemap links. A search returns published trips and links to the operator. Details include the daily itinerary and a USD starting price when the site provides it. Displayed prices describe the public listings and do not confirm a departure or a booking.

The supported destinations are Morocco, Egypt, Jordan, Turkey, Italy, Japan and Thailand. Search accepts the English slug or Arabic country name plus an optional title keyword and per-operator limit.

## Deploy the adapters

On a Docker deployment, [run the project setup command](../../../docs/docker-install-ar.md#تهيئة-مثال-الكروبات-السياحية) to deploy all three adapters and register both operations. To configure the example manually, use the steps below.

Run `bun install` in this directory and bundle the Function entry point with `bun build index.js --target=node --format=cjs --outfile=/tmp/group-tours/index.js`. Deploy the resulting `index.js` into three Appwrite Node.js 22 Functions. Set `GROUP_TOUR_PROVIDER` to `intrepid`, `g-adventures`, or `exodus` respectively.

Create the `group-tours` service in streaming contract mode and the child `group-tour-details` operation in direct contract mode with **Require an offer ID** enabled. Add the three Functions to both operations and set each binding's **Provider ID** to the matching variable value. Use the supplied `search-input.json`, `search-result.json`, `details-input.json`, and `details-result.json` contracts.

## Adjust an adapter after deployment

Open **Provider settings** under a Function binding in the operation's Setup. Saved settings apply independently in Test and Production. For example, limit one provider to two destinations and three results per request.

```json
{"operation":"search","destinations":["morocco","jordan"],"defaultDestination":"morocco","maxResults":3}
```

Use `{"operation":"details"}` on a direct details operation. The explicit operation lets the same Function serve a custom endpoint ID. The default destination applies when the request omits that input and the endpoint schema permits omission. A restricted provider returns an empty list for destinations outside its configured list.

## Search and select a tour

Send `POST /v1/external-services/group-tours/production` with this JSON body. Read each `provider_result` event as the operators return their batches.

```json
{"input":{"destination":"المغرب","limit":6}}
```

Take the selected item's `providerId` and `reference`, then send `POST /v1/external-services/group-tours/operations/group-tour-details/production`.

```json
{"providerId":"intrepid","offerId":"<reference from search>","input":{}}
```

In the Console test panel, choose **Tour details** on a result row to pass its reference and provider automatically. The Playground generates both API entries under **External service providers → Project services** from the saved contracts.
