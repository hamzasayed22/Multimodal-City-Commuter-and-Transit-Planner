<?php
require_once 'db.php';

if (!isset($_SESSION['user_id'])) {
    http_response_code(401);
    echo json_encode(['error' => 'Please log in to manage your quick places.']);
    exit;
}

$userId = (int)$_SESSION['user_id'];
$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $stmt = $pdo->prepare(
        'SELECT slot, name, lat, lon FROM quick_places
         WHERE user_id = ? ORDER BY FIELD(slot, \'home\', \'campus\')'
    );
    $stmt->execute([$userId]);
    $custom = $pdo->prepare(
        'SELECT id, label, name, lat, lon FROM custom_quick_places
         WHERE user_id = ? ORDER BY updated_at DESC, id DESC'
    );
    $custom->execute([$userId]);
    echo json_encode([
        'places' => $stmt->fetchAll(),
        'customPlaces' => $custom->fetchAll()
    ]);
    exit;
}

$data = getJsonInput();
if ($method === 'DELETE') {
    if (($data['kind'] ?? '') === 'custom') {
        $customId = filter_var($data['id'] ?? null, FILTER_VALIDATE_INT);
        if (!$customId || $customId < 1) {
            http_response_code(400);
            echo json_encode(['error' => 'A valid custom quick place is required.']);
            exit;
        }
        $delete = $pdo->prepare('DELETE FROM custom_quick_places WHERE user_id = ? AND id = ?');
        $delete->execute([$userId, $customId]);
        if ($delete->rowCount() === 0) {
            http_response_code(404);
            echo json_encode(['error' => 'Custom quick place not found.']);
            exit;
        }
        echo json_encode(['deleted' => true]);
        exit;
    }

    $slot = isset($data['slot']) && is_string($data['slot']) ? $data['slot'] : '';
    if (!in_array($slot, ['home', 'campus'], true)) {
        http_response_code(400);
        echo json_encode(['error' => 'Choose either the home or campus quick place.']);
        exit;
    }
    $delete = $pdo->prepare('DELETE FROM quick_places WHERE user_id = ? AND slot = ?');
    $delete->execute([$userId, $slot]);
    echo json_encode(['deleted' => true]);
    exit;
}

if ($method !== 'POST') {
    http_response_code(405);
    header('Allow: GET, POST, DELETE');
    echo json_encode(['error' => 'Method not allowed.']);
    exit;
}

if (($data['kind'] ?? '') === 'custom') {
    $label = isset($data['label']) && is_string($data['label']) ? trim($data['label']) : '';
    $name = isset($data['name']) && is_string($data['name']) ? trim($data['name']) : '';
    $lat = $data['lat'] ?? null;
    $lon = $data['lon'] ?? null;
    if ($label === '' || strlen($label) > 100 || $name === '' || strlen($name) > 255 ||
        !is_numeric($lat) || (float)$lat < -90 || (float)$lat > 90 ||
        !is_numeric($lon) || (float)$lon < -180 || (float)$lon > 180) {
        http_response_code(400);
        echo json_encode(['error' => 'A custom label, place name, and valid coordinates are required.']);
        exit;
    }

    $save = $pdo->prepare(
        'INSERT INTO custom_quick_places (user_id, label, name, lat, lon)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE name = VALUES(name), lat = VALUES(lat), lon = VALUES(lon)'
    );
    $save->execute([$userId, $label, $name, (float)$lat, (float)$lon]);
    $find = $pdo->prepare(
        'SELECT id, label, name, lat, lon FROM custom_quick_places
         WHERE user_id = ? AND label = ?'
    );
    $find->execute([$userId, $label]);
    $place = $find->fetch();
    $place['kind'] = 'custom';
    echo json_encode(['saved' => true, 'place' => $place]);
    exit;
}

$slot = isset($data['slot']) && is_string($data['slot']) ? $data['slot'] : '';
if (!in_array($slot, ['home', 'campus'], true)) {
    http_response_code(400);
    echo json_encode(['error' => 'Choose either the home or campus quick place.']);
    exit;
}

$name = isset($data['name']) && is_string($data['name']) ? trim($data['name']) : '';
$lat = $data['lat'] ?? null;
$lon = $data['lon'] ?? null;
if ($name === '' || strlen($name) > 255 ||
    !is_numeric($lat) || (float)$lat < -90 || (float)$lat > 90 ||
    !is_numeric($lon) || (float)$lon < -180 || (float)$lon > 180) {
    http_response_code(400);
    echo json_encode(['error' => 'A place name and valid coordinates are required.']);
    exit;
}

$save = $pdo->prepare(
    'INSERT INTO quick_places (user_id, slot, name, lat, lon)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE name = VALUES(name), lat = VALUES(lat), lon = VALUES(lon)'
);
$save->execute([$userId, $slot, $name, (float)$lat, (float)$lon]);

echo json_encode([
    'saved' => true,
    'place' => ['slot' => $slot, 'name' => $name, 'lat' => (float)$lat, 'lon' => (float)$lon]
]);
