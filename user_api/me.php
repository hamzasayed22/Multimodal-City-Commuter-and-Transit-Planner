<?php
require_once 'db.php';

if (!isset($_SESSION['user_id'])) {
    echo json_encode(['user' => null]);
    exit;
}

echo json_encode([
    'user' => [
        'id' => $_SESSION['user_id'],
        'name' => $_SESSION['user_name']
    ]
]);