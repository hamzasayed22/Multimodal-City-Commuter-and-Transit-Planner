<?php
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function masarNearbyRespond($status, $payload) {
    http_response_code($status);
    echo json_encode($payload);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');
    masarNearbyRespond(405, ['error' => 'Method not allowed.']);
}

$input = json_decode(file_get_contents('php://input'), true);
if (!is_array($input)) {
    masarNearbyRespond(400, ['error' => 'A valid nearby-place search request is required.']);
}

$categories = [
    'restaurant' => '["amenity"~"^(restaurant|fast_food|food_court)$"]',
    'hotel' => '["tourism"~"^(hotel|motel|hostel|guest_house)$"]',
    'fuel' => '["amenity"="fuel"]',
    'hospital' => '["amenity"="hospital"]',
    'atm' => '["amenity"="atm"]'
];
$categoryId = isset($input['categoryId']) && is_string($input['categoryId'])
    ? $input['categoryId']
    : '';
$latitude = $input['lat'] ?? null;
$longitude = $input['lon'] ?? null;
$radiusMeters = filter_var($input['radiusMeters'] ?? null, FILTER_VALIDATE_INT);

if (!isset($categories[$categoryId]) ||
    !is_numeric($latitude) || !is_finite((float)$latitude) ||
    (float)$latitude < -90 || (float)$latitude > 90 ||
    !is_numeric($longitude) || !is_finite((float)$longitude) ||
    (float)$longitude < -180 || (float)$longitude > 180 ||
    !in_array($radiusMeters, [5000, 15000, 50000], true)) {
    masarNearbyRespond(400, ['error' => 'Choose a supported category, valid location, and search radius.']);
}

$query = sprintf(
    '[out:json][timeout:20];(nwr(around:%d,%.3f,%.3f)%s;);out center tags;',
    $radiusMeters,
    round((float)$latitude, 3),
    round((float)$longitude, 3),
    $categories[$categoryId]
);
if (!function_exists('curl_init')) {
    error_log('Masar nearby-place search requires the PHP cURL extension.');
    masarNearbyRespond(500, ['error' => 'The nearby places server is not configured correctly.']);
}

$payload = null;
foreach ([
    'https://maps.vk.com/osm/tools/overpass/api/interpreter',
    'https://overpass.private.coffee/api/interpreter'
] as $endpoint) {
    $handle = curl_init($endpoint);
    curl_setopt_array($handle, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => http_build_query(['data' => $query], '', '&', PHP_QUERY_RFC3986),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/x-www-form-urlencoded; charset=UTF-8',
            'Accept: application/json'
        ],
        CURLOPT_USERAGENT => 'MasarTransitPlanner/1.0',
        CURLOPT_CONNECTTIMEOUT => 8,
        CURLOPT_TIMEOUT => 25,
        CURLOPT_IPRESOLVE => CURL_IPRESOLVE_V4
    ]);
    $upstreamBody = curl_exec($handle);
    $upstreamStatus = (int)curl_getinfo($handle, CURLINFO_RESPONSE_CODE);
    $curlError = curl_error($handle);
    curl_close($handle);

    if ($upstreamBody === false) {
        error_log('Masar nearby-place upstream request failed: ' . $curlError);
        continue;
    }
    if ($upstreamStatus < 200 || $upstreamStatus >= 300) {
        error_log('Masar nearby-place upstream returned HTTP ' . $upstreamStatus . '.');
        continue;
    }

    $candidate = json_decode($upstreamBody, true);
    if (is_array($candidate) && isset($candidate['elements']) && is_array($candidate['elements'])) {
        $payload = $candidate;
        break;
    }
    error_log('Masar nearby-place upstream returned an invalid response.');
}

if ($payload === null) {
    masarNearbyRespond(502, ['error' => 'Nearby places services are temporarily unavailable.']);
}

echo json_encode($payload);
