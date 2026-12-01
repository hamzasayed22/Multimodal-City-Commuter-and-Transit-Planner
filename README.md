# Multimodal City Commuter and Transit Planner

## Run locally with XAMPP

1. Keep this folder in `C:\xampp\htdocs\masar-transit-planner`.
2. Start Apache and MySQL from the XAMPP Control Panel.
3. Import `database.sql` in phpMyAdmin to create the account and saved-trip tables.
4. Open `http://localhost/masar-transit-planner/` in your browser. Do not open the HTML files directly with `file://`; the login API requires PHP and a MySQL connection.

The Routes page is `routes.html`; calculated journey options open in `journey.html`. The root `index.html` redirects to Routes. Login and registration pages are at the project root. Their PHP endpoints are in `user_api/`, and the frontend uses that folder for account and saved-trip requests.

## Cairo transit planner data

The planner bundles Metro station coordinates and schematic line sequences from an [OpenStreetMap/Wikidata-derived snapshot](https://github.com/Ibrahim-elrashidy/tareek/tree/d84b7c226d583e0fbc9ea4fa06b364d9339656b1/data/metro.json), updated 2026-11-27. OSM-derived data is subject to the [ODbL](https://www.openstreetmap.org/copyright); Wikidata coordinates are CC0. The sequence and geometry are approximate and are not a detailed track or street map.

Bus routes and stops come from Transport for Cairo's [Digital Cairo GTFS](https://github.com/transportforcairo/Transit---GCR-Digital-Cairo-2017-/tree/bbb9ef5f5c3aa7fefeaaf40b08668bbb3bfd6903/GTFS/20180906_GTFSfullworking_Bus_Metro), with service dates 2018-08-01 through 2018-09-15. It is licensed [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). The feed includes formal buses, minibuses, and paratransit; its routes and schedules may no longer operate and must not be treated as current. It does not provide current fares or live arrivals. The uncertain BRT corridor is excluded from route calculations.

Required data attribution: “This data was created by Transport for Cairo (TfC) with DigitalMatatus and Takween for Integrated Community Development, under the Digital Cairo Project supported by ExpoLive 2020.” The bundled bus feed has been filtered and transformed for the planner. This project is non-commercial.

Device location is requested only after the user selects **Use my location**. The precise GPS coordinates are used in-browser to place a current-location marker and find nearby transit stops; the coordinates themselves are not sent in a geocoder request, transit API request, or route link. Because the user has chosen to show their location on the OpenStreetMap, loading tiles around the pin reveals an approximate map area to OpenStreetMap's tile server. If a user searches for a destination by name, that destination text is sent to the public Nominatim geocoder. Route links contain stop IDs and approximate access/egress walking distances, not GPS coordinates.

The destination map uses Leaflet 1.9.4 and OpenStreetMap tiles with a CSS dark-map filter. Destination pins can be placed by clicking the map or searching a place; current-location pins use device coordinates directly and show the reported accuracy radius. The map waits up to 20 seconds for a fix within 1 km and warns if the browser can only provide a rough estimate. Place lookups are user-triggered (not autocomplete) to respect the public geocoder's usage policy. Displaying the current pin loads map tiles around that area, revealing an approximate location to OpenStreetMap. Walking links between stops are based on straight-line distance, not verified pedestrian paths. Browser geolocation requires permission and a secure context such as `http://localhost` or HTTPS, and depends on the device's location services.

The schematic Cairo Metro map has its own page at `metro-map.html`, linked from the primary navigation.

Route recommendations compare all three network choices (Metro, buses, and combined) and display the estimated-fastest and fewest-transfer options. Travel-time estimates use approximate average speeds and transfer penalties; the bus feed is historical and does not provide verified current schedules, traffic, fares, or arrivals.

To refresh the bundled datasets, run `python tools\update_cairo_transit_data.py`. The script downloads the pinned public snapshots above and regenerates `js/cairo-metro-data.js` and `js/cairo-bus-data.js`.
