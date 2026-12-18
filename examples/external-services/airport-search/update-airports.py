"""Build the airport search index from the public-domain OurAirports CSV."""
import csv
import io
import json
import re
from pathlib import Path
from urllib.request import urlopen

SOURCE = "https://davidmegginson.github.io/ourairports-data/airports.csv"
DESTINATION = Path(__file__).with_name("airports.jsonl")
AIRPORT_TYPES = {"small_airport", "medium_airport", "large_airport"}

with urlopen(SOURCE, timeout=45) as response:
    reader = csv.DictReader(io.TextIOWrapper(response, encoding="utf-8-sig", newline=""))
    airports = [
        {
            "iataCode": row["iata_code"],
            "name": row["name"],
            "city": row["municipality"],
            "countryCode": row["iso_country"],
            "type": row["type"],
            "scheduled": row["scheduled_service"] == "yes",
        }
        for row in reader
        if row["type"] in AIRPORT_TYPES
        and re.fullmatch("[A-Z]{3}", row["iata_code"])
        and re.fullmatch("[A-Z]{2}", row["iso_country"])
        and row["name"]
    ]

if len(airports) < 1000:
    raise ValueError("Unexpectedly small airport dataset")
airports.sort(key=lambda airport: (airport["iataCode"], airport["name"]))
DESTINATION.write_text(
    "".join(json.dumps(airport, ensure_ascii=False, separators=(",", ":")) + "\n" for airport in airports),
    encoding="utf-8",
)
print(f"Indexed {len(airports)} airports")
