<?php
require_once 'db.php';

if (!isset($_SESSION['user_id'])) {
    http_response_code(401);
    echo json_encode(['error' => 'Please log in to view recent searches.']);
    exit;
}

$userId = (int)$_SESSION['user_id'];
$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $stmt = $pdo->prepare(
        'SELECT id, origin_name, destination_name, origin_lat, origin_lon, destination_lat, destination_lon
         FROM recent_searches WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 5'
    );
    $stmt->execute([$userId]);
    echo json_encode(['searches' => $stmt->fetchAll()]);
    exit;
}

if ($method !== 'POST') {
    http_response_code(405);
    header('Allow: GET, POST');
    echo json_encode(['error' => 'Method not allowed.']);
    exit;
}

$data = getJsonInput();
$origin = isset($data['origin_name']) && is_string($data['origin_name']) ? trim($data['origin_name']) : '';
$destination = isset($data['destination_name']) && is_string($data['destination_name']) ? trim($data['destination_name']) : '';
if ($origin === '' || $destination === '' || strlen($origin) > 255 || strlen($destination) > 255) {
    http_response_code(400);
    echo json_encode(['error' => 'Starting point and destination are required and must be within 255 characters.']);
    exit;
}

function validCoordinate($value, $minimum, $maximum) {
    return is_numeric($value) && (float)$value >= $minimum && (float)$value <= $maximum;
}

$originLat = null;
$originLon = null;
if (($data['origin_source'] ?? '') === 'manual' &&
    validCoordinate($data['origin_lat'] ?? null, -90, 90) &&
    validCoordinate($data['origin_lon'] ?? null, -180, 180)) {
    $originLat = (float)$data['origin_lat'];
    $originLon = (float)$data['origin_lon'];
}

$destinationLat = ($data['destination_source'] ?? '') === 'manual' &&
    validCoordinate($data['destination_lat'] ?? null, -90, 90)
    ? (float)$data['destination_lat'] : null;
$destinationLon = ($data['destination_source'] ?? '') === 'manual' &&
    validCoordinate($data['destination_lon'] ?? null, -180, 180)
    ? (float)$data['destination_lon'] : null;

$delete = $pdo->prepare(
    'DELETE FROM recent_searches WHERE user_id = ? AND origin_name = ? AND destination_name = ?'
);
$delete->execute([$userId, $origin, $destination]);

$insert = $pdo->prepare(
    'INSERT INTO recent_searches
     (user_id, origin_name, destination_name, origin_lat, origin_lon, destination_lat, destination_lon)
     VALUES (?, ?, ?, ?, ?, ?, ?)'
);
$insert->execute([$userId, $origin, $destination, $originLat, $originLon, $destinationLat, $destinationLon]);

$trim = $pdo->prepare(
    'DELETE FROM recent_searches
     WHERE user_id = ? AND id NOT IN (
       SELECT id FROM (
         SELECT id FROM recent_searches WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 5
       ) AS latest_searches
     )'
);
$trim->execute([$userId, $userId]);

echo json_encode(['saved' => true]);
