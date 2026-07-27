<?php

header('Content-Type: application/json; charset=utf-8');

register_shutdown_function(function () {
    $error = error_get_last();
    if (!$error) {
        return;
    }

    $fatalTypes = array(E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR, E_USER_ERROR);
    if (!in_array($error['type'], $fatalTypes, true)) {
        return;
    }

    if (!headers_sent()) {
        http_response_code(500);
        header('Content-Type: application/json; charset=utf-8');
    }

    echo json_encode(array(
        'message' => 'Erro fatal no diagnostico.',
        'detail' => $error['message'],
        'file' => basename((string) $error['file']),
        'line' => (int) $error['line'],
    ), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
});

$token = isset($_GET['token']) ? $_GET['token'] : '';
if ($token !== 'canhotos-check') {
    http_response_code(404);
    echo json_encode(array('message' => 'Nao encontrado.'));
    exit;
}

$result = array(
    'php_version' => PHP_VERSION,
    'pdo_mysql' => extension_loaded('pdo_mysql'),
    'curl' => extension_loaded('curl'),
    'config_exists' => file_exists(__DIR__ . '/config.php'),
    'config_loaded' => false,
    'db_connected' => false,
    'users_table' => false,
    'canhotos_table' => false,
);

try {
    $config = require __DIR__ . '/config.php';
    $result['config_loaded'] = is_array($config);

    if (!$result['pdo_mysql']) {
        throw new Exception('Extensao pdo_mysql nao esta habilitada.');
    }

    $db = isset($config['db']) ? $config['db'] : array();
    $database = isset($db['database']) ? $db['database'] : (isset($db['dbname']) ? $db['dbname'] : '');
    $password = isset($db['password']) ? $db['password'] : (isset($db['pass']) ? $db['pass'] : '');
    $charset = isset($db['charset']) ? $db['charset'] : 'utf8mb4';
    $collation = isset($db['collation']) ? $db['collation'] : 'utf8mb4_unicode_ci';

    $pdo = new PDO(
        'mysql:host=' . $db['host'] . ';dbname=' . $database . ';charset=' . $charset,
        $db['user'],
        $password,
        array(PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION)
    );
    $pdo->exec('SET NAMES ' . $charset . ' COLLATE ' . $collation);

    $result['db_connected'] = true;
    $result['users_table'] = (bool) $pdo->query("SHOW TABLES LIKE 'users'")->fetchColumn();
    $result['canhotos_table'] = (bool) $pdo->query("SHOW TABLES LIKE 'canhotos'")->fetchColumn();
} catch (Exception $exception) {
    $result['error'] = $exception->getMessage();
}

echo json_encode($result, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
