<?php
require_once 'db.php';

if (!isset($_SESSION['user_id'])) {
    http_response_code(401);
    echo json_encode(['error' => 'Please log in to manage saved trips.']);
    exit;
}

$userId = (int)$_SESSION['user_id'];
$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $hasLabelColumn = $pdo->query("SHOW COLUMNS FROM saved_trips LIKE 'label'")->fetch() !== false;
    $labelColumn = $hasLabelColumn ? 'label' : 'NULL AS label';
    $stmt = $pdo->prepare("SELECT id, origin, destination, $labelColumn, route_data FROM saved_trips WHERE user_id = ? ORDER BY created_at DESC");
    $stmt->execute([$userId]);
    echo json_encode(['trips' => $stmt->fetchAll()]);
    exit;
}

$data = getJsonInput();
if ($method === 'PUT') {
    $hasLabelColumn = $pdo->query("SHOW COLUMNS FROM saved_trips LIKE 'label'")->fetch() !== false;
    if (!$hasLabelColumn) {
        http_response_code(409);
        echo json_encode(['error' => 'Trip names require the latest database migration.']);
        exit;
    }

    $tripId = filter_var($data['id'] ?? null, FILTER_VALIDATE_INT);
    $label = isset($data['label']) && is_string($data['label']) ? trim($data['label']) : '';
    if (!$tripId || strlen($label) > 100) {
        http_response_code(400);
        echo json_encode(['error' => 'A saved trip and a label of at most 100 characters are required.']);
        exit;
    }

    $update = $pdo->prepare('UPDATE saved_trips SET label = ? WHERE id = ? AND user_id = ?');
    $update->execute([$label !== '' ? $label : null, $tripId, $userId]);
    if ($update->rowCount() === 0) {
        $check = $pdo->prepare('SELECT id FROM saved_trips WHERE id = ? AND user_id = ?');
        $check->execute([$tripId, $userId]);
        if (!$check->fetch()) {
            http_response_code(404);
            echo json_encode(['error' => 'Saved trip not found.']);
            exit;
        }
    }
    echo json_encode(['updated' => true]);
    exit;
}

if ($method !== 'POST') {
    http_response_code(405);
    header('Allow: GET, POST, PUT');
    echo json_encode(['error' => 'Method not allowed.']);
    exit;
}

$origin = isset($data['origin']) && is_string($data['origin']) ? trim($data['origin']) : '';
$destination = isset($data['destination']) && is_string($data['destination']) ? trim($data['destination']) : '';
$routeData = isset($data['route_data']) && is_string($data['route_data']) ? trim($data['route_data']) : '';

if (!$origin || !$destination || strlen($origin) > 255 || strlen($destination) > 255 || strlen($routeData) > 4000) {
    http_response_code(400);
    echo json_encode(['error' => 'Origin and destination are required and must be within the supported length.']);
    exit;
}
$routeKey = hash('sha256', $routeData);

// Toggle save/unsave for this user
$check = $pdo->prepare('SELECT id FROM saved_trips WHERE user_id = ? AND origin = ? AND destination = ? AND route_key = ?');
$check->execute([$userId, $origin, $destination, $routeKey]);
$existing = $check->fetch();

if ($existing) {
    $del = $pdo->prepare('DELETE FROM saved_trips WHERE id = ?');
    $del->execute([$existing['id']]);
    echo json_encode(['saved' => false]);
} else {
    $ins = $pdo->prepare('INSERT INTO saved_trips (user_id, origin, destination, route_data, route_key) VALUES (?, ?, ?, ?, ?)');
    $ins->execute([$userId, $origin, $destination, $routeData ?: null, $routeKey]);
    echo json_encode(['saved' => true]);
}