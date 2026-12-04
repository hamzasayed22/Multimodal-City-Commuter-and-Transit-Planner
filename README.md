# Multimodal City Commuter and Transit Planner

## Run locally with XAMPP

1. Keep this folder in `C:\xampp\htdocs\masar-transit-planner`.
2. Start Apache and MySQL from the XAMPP Control Panel.
3. Import `database.sql` in phpMyAdmin to create the account and saved-trip schema.
4. Open `http://localhost/masar-transit-planner/` in your browser. Do not open the HTML files directly with `file://`; the login API requires PHP and a MySQL connection.

If upgrading an existing database, run `database_migrations/001_saved_trip_routes.sql` and `database_migrations/002_personal_recent_searches_and_trip_labels.sql` once each in phpMyAdmin. Migrations `003` and `004` are retained for installations that already have the legacy personal quick-place tables; the current planner no longer uses them.

The Routes page is `routes.html`; calculated journey options open in `journey.html`. The root `index.html` redirects to Routes. Login and registration pages are at the project root. Their PHP endpoints are in `user_api/`, and the frontend uses that folder for account and saved-trip requests.

## Cairo transit planner data

The planner bundles Metro station coordinates and schematic line sequences from an [OpenStreetMap/Wikidata-derived snapshot](https://github.com/Ibrahim-elrashidy/tareek/tree/d84b7c226d583e0fbc9ea4fa06b364d9339656b1/data/metro.json), updated 2026-11-27. OSM-derived data is subject to the [ODbL](https://www.openstreetmap.org/copyright); Wikidata coordinates are CC0. The sequence and geometry are approximate and are not a detailed track or street map.
The bundled bus and popular-transport routes now use Transport for Cairo's [Cairo public road-transport GTFS dataset](https://data.transportforcairo.com/catalogue/#/document/88). Its archive was published on 2025-09-09 and contains service dates from 2025-01-01 through 2025-12-31, with formal buses, minibuses, and paratransit. It is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and requires attribution to Transport for Cairo (TfC). This is scheduled feed data, not live operations or vehicle positions, and does not guarantee today's service.

TfC's GTFS feed has been filtered and transformed for the planner. Live arrivals and a continuously updated route API are not included.

On the journey map, bus segments are routed along streets with the hosted OSRM service using the bus stops along the selected transit segment as waypoints. Those public transit-stop coordinates are sent to OSRM; searched addresses and precise device coordinates are not sent to the routing service. If routing is unavailable, the bus segment remains a dashed approximation. Metro paths and walking distances remain estimates; the planner does not use live traffic.

Device location is requested only after the user selects **Use my location** or a nearby-place category. Precise GPS coordinates are used in-browser to place the current-location marker and find nearby transit stops. Nearby searches round the coordinates to three decimal places and send that approximate location through the app's PHP nearby-search endpoint to the VK Maps Overpass service, with a Private.coffee Overpass fallback, to find places within 50 km; coordinates are not sent to Nominatim, the transit API, OSRM, or route links. Loading map tiles around a pin reveals an approximate map area to OpenStreetMap's tile server. If a user searches for a destination by name, that destination text is sent to the public Nominatim geocoder. Route links contain stop IDs and approximate access/egress walking distances, not GPS coordinates.

The destination map uses Leaflet 1.9.4 and OpenStreetMap tiles with a CSS dark-map filter. Destination pins can be placed by clicking the map or searching a place; current-location pins use device coordinates directly and show the reported accuracy radius. The map waits up to 20 seconds for a fix within 1 km and warns if the browser can only provide a rough estimate. Place lookups are user-triggered (not autocomplete) to respect the public geocoder's usage policy. Displaying the current pin loads map tiles around that area, revealing an approximate location to OpenStreetMap. Walking links between stops are based on straight-line distance, not verified pedestrian paths. Browser geolocation requires permission and a secure context such as `http://localhost` or HTTPS, and depends on the device's location services.

The Routes page provides a location planner, swap control, and an interactive destination map. Nearby-place categories progressively search within 5 km, 15 km, and 50 km until they find 12 results; selecting a result sets it as the destination. If a wider Overpass query fails, any results from the last successful radius are still shown alongside an error message. Calculated routes are shown on the separate `journey.html` screen. Saved trips can be renamed from the Saved page.

The Cairo Metro map has its own page at `metro-map.html`, linked from the primary navigation. It supports station selection from either dropdowns or map markers, route highlighting, highlighted interchange stations, and a rough journey-time estimate of 1.5 minutes per stop. Station labels appear when zoomed in. The map remains schematic rather than street-accurate.

Journey options compare Metro, buses, and combined travel while testing up to 12 nearby stops from each network within 2.5 km of each endpoint. The fastest option includes estimated access and egress walking time; the fewest-transfer option is labeled with its time difference when it is slower. These are estimates based on straight-line distances, average speeds, and transfer penalties; the 2025 feed does not provide live traffic, fares, or arrivals.

Run the focused route-planner checks with `node --test tests\cairo-routing.test.js`.

To refresh the bundled datasets, run `python tools\update_cairo_transit_data.py`. The script downloads the pinned Metro snapshot and the TfC GTFS archive, then regenerates `js/cairo-metro-data.js` and `js/cairo-bus-data.js`.
