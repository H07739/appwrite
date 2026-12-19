# OurAirports search provider

Deploy the directory as a Node.js 22 Appwrite Function with `index.js` as the entrypoint. The runtime uses the bundled `airports.jsonl` snapshot without network requests or an API key. The snapshot contains 8,798 open airports with IATA codes as of December 18, 2026. Regenerate it with `python3 update-airports.py` and redeploy to refresh the data. The data comes from [OurAirports](https://ourairports.com/data/) and is in the public domain.

Create the contract operation `search-airports` with the bundled input and result schemas. Add an OurAirports provider, then assign the published Function to the operation. In Playground, select the flight section and open the contract operation. Pick OurAirports and choose **Run test** if the section is in Test.

Send a body such as `{"providerId":"<provider-id>","input":{"query":"بغدا","limit":5}}`. Search accepts a partial airport or city name, a country name in Arabic or English, or an IATA code. A two-letter IATA prefix such as `BG` can suggest airports including `BGW`. It handles common spelling errors and swapped letters. Airport names come from the source. Arabic country names and selected common Arabic airport and city aliases are indexed separately. The response contains a ranked `data` array with airport, city, country and IATA fields. The default limit is 10 and the maximum is 30.

The alias list covers 160 airport codes, including all 12 Iraqi codes in the bundled snapshot. Try `مطار القيارة`, `الموصل`, `الناصرية`, `لندن هيثرو` or `طهران مهرآباد`. Multiple airports can serve the same city. Check the IATA code before selecting a suggestion. A match does not guarantee a scheduled route, seat availability or public access. Rebuild and deploy the Function after updating its code or snapshot.

Run the provider tests with `node --test index.test.js`.
