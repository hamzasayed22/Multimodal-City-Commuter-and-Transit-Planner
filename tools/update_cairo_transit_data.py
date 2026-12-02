import csv
import io
import json
import math
import re
import urllib.request
import zipfile
from pathlib import Path, PurePosixPath


ROOT = Path(__file__).resolve().parents[1]
JS_DIR = ROOT / "js"
METRO_SOURCE_URL = (
    "https://raw.githubusercontent.com/Ibrahim-elrashidy/tareek/"
    "d84b7c226d583e0fbc9ea4fa06b364d9339656b1/data/metro.json"
)
BUS_DOWNLOAD_URL = "https://data.transportforcairo.com/documents/88/download"
BUS_SOURCE_URL = "https://data.transportforcairo.com/catalogue/#/document/88"
METRO_SOURCE_COMMIT = "d84b7c226d583e0fbc9ea4fa06b364d9339656b1"
BUS_DATASET_PUBLISHED_DATE = "2025-09-09"

ENGLISH_NAMES = {
    "إسكندرية الزراعي": "Alexandria Agricultural Road",
    "العقيد أحمد عبد الرحيم": "Colonel Ahmed Abdelrahim",
    "شبرا بنها": "Shubra-Benha",
    "بهتيم": "Bahtim",
    "مسطرد": "Mostorod",
    "الخصوص": "El-Khosous",
    "المرج": "El-Marg",
    "القلج": "Qalyub",
    "مؤسسة الزكاة": "Mossasat El-Zakah",
    "الفريق إبراهيم العرابي": "El-Arabi",
    "السلام": "El-Salam",
    "عدلي منصور": "Adly Mansour",
    "طريق السويس": "Cairo-Suez Road",
    "أكاديمية الشرطة": "Police Academy",
    "المقطم": "Mokattam",
    "التوفيقية": "Tawfikiya",
    "السودان": "Sudan",
    "إمبابة": "Imbaba",
    "البوهي": "El-Bohy",
    "القومية": "El-Qawmia",
    "الطريق الدائري": "Ring Road",
    "محور روض الفرج": "Rod El-Farag Axis",
    "الكيت كات": "Kit Kat",
    "صفاء حجازي": "Safaa Hegazy",
    "ماسبيرو": "Maspero",
    "محطة الجيش": "El-Geish",
    "العباسية": "Abbassiya",
    "محطة المعرض": "Fair Zone",
    "جمال عبد الناصر": "Nasser",
    "محطة هليوبوليس": "Heliopolis",
    "الهايكستب": "El-Haykestep",
    "جامعة القاهرة": "Cairo University",
    "المنيـب": "El-Mounib",
    "المنيب": "El-Mounib",
    "طرة البلد": "Tora El-Balad",
    "ثكنات المعادي": "Thakanat El-Maadi",
    "الملك الصالح": "El-Malek El-Saleh",
    "سعد زغلول": "Saad Zaghloul",
    "حمامات القبة": "Hammamat El-Qobba",
    "حدائق الزيتون": "Hadayek El-Zaytoun",
    "حلمية الزيتون": "Helmeyet El-Zaytoun",
    "أم المصريين": "Omm El-Masryeen",
    "المظلات": "El-Mazallat",
}

LINE_COLORS = {"M1": "#cf3434", "M2": "#e5a326", "M3": "#368b58"}
OLD_STATIONS_PATH = JS_DIR / "cairo-metro-data.js"


def fetch_text(url):
    return fetch_bytes(url).decode("utf-8-sig")


def fetch_bytes(url):
    request = urllib.request.Request(
        url, headers={"User-Agent": "MasarTransitPlanner/1.0"}
    )
    with urllib.request.urlopen(request, timeout=90) as response:
        return response.read()


def parse_csv(text):
    return list(csv.DictReader(io.StringIO(text)))


def read_gtfs_tables():
    bundle = zipfile.ZipFile(io.BytesIO(fetch_bytes(BUS_DOWNLOAD_URL)))
    nested_archives = [
        name for name in bundle.namelist()
        if PurePosixPath(name).suffix.lower() == ".zip"
    ]
    if len(nested_archives) > 1:
        raise ValueError("The TfC download contains more than one GTFS archive.")
    if nested_archives:
        feed = zipfile.ZipFile(io.BytesIO(bundle.read(nested_archives[0])))
        bundle.close()
    else:
        feed = bundle

    filenames = (
        "agency.txt",
        "feed_info.txt",
        "routes.txt",
        "stops.txt",
        "trips.txt",
        "stop_times.txt",
    )
    members = {
        PurePosixPath(name).name.lower(): name
        for name in feed.namelist()
        if not name.endswith("/")
    }
    tables = {}
    with feed:
        for filename in filenames:
            member = members.get(filename)
            if not member:
                raise ValueError(f"The TfC GTFS archive is missing {filename}.")
            text = feed.read(member).decode("utf-8-sig")
            tables[filename] = parse_csv(text)
    return tables


def read_previous_stations():
    if not OLD_STATIONS_PATH.exists():
        return []
    source = OLD_STATIONS_PATH.read_text(encoding="utf-8")
    start = source.find("{")
    end = source.rfind("}")
    if start < 0 or end < start:
        return []
    try:
        data = json.loads(source[start : end + 1])
        return data.get("stations", [])
    except json.JSONDecodeError:
        return []


def distance_m(a, b):
    lat1, lon1 = math.radians(a["lat"]), math.radians(a["lon"])
    lat2, lon2 = math.radians(b["lat"]), math.radians(b["lon"])
    lat_delta, lon_delta = lat2 - lat1, lon2 - lon1
    value = (
        math.sin(lat_delta / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin(lon_delta / 2) ** 2
    )
    return 6371000 * 2 * math.atan2(math.sqrt(value), math.sqrt(1 - value))


def station_slug(name, index):
    slug = re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")
    return slug or str(index)


def build_metro(source, previous_stations):
    stations_by_id = {}
    lines = []
    for source_line in source["lines"]:
        ref = str(source_line["ref"])
        if ref not in {"1", "2", "3"}:
            continue
        line_id = "M" + ref
        station_ids = []
        shape = []
        for index, source_station in enumerate(source_line["stations"]):
            point = {
                "lat": float(source_station["lat"]),
                "lon": float(source_station["lon"]),
            }
            existing = min(
                previous_stations,
                key=lambda station: distance_m(point, station),
                default=None,
            )
            if existing and distance_m(point, existing) <= 70:
                station_id = existing["id"]
                name = ENGLISH_NAMES.get(source_station["name"], existing["name"])
            else:
                name = ENGLISH_NAMES.get(
                    source_station["name"], source_station["name"]
                )
                station_id = f"{line_id}_{station_slug(name, index)}"

            if station_id not in stations_by_id:
                stations_by_id[station_id] = {
                    "id": station_id,
                    "name": name,
                    "nameAr": source_station["name"],
                    "lat": point["lat"],
                    "lon": point["lon"],
                    "lines": [],
                }
            elif source_station["name"] not in stations_by_id[station_id]["nameAr"]:
                stations_by_id[station_id]["nameAr"] += " / " + source_station["name"]
            if line_id not in stations_by_id[station_id]["lines"]:
                stations_by_id[station_id]["lines"].append(line_id)
            station_ids.append(station_id)
            shape.append([point["lat"], point["lon"]])

        lines.append(
            {
                "id": line_id,
                "name": f"Metro Line {ref}",
                "mode": "metro",
                "color": LINE_COLORS[line_id],
                "stationIds": station_ids,
                "shape": shape,
            }
        )

    return {
        "updatedAt": source["meta"]["date"],
        "source": "OpenStreetMap route relations and Wikidata station coordinates",
        "sourceUrl": (
            "https://github.com/Ibrahim-elrashidy/tareek/tree/"
            f"{METRO_SOURCE_COMMIT}/data/metro.json"
        ),
        "license": "ODbL for OSM-derived network data; CC0 for Wikidata coordinates",
        "licenseUrl": "https://www.openstreetmap.org/copyright",
        "stations": list(stations_by_id.values()),
        "lines": lines,
    }


def build_bus_data():
    tables = read_gtfs_tables()
    agencies = {
        row["agency_id"]: row.get("agency_name", row["agency_id"])
        for row in tables["agency.txt"]
    }
    routes = {
        row["route_id"]: row
        for row in tables["routes.txt"]
        if row.get("route_type") == "3"
    }
    trips = {
        row["trip_id"]: row
        for row in tables["trips.txt"]
        if row.get("route_id") in routes
    }
    stop_times = {trip_id: [] for trip_id in trips}
    for row in tables["stop_times.txt"]:
        if row.get("trip_id") in trips:
            stop_times[row["trip_id"]].append(row)

    patterns = {}
    used_stop_ids = set()
    for trip_id, trip in trips.items():
        times = sorted(
            stop_times[trip_id],
            key=lambda row: int(row.get("stop_sequence") or 0),
        )
        stop_ids = [row["stop_id"] for row in times]
        if len(stop_ids) < 2:
            continue
        used_stop_ids.update(stop_ids)
        key = (trip["route_id"], tuple(stop_ids))
        patterns[key] = {"routeId": trip["route_id"], "stopIds": stop_ids}

    stop_records = {}
    for row in tables["stops.txt"]:
        stop_id = row["stop_id"]
        if stop_id not in used_stop_ids:
            continue
        try:
            lat, lon = float(row["stop_lat"]), float(row["stop_lon"])
        except (TypeError, ValueError):
            continue
        stop_records[stop_id] = {
            "id": "BUS_" + stop_id,
            "name": row.get("stop_name") or stop_id,
            "lat": lat,
            "lon": lon,
        }
    patterns = {
        key: pattern
        for key, pattern in patterns.items()
        if all(stop_id in stop_records for stop_id in pattern["stopIds"])
    }

    route_records = []
    for route_id, row in routes.items():
        route_records.append(
            {
                "id": route_id,
                "name": row.get("route_short_name") or route_id,
                "longName": row.get("route_long_name") or row.get("route_desc") or "",
                "agencyId": row.get("agency_id") or "",
                "agency": agencies.get(row.get("agency_id"), "Bus"),
                "color": row.get("route_color") or "4b6b88",
            }
        )

    feed_info = tables["feed_info.txt"][0]
    return {
        "feedStartDate": feed_info.get("feed_start_date", ""),
        "feedEndDate": feed_info.get("feed_end_date", ""),
        "source": (
            "Transport for Cairo [Cairo] GTFS for Public Road-Transport; "
            "fieldwork from 2019 to 2023"
        ),
        "sourceUrl": BUS_SOURCE_URL,
        "downloadUrl": BUS_DOWNLOAD_URL,
        "publishedAt": BUS_DATASET_PUBLISHED_DATE,
        "license": "Creative Commons Attribution 4.0 International (CC BY 4.0)",
        "licenseUrl": "https://creativecommons.org/licenses/by/4.0/",
        "attribution": "Transport for Cairo (TfC)",
        "feedVersion": feed_info.get("feed_version", ""),
        "routeCount": len(route_records),
        "stops": list(stop_records.values()),
        "routes": route_records,
        "patterns": list(patterns.values()),
    }


def write_js(path, variable_name, data):
    path.write_text(
        f"const {variable_name} = "
        + json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        + ";\n",
        encoding="utf-8",
    )


def main():
    metro_source = json.loads(fetch_text(METRO_SOURCE_URL))
    metro = build_metro(metro_source, read_previous_stations())
    buses = build_bus_data()
    write_js(JS_DIR / "cairo-metro-data.js", "CAIRO_METRO_DATA", metro)
    write_js(JS_DIR / "cairo-bus-data.js", "CAIRO_BUS_DATA", buses)
    print(
        f"Built {len(metro['stations'])} Metro stations across "
        f"{len(metro['lines'])} lines, {len(buses['stops'])} bus/BRT stops, "
        f"{len(buses['routes'])} bus routes, and {len(buses['patterns'])} patterns."
    )


if __name__ == "__main__":
    main()
