<?php

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type, Authorization');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Expose-Headers: Content-Disposition');

ini_set('display_errors', '0');
ini_set('log_errors', '1');
ini_set('error_log', __DIR__ . '/api-error.log');

register_shutdown_function(function () {
    $error = error_get_last();
    if (!$error) {
        return;
    }

    $fatalTypes = [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR, E_USER_ERROR];
    if (!in_array($error['type'], $fatalTypes, true)) {
        return;
    }

    if (!headers_sent()) {
        http_response_code(500);
        header('Content-Type: application/json; charset=utf-8');
    }

    echo json_encode([
        'message' => 'Erro fatal no backend.',
        'detail' => $error['message'],
        'file' => basename((string) $error['file']),
        'line' => (int) $error['line'],
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
});

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

$configPath = __DIR__ . '/config.php';
$config = require (file_exists($configPath) ? $configPath : __DIR__ . '/config.example.php');
date_default_timezone_set((string) ($config['timezone'] ?? 'America/Bahia'));

const UNITS = ['FSA', 'LFR'];
const STATUSES = ['pendente', 'conferido', 'reprovado'];
const ROLES = ['master', 'admin', 'driver'];

try {
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    $path = request_path();
    $pdo = db($config);

    if ($method === 'POST' && $path === '/auth/login') {
        login($pdo, $config);
    }

    $user = authenticated_user($pdo, $config);

    if ($method === 'GET' && $path === '/me') {
        respond(['user' => public_user($pdo, $user)]);
    }

    if ($method === 'GET' && $path === '/canhotos') {
        ensure_runtime_schema($pdo);
        list_canhotos($pdo, $config, $user);
    }

    if ($method === 'POST' && $path === '/canhotos') {
        ensure_runtime_schema($pdo);
        create_canhoto($pdo, $config, $user);
    }

    if ($method === 'GET' && preg_match('#^/canhotos/(\d+)$#', $path, $match)) {
        ensure_runtime_schema($pdo);
        show_canhoto($pdo, $config, $user, (int) $match[1]);
    }

    if ($method === 'PUT' && preg_match('#^/canhotos/(\d+)/nf$#', $path, $match)) {
        ensure_runtime_schema($pdo);
        update_canhoto_nf($pdo, $user, (int) $match[1]);
    }

    if ($method === 'PUT' && preg_match('#^/canhotos/(\d+)/review$#', $path, $match)) {
        ensure_runtime_schema($pdo);
        review_canhoto($pdo, $user, (int) $match[1]);
    }

    if ($method === 'DELETE' && preg_match('#^/canhotos/(\d+)$#', $path, $match)) {
        ensure_runtime_schema($pdo);
        delete_canhoto($pdo, $config, $user, (int) $match[1]);
    }

    if ($method === 'GET' && $path === '/dashboard/master') {
        ensure_runtime_schema($pdo);
        dashboard_master($pdo, $user);
    }

    if ($method === 'GET' && $path === '/backup/images') {
        ensure_runtime_schema($pdo);
        backup_images($pdo, $config, $user);
    }

    if ($method === 'GET' && $path === '/users') {
        list_users($pdo, $user);
    }

    if ($method === 'POST' && $path === '/users') {
        create_user($pdo, $user);
    }

    if ($method === 'PUT' && preg_match('#^/users/(\d+)$#', $path, $match)) {
        update_user($pdo, $user, (int) $match[1]);
    }

    if ($method === 'POST' && preg_match('#^/users/(\d+)/access$#', $path, $match)) {
        grant_unit_access($pdo, $user, (int) $match[1]);
    }

    respond(['message' => 'Rota nao encontrada'], 404);
} catch (Throwable $exception) {
    $status = (int) ($exception->getCode() ?: 500);
    if ($status < 400 || $status > 599) {
        $status = 500;
    }

    respond(['message' => $exception->getMessage()], $status);
}

function db(array $config): PDO
{
    static $pdo = null;

    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $db = $config['db'];
    $database = $db['database'] ?? $db['dbname'] ?? '';
    $password = $db['password'] ?? $db['pass'] ?? '';
    $dsn = sprintf(
        'mysql:host=%s;dbname=%s;charset=%s',
        $db['host'],
        $database,
        $db['charset'] ?? 'utf8mb4'
    );

    $pdo = new PDO($dsn, $db['user'], $password, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    $pdo->exec(sprintf(
        'SET NAMES %s COLLATE %s',
        $db['charset'] ?? 'utf8mb4',
        $db['collation'] ?? 'utf8mb4_unicode_ci'
    ));
    $dbTimeZone = (string) ($db['time_zone'] ?? '-03:00');
    if (preg_match('/^[+-]\d{2}:\d{2}$/', $dbTimeZone)) {
        $pdo->exec("SET time_zone = '{$dbTimeZone}'");
    }

    return $pdo;
}

function request_path(): string
{
    $uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
    $path = trim(str_replace('\\', '/', $uriPath), '/');
    $scriptDir = trim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '')), '/');

    if ($scriptDir !== '' && ($path === $scriptDir || starts_with($path, $scriptDir . '/'))) {
        $path = trim(substr($path, strlen($scriptDir)), '/');
    }

    foreach (['api.php/', 'api/'] as $prefix) {
        if (starts_with($path, $prefix)) {
            $path = substr($path, strlen($prefix));
        }
    }

    if ($path === 'api.php') {
        $path = '';
    }

    return '/' . trim($path, '/');
}

function ensure_runtime_schema(PDO $pdo)
{
    static $ready = false;

    if ($ready) {
        return;
    }

    if (!table_exists($pdo, 'canhotos')) {
        $ready = true;
        return;
    }

    try {
        $pdo->exec('ALTER TABLE canhotos MODIFY driver_id INT UNSIGNED NULL');
    } catch (Throwable $ignored) {
        // Installs with older constraints can still be repaired by the column checks below.
    }

    $columns = table_columns($pdo, 'canhotos');
    $definitions = [
        'uploaded_by' => 'ALTER TABLE canhotos ADD COLUMN uploaded_by INT UNSIGNED NULL AFTER driver_id',
        'uploaded_by_role' => "ALTER TABLE canhotos ADD COLUMN uploaded_by_role ENUM('master', 'admin', 'driver') NULL AFTER uploaded_by",
        'n_ctrl' => 'ALTER TABLE canhotos ADD COLUMN n_ctrl VARCHAR(80) NULL AFTER order_number',
        'nf_number' => 'ALTER TABLE canhotos ADD COLUMN nf_number VARCHAR(80) NULL AFTER n_ctrl',
        'ocr_text' => 'ALTER TABLE canhotos ADD COLUMN ocr_text TEXT NULL AFTER observation',
        'ocr_confidence' => 'ALTER TABLE canhotos ADD COLUMN ocr_confidence TINYINT UNSIGNED NULL AFTER ocr_text',
    ];

    foreach ($definitions as $column => $sql) {
        if (!isset($columns[$column])) {
            try {
                $pdo->exec($sql);
            } catch (Throwable $ignored) {
                // If automatic repair is blocked, the route will still return the actual query error if the column is required.
            }
        }
    }

    $columns = table_columns($pdo, 'canhotos');
    if (isset($columns['uploaded_by'], $columns['uploaded_by_role'])) {
        $masterId = (int) ($pdo->query("SELECT id FROM users WHERE role = 'master' ORDER BY id LIMIT 1")->fetchColumn() ?: 0);
        $fallback = $masterId > 0 ? ', ' . $masterId : '';
        $pendingNulls = (int) $pdo->query('
            SELECT COUNT(*)
            FROM canhotos
            WHERE uploaded_by IS NULL
               OR uploaded_by_role IS NULL
        ')->fetchColumn();

        if ($pendingNulls > 0) {
            $pdo->exec("
                UPDATE canhotos c
                LEFT JOIN users driver ON driver.id = c.driver_id
                SET c.uploaded_by = COALESCE(c.uploaded_by, driver.id{$fallback})
                WHERE c.uploaded_by IS NULL
            ");

            $pdo->exec("
                UPDATE canhotos c
                LEFT JOIN users driver ON driver.id = c.driver_id
                SET c.uploaded_by_role = CASE
                    WHEN driver.id IS NOT NULL THEN 'driver'
                    ELSE 'master'
                END
                WHERE c.uploaded_by_role IS NULL
            ");
        }
    }

    $columns = table_columns($pdo, 'canhotos');
    $indexes = [
        'canhotos_uploaded_by_index' => ['uploaded_by', 'CREATE INDEX canhotos_uploaded_by_index ON canhotos (uploaded_by)'],
        'canhotos_n_ctrl_index' => ['n_ctrl', 'CREATE INDEX canhotos_n_ctrl_index ON canhotos (n_ctrl)'],
        'canhotos_nf_number_index' => ['nf_number', 'CREATE INDEX canhotos_nf_number_index ON canhotos (nf_number)'],
    ];

    foreach ($indexes as $index => $definition) {
        $column = $definition[0];
        $sql = $definition[1];
        if (isset($columns[$column]) && !index_exists($pdo, 'canhotos', $index)) {
            try {
                $pdo->exec($sql);
            } catch (Throwable $ignored) {
                // Index creation is an optimization; do not block the API if hosting permissions reject it.
            }
        }
    }

    if (
        isset($columns['unit'], $columns['nf_number'])
        && !index_exists($pdo, 'canhotos', 'canhotos_unit_nf_unique')
    ) {
        try {
            if (duplicate_nf_group_count($pdo) === 0) {
                $pdo->exec('CREATE UNIQUE INDEX canhotos_unit_nf_unique ON canhotos (unit, nf_number)');
            }
        } catch (Throwable $ignored) {
            // The API still blocks new duplicates even if legacy data prevents creating the unique index.
        }
    }

    $ready = true;
}

function table_exists(PDO $pdo, string $table): bool
{
    $statement = $pdo->prepare('
        SELECT COUNT(*)
        FROM information_schema.TABLES
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = ?
    ');
    $statement->execute([$table]);

    return (int) $statement->fetchColumn() > 0;
}

function table_columns(PDO $pdo, string $table): array
{
    $statement = $pdo->prepare('
        SELECT COLUMN_NAME
        FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = ?
    ');
    $statement->execute([$table]);

    $columns = [];
    foreach ($statement->fetchAll(PDO::FETCH_COLUMN) as $column) {
        $columns[(string) $column] = true;
    }

    return $columns;
}

function index_exists(PDO $pdo, string $table, string $index): bool
{
    $statement = $pdo->prepare('
        SELECT COUNT(*)
        FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = ?
          AND INDEX_NAME = ?
    ');
    $statement->execute([$table, $index]);

    return (int) $statement->fetchColumn() > 0;
}

function duplicate_nf_group_count(PDO $pdo): int
{
    $statement = $pdo->query("
        SELECT COUNT(*)
        FROM (
            SELECT unit, nf_number
            FROM canhotos
            WHERE nf_number IS NOT NULL
              AND nf_number <> ''
            GROUP BY unit, nf_number
            HAVING COUNT(*) > 1
        ) duplicates
    ");

    return (int) $statement->fetchColumn();
}

function starts_with(string $value, string $prefix): bool
{
    return substr($value, 0, strlen($prefix)) === $prefix;
}

function json_input(): array
{
    $raw = file_get_contents('php://input') ?: '';
    $data = json_decode($raw, true);

    return is_array($data) ? $data : [];
}

function current_datetime(): string
{
    return date('Y-m-d H:i:s');
}

function respond(array $payload, int $status = 200)
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function abort_request(string $message, int $status)
{
    throw new RuntimeException($message, $status);
}

function login(PDO $pdo, array $config)
{
    $input = json_input();
    $email = trim((string) ($input['email'] ?? ''));
    $password = (string) ($input['password'] ?? '');

    if ($email === '' || $password === '') {
        abort_request('Informe email e senha.', 422);
    }

    $statement = $pdo->prepare('SELECT * FROM users WHERE email = ? AND active = 1 LIMIT 1');
    $statement->execute([$email]);
    $user = $statement->fetch();

    if (!$user || !password_matches($password, $user['password'])) {
        abort_request('Credenciais invalidas.', 401);
    }

    if (starts_with($user['password'], 'plain:')) {
        $hash = password_hash($password, PASSWORD_DEFAULT);
        $update = $pdo->prepare('UPDATE users SET password = ? WHERE id = ?');
        $update->execute([$hash, $user['id']]);
        $user['password'] = $hash;
    }

    $token = jwt_encode([
        'sub' => (int) $user['id'],
        'role' => $user['role'],
    ], $config['jwt_secret'], (int) $config['jwt_ttl_seconds']);

    respond([
        'token' => $token,
        'user' => public_user($pdo, $user),
    ]);
}

function password_matches(string $password, string $stored): bool
{
    if (starts_with($stored, 'plain:')) {
        return hash_equals(substr($stored, 6), $password);
    }

    return password_verify($password, $stored);
}

function authenticated_user(PDO $pdo, array $config): array
{
    $token = bearer_token();
    if (!$token) {
        abort_request('Token ausente.', 401);
    }

    $payload = jwt_decode($token, $config['jwt_secret']);
    $id = (int) ($payload['sub'] ?? 0);

    $statement = $pdo->prepare('SELECT * FROM users WHERE id = ? AND active = 1 LIMIT 1');
    $statement->execute([$id]);
    $user = $statement->fetch();

    if (!$user) {
        abort_request('Usuario nao encontrado ou inativo.', 401);
    }

    return $user;
}

function bearer_token()
{
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';

    if ($header === '' && function_exists('apache_request_headers')) {
        $headers = apache_request_headers();
        $header = $headers['Authorization'] ?? $headers['authorization'] ?? '';
    }

    if (preg_match('/Bearer\s+(.+)/i', $header, $match)) {
        return trim($match[1]);
    }

    return null;
}

function jwt_encode(array $payload, string $secret, int $ttl): string
{
    $now = time();
    $payload['iat'] = $now;
    $payload['exp'] = $now + $ttl;

    $header = base64_url_encode(json_encode(['typ' => 'JWT', 'alg' => 'HS256']));
    $body = base64_url_encode(json_encode($payload));
    $signature = hash_hmac('sha256', "$header.$body", $secret, true);

    return "$header.$body." . base64_url_encode($signature);
}

function jwt_decode(string $token, string $secret): array
{
    $parts = explode('.', $token);
    if (count($parts) !== 3) {
        abort_request('Token invalido.', 401);
    }

    [$header, $body, $signature] = $parts;
    $expected = base64_url_encode(hash_hmac('sha256', "$header.$body", $secret, true));

    if (!hash_equals($expected, $signature)) {
        abort_request('Token invalido.', 401);
    }

    $payload = json_decode(base64_url_decode($body), true);
    if (!is_array($payload) || (int) ($payload['exp'] ?? 0) < time()) {
        abort_request('Token expirado.', 401);
    }

    return $payload;
}

function base64_url_encode(string $value): string
{
    return rtrim(strtr(base64_encode($value), '+/', '-_'), '=');
}

function base64_url_decode(string $value): string
{
    $padding = strlen($value) % 4;
    if ($padding) {
        $value .= str_repeat('=', 4 - $padding);
    }

    return base64_decode(strtr($value, '-_', '+/')) ?: '';
}

function public_user(PDO $pdo, array $user): array
{
    unset($user['password']);
    $user['id'] = (int) $user['id'];
    $user['active'] = (bool) $user['active'];
    $user['allowed_units'] = allowed_units($pdo, $user);

    return $user;
}

function allowed_units(PDO $pdo, array $user): array
{
    if (($user['role'] ?? '') === 'master') {
        return UNITS;
    }

    $units = [];
    if (!empty($user['unit'])) {
        $units[] = $user['unit'];
    }

    $statement = $pdo->prepare('SELECT unit FROM user_unit_access WHERE user_id = ? ORDER BY unit');
    $statement->execute([(int) $user['id']]);
    foreach ($statement->fetchAll() as $row) {
        $units[] = $row['unit'];
    }

    return array_values(array_unique(array_intersect($units, UNITS)));
}

function can_access_unit(PDO $pdo, array $user, string $unit): bool
{
    return in_array($unit, allowed_units($pdo, $user), true);
}

function list_canhotos(PDO $pdo, array $config, array $user)
{
    $params = [];
    $where = [];

    if ($user['role'] === 'driver') {
        $where[] = 'c.driver_id = ?';
        $params[] = (int) $user['id'];
    } else {
        $queryUnit = strtoupper(trim((string) ($_GET['unit'] ?? '')));
        if ($queryUnit !== '') {
            if (!in_array($queryUnit, UNITS, true) || !can_access_unit($pdo, $user, $queryUnit)) {
                abort_request('Acesso negado para a unidade informada.', 403);
            }
            $where[] = 'c.unit = ?';
            $params[] = $queryUnit;
        } else {
            $units = allowed_units($pdo, $user);
            if (!$units) {
                respond(['canhotos' => []]);
            }
            $where[] = 'c.unit IN (' . placeholders($units) . ')';
            array_push($params, ...$units);
        }
    }

    if (!empty($_GET['status'])) {
        $status = (string) $_GET['status'];
        if (!in_array($status, STATUSES, true)) {
            abort_request('Status invalido.', 422);
        }
        $where[] = 'c.status = ?';
        $params[] = $status;
    }

    if (!empty($_GET['driver_id']) && $user['role'] !== 'driver') {
        $where[] = 'c.driver_id = ?';
        $params[] = (int) $_GET['driver_id'];
    }

    if (!empty($_GET['order_number'])) {
        $where[] = '(c.order_number LIKE ? OR c.nf_number LIKE ? OR c.n_ctrl LIKE ?)';
        $search = '%' . trim((string) $_GET['order_number']) . '%';
        $params[] = $search;
        $params[] = $search;
        $params[] = $search;
    }

    if (!empty($_GET['date_from'])) {
        $where[] = 'DATE(c.created_at) >= ?';
        $params[] = (string) $_GET['date_from'];
    }

    if (!empty($_GET['date_to'])) {
        $where[] = 'DATE(c.created_at) <= ?';
        $params[] = (string) $_GET['date_to'];
    }

    $sql = '
        SELECT c.*, driver.name AS driver_name, uploader.name AS uploaded_by_name, reviewer.name AS reviewed_by_name
        FROM canhotos c
        LEFT JOIN users driver ON driver.id = c.driver_id
        LEFT JOIN users uploader ON uploader.id = c.uploaded_by
        LEFT JOIN users reviewer ON reviewer.id = c.reviewed_by
        WHERE ' . implode(' AND ', $where) . '
        ORDER BY c.created_at DESC
    ';

    $statement = $pdo->prepare($sql);
    $statement->execute($params);
    $items = array_map('format_canhoto', $statement->fetchAll());

    respond(['canhotos' => $items]);
}

function create_canhoto(PDO $pdo, array $config, array $user)
{
    $unit = resolve_upload_unit($pdo, $user, $_POST['unit'] ?? null);
    $driverId = resolve_upload_driver_id($pdo, $user, $unit, $_POST['driver_id'] ?? null);
    $approvedOnUpload = in_array($user['role'], ['master', 'admin'], true);
    $status = $approvedOnUpload ? 'conferido' : 'pendente';

    if (empty($_FILES['image'])) {
        abort_request('Arquivo obrigatorio.', 422);
    }

    $orderNumber = trim((string) ($_POST['order_number'] ?? ''));
    $nCtrl = trim((string) ($_POST['n_ctrl'] ?? ''));
    $observation = trim((string) ($_POST['observation'] ?? ''));
    $manualNfNumbers = parse_nf_numbers((string) ($_POST['nf_numbers'] ?? ''));
    $nfNumber = normalize_nf_number((string) ($_POST['nf_number'] ?? ''));

    if (!$manualNfNumbers && $nfNumber === '') {
        $observationNfNumbers = parse_nf_numbers_from_observation($observation);
        if ($observationNfNumbers) {
            $manualNfNumbers = $observationNfNumbers;
            $observation = '';
        }
    }

    foreach (($manualNfNumbers ?: ($nfNumber !== '' ? [$nfNumber] : [])) as $number) {
        ensure_unique_nf($pdo, $unit, $number);
    }

    $imagePath = save_upload($_FILES['image'], $config);
    $absoluteImagePath = absolute_upload_path($imagePath, $config);
    $ocrResult = read_nf_from_image($absoluteImagePath, $config);
    $ocrText = $ocrResult['text'];
    $ocrConfidence = $ocrResult['confidence'];

    if (!$manualNfNumbers && $nfNumber === '' && $ocrResult['nf_number'] !== '') {
        $nfNumber = normalize_nf_number($ocrResult['nf_number']);
    }

    $nfNumbers = $manualNfNumbers ?: [$nfNumber];
    try {
        foreach ($nfNumbers as $number) {
            ensure_unique_nf($pdo, $unit, $number);
        }
    } catch (Throwable $exception) {
        if (is_file($absoluteImagePath)) {
            @unlink($absoluteImagePath);
        }

        throw $exception;
    }

    $statement = $pdo->prepare('
        INSERT INTO canhotos
            (unit, driver_id, uploaded_by, uploaded_by_role, order_number, n_ctrl, nf_number, image_path, status, observation, ocr_text, ocr_confidence, reviewed_by, reviewed_at, created_at)
        VALUES
            (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ');

    $createdIds = [];
    $currentNumber = '';
    $createdAt = current_datetime();
    $reviewedAt = $approvedOnUpload ? $createdAt : null;
    try {
        $pdo->beginTransaction();
        foreach ($nfNumbers as $number) {
            $currentNumber = $number;
            $statement->execute([
                $unit,
                $driverId,
                (int) $user['id'],
                $user['role'],
                $orderNumber !== '' ? $orderNumber : null,
                $nCtrl !== '' ? $nCtrl : null,
                $number !== '' ? $number : null,
                $imagePath,
                $status,
                $observation !== '' ? $observation : null,
                $ocrText !== '' ? $ocrText : null,
                $ocrConfidence,
                $approvedOnUpload ? (int) $user['id'] : null,
                $reviewedAt,
                $createdAt,
            ]);
            $createdIds[] = (int) $pdo->lastInsertId();
        }
        $pdo->commit();
    } catch (PDOException $exception) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }

        if (is_file($absoluteImagePath)) {
            @unlink($absoluteImagePath);
        }

        if ((string) $exception->getCode() === '23000') {
            abort_request(duplicate_nf_message($pdo, $unit, $currentNumber), 409);
        }

        throw $exception;
    }

    $createdCanhotos = array_map(
        function (int $id) use ($pdo): array {
            return format_canhoto(find_canhoto($pdo, $id));
        },
        $createdIds
    );

    respond([
        'canhoto' => $createdCanhotos[0] ?? null,
        'canhotos' => $createdCanhotos,
    ], 201);
}

function resolve_upload_unit(PDO $pdo, array $user, $rawUnit): string
{
    if ($user['role'] === 'driver') {
        $unit = (string) ($user['unit'] ?? '');
        if (!in_array($unit, UNITS, true)) {
            abort_request('Motorista sem unidade definida.', 422);
        }

        return $unit;
    }

    $allowedUnits = allowed_units($pdo, $user);
    $unit = strtoupper(trim((string) ($rawUnit ?? '')));
    if ($unit === '' && count($allowedUnits) === 1) {
        $unit = $allowedUnits[0];
    }

    if (!in_array($unit, UNITS, true)) {
        abort_request('Unidade invalida para o canhoto.', 422);
    }

    if (!in_array($unit, $allowedUnits, true)) {
        abort_request('Acesso negado para enviar canhoto nesta unidade.', 403);
    }

    return $unit;
}

function resolve_upload_driver_id(PDO $pdo, array $user, string $unit, $rawDriverId)
{
    if ($user['role'] === 'driver') {
        return (int) $user['id'];
    }

    $driverId = (int) ($rawDriverId ?? 0);
    if ($driverId <= 0) {
        return null;
    }

    $driver = find_user($pdo, $driverId);
    if ($driver['role'] !== 'driver' || empty($driver['active'])) {
        abort_request('Motorista invalido para o canhoto.', 422);
    }

    if ($driver['unit'] !== $unit) {
        abort_request('Motorista nao pertence a unidade do canhoto.', 422);
    }

    return $driverId;
}

function absolute_upload_path(string $imagePath, array $config): string
{
    $fileName = basename(parse_url($imagePath, PHP_URL_PATH) ?: $imagePath);

    return rtrim($config['upload_dir'], '/\\') . DIRECTORY_SEPARATOR . $fileName;
}

function reprocess_missing_nf_for_items(PDO $pdo, array $config, array $items): array
{
    $limit = (int) (($config['ocr']['reprocess_missing_nf_limit'] ?? 8));
    $processed = 0;

    foreach ($items as $index => $item) {
        if ($processed >= $limit) {
            break;
        }

        if (!empty($item['nf_number']) || empty($item['image_path'])) {
            continue;
        }

        $updated = try_fill_missing_nf($pdo, $config, $item);
        if ($updated !== null) {
            $items[$index] = array_merge($item, $updated);
        }
        $processed++;
    }

    return $items;
}

function try_fill_missing_nf(PDO $pdo, array $config, array $canhoto)
{
    if (!empty($canhoto['nf_number'])) {
        return null;
    }

    $ocrText = trim((string) ($canhoto['ocr_text'] ?? ''));
    $ocrConfidence = $canhoto['ocr_confidence'] !== null ? (int) $canhoto['ocr_confidence'] : null;
    $nfNumber = $ocrText !== '' ? extract_nf_number_from_text($ocrText) : '';

    if ($nfNumber === '') {
        $absoluteImagePath = absolute_upload_path((string) $canhoto['image_path'], $config);
        $ocrResult = read_nf_from_image($absoluteImagePath, $config);
        $ocrText = $ocrResult['text'];
        $ocrConfidence = $ocrResult['confidence'];
        $nfNumber = normalize_nf_number($ocrResult['nf_number']);
    }

    if ($nfNumber !== '' && nf_already_exists($pdo, (string) $canhoto['unit'], $nfNumber, (int) $canhoto['id'])) {
        $nfNumber = '';
    }

    if ($nfNumber === '' && $ocrText === '') {
        return null;
    }

    $statement = $pdo->prepare('
        UPDATE canhotos
        SET nf_number = COALESCE(NULLIF(?, ""), nf_number),
            ocr_text = COALESCE(NULLIF(?, ""), ocr_text),
            ocr_confidence = COALESCE(?, ocr_confidence)
        WHERE id = ?
    ');
    $statement->execute([
        $nfNumber,
        $ocrText,
        $ocrConfidence,
        (int) $canhoto['id'],
    ]);

    return [
        'nf_number' => $nfNumber !== '' ? $nfNumber : ($canhoto['nf_number'] ?? null),
        'ocr_text' => $ocrText !== '' ? $ocrText : ($canhoto['ocr_text'] ?? null),
        'ocr_confidence' => $ocrConfidence ?? ($canhoto['ocr_confidence'] ?? null),
    ];
}

function save_upload(array $file, array $config): string
{
    if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        abort_request('Falha no upload da imagem.', 422);
    }

    if ((int) $file['size'] > (int) $config['max_upload_bytes']) {
        abort_request('Imagem excede o tamanho permitido.', 422);
    }

    $extension = strtolower(pathinfo((string) $file['name'], PATHINFO_EXTENSION));
    if (!in_array($extension, ['jpg', 'jpeg', 'png', 'webp', 'pdf'], true)) {
        abort_request('Formato de arquivo invalido.', 422);
    }

    if (!is_dir($config['upload_dir']) && !mkdir($config['upload_dir'], 0755, true)) {
        abort_request('Diretorio de upload indisponivel.', 500);
    }

    $fileName = date('YmdHis') . '-' . bin2hex(random_bytes(6)) . '.' . $extension;
    $target = rtrim($config['upload_dir'], '/\\') . DIRECTORY_SEPARATOR . $fileName;

    if (!move_uploaded_file($file['tmp_name'], $target)) {
        abort_request('Nao foi possivel salvar a imagem.', 500);
    }

    return trim($config['upload_public_path'], '/\\') . '/' . $fileName;
}

function read_nf_from_image(string $absoluteImagePath, array $config): array
{
    $empty = [
        'nf_number' => '',
        'text' => '',
        'confidence' => null,
    ];

    $ocrConfig = $config['ocr'] ?? [];
    if (empty($ocrConfig['enabled']) || !is_file($absoluteImagePath)) {
        return $empty;
    }

    $driver = (string) ($ocrConfig['driver'] ?? 'ocr_space');
    $result = $driver === 'tesseract'
        ? ocr_with_tesseract($absoluteImagePath, $ocrConfig)
        : ocr_with_ocr_space($absoluteImagePath, $ocrConfig);

    $extension = strtolower(pathinfo($absoluteImagePath, PATHINFO_EXTENSION));
    if ($result['text'] === '' && $driver !== 'tesseract' && $extension !== 'pdf') {
        $result = ocr_with_tesseract($absoluteImagePath, $ocrConfig);
    }

    $result['nf_number'] = extract_nf_number_from_text($result['text']);

    return $result;
}

function ocr_with_ocr_space(string $absoluteImagePath, array $ocrConfig): array
{
    $apiKey = trim((string) ($ocrConfig['ocr_space_api_key'] ?? ''));
    $endpoint = trim((string) ($ocrConfig['ocr_space_endpoint'] ?? ''));

    if ($apiKey === '' || $apiKey === 'troque_pela_sua_chave_ocr_space' || $endpoint === '' || !function_exists('curl_init') || !class_exists('CURLFile')) {
        return ['text' => '', 'confidence' => null];
    }

    $curl = curl_init();
    curl_setopt_array($curl, [
        CURLOPT_URL => $endpoint,
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 25,
        CURLOPT_POSTFIELDS => [
            'apikey' => $apiKey,
            'language' => (string) ($ocrConfig['language'] ?? 'por'),
            'isOverlayRequired' => 'true',
            'detectOrientation' => 'true',
            'scale' => 'true',
            'OCREngine' => '2',
            'file' => new CURLFile($absoluteImagePath),
        ],
    ]);

    $response = curl_exec($curl);
    curl_close($curl);

    if (!$response) {
        return ['text' => '', 'confidence' => null];
    }

    $payload = json_decode($response, true);
    $parsed = $payload['ParsedResults'][0] ?? null;
    if (!is_array($parsed)) {
        return ['text' => '', 'confidence' => null];
    }

    $text = trim((string) ($parsed['ParsedText'] ?? ''));
    $confidence = ocr_space_confidence($parsed);

    return ['text' => $text, 'confidence' => $confidence];
}

function ocr_space_confidence(array $parsed)
{
    $words = [];
    foreach (($parsed['TextOverlay']['Lines'] ?? []) as $line) {
        foreach (($line['Words'] ?? []) as $word) {
            if (isset($word['WordText']) && isset($word['Confidence'])) {
                $words[] = (float) $word['Confidence'];
            }
        }
    }

    if (!$words) {
        return null;
    }

    return (int) round(array_sum($words) / count($words));
}

function ocr_with_tesseract(string $absoluteImagePath, array $ocrConfig): array
{
    if (!function_exists('shell_exec')) {
        return ['text' => '', 'confidence' => null];
    }

    $binary = (string) ($ocrConfig['tesseract_path'] ?? 'tesseract');
    $lang = (string) ($ocrConfig['tesseract_lang'] ?? 'por+eng');
    $command = sprintf(
        '%s %s stdout -l %s --psm 6 2>&1',
        escapeshellarg($binary),
        escapeshellarg($absoluteImagePath),
        escapeshellarg($lang)
    );
    $output = shell_exec($command);

    return [
        'text' => trim((string) $output),
        'confidence' => null,
    ];
}

function normalize_ocr_text(string $text): string
{
    $text = preg_replace('/N\s*[º°]\s*[:.\-]?/iu', 'NRO ', $text) ?: $text;

    $normalized = function_exists('iconv')
        ? iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $text)
        : $text;
    $normalized = $normalized !== false ? $normalized : $text;

    $normalized = preg_replace('/[|]/', '1', $normalized);
    $normalized = preg_replace('/[Oo](?=\d)/', '0', $normalized);
    $normalized = preg_replace('/[ \t]+/', ' ', $normalized);
    $normalized = preg_replace('/\n[ \t]+/', "\n", $normalized);

    return trim((string) $normalized);
}

function only_digits(string $value): string
{
    return preg_replace('/\D+/', '', $value) ?: '';
}

function normalize_nf_number(string $value): string
{
    return only_digits(trim($value));
}

function parse_nf_numbers(string $value): array
{
    $value = trim($value);
    if ($value === '') {
        return [];
    }

    $parts = preg_split('/[\r\n,;]+/', $value) ?: [];
    $numbers = [];

    foreach ($parts as $part) {
        $number = normalize_nf_number($part);
        if ($number === '') {
            continue;
        }

        if (in_array($number, $numbers, true)) {
            abort_request("NF {$number} repetida na lista informada.", 422);
        }

        $numbers[] = $number;
    }

    return $numbers;
}

function parse_nf_numbers_from_observation(string $value): array
{
    $value = trim($value);
    if ($value === '') {
        return [];
    }

    $lines = preg_split('/\r\n|\r|\n/', $value) ?: [];
    $numbers = [];
    $hasContent = false;

    foreach ($lines as $line) {
        $line = trim($line);
        if ($line === '') {
            continue;
        }

        $hasContent = true;
        if (!preg_match('/^(?:nf\s*)?[0-9 .\-\/]+$/i', $line)) {
            return [];
        }

        $number = normalize_nf_number($line);
        if (strlen($number) < 5 || strlen($number) > 12) {
            return [];
        }

        if (in_array($number, $numbers, true)) {
            abort_request("NF {$number} repetida na lista informada.", 422);
        }

        $numbers[] = $number;
    }

    return $hasContent ? $numbers : [];
}

function find_duplicate_nf(PDO $pdo, string $unit, string $nfNumber, $ignoreId = null)
{
    if ($nfNumber === '') {
        return null;
    }

    $sql = '
        SELECT c.id, c.unit, c.nf_number, c.created_at, driver.name AS driver_name, uploader.name AS uploaded_by_name
        FROM canhotos c
        LEFT JOIN users driver ON driver.id = c.driver_id
        LEFT JOIN users uploader ON uploader.id = c.uploaded_by
        WHERE c.unit = ? AND c.nf_number = ?
    ';
    $params = [$unit, $nfNumber];

    if ($ignoreId !== null) {
        $sql .= ' AND c.id <> ?';
        $params[] = $ignoreId;
    }

    $sql .= ' ORDER BY c.created_at DESC, c.id DESC LIMIT 1';
    $statement = $pdo->prepare($sql);
    $statement->execute($params);
    $duplicate = $statement->fetch();

    return $duplicate ?: null;
}

function nf_already_exists(PDO $pdo, string $unit, string $nfNumber, $ignoreId = null): bool
{
    return find_duplicate_nf($pdo, $unit, $nfNumber, $ignoreId) !== null;
}

function duplicate_nf_message(PDO $pdo, string $unit, string $nfNumber, $ignoreId = null): string
{
    $duplicate = find_duplicate_nf($pdo, $unit, $nfNumber, $ignoreId);
    if (!$duplicate) {
        return $nfNumber !== ''
            ? "NF {$nfNumber} ja cadastrada nesta unidade."
            : 'NF ja cadastrada nesta unidade.';
    }

    $who = $duplicate['driver_name'] ?: ($duplicate['uploaded_by_name'] ?: 'usuario nao identificado');
    $createdAt = formatDateTimeForMessage((string) ($duplicate['created_at'] ?? ''));

    return sprintf(
        'NF %s ja cadastrada na unidade %s no canhoto #%d, enviado por %s%s.',
        $nfNumber,
        $duplicate['unit'],
        (int) $duplicate['id'],
        $who,
        $createdAt !== '' ? " em {$createdAt}" : ''
    );
}

function formatDateTimeForMessage(string $value): string
{
    if ($value === '') {
        return '';
    }

    $timestamp = strtotime($value);
    if (!$timestamp) {
        return $value;
    }

    return date('d/m/Y H:i', $timestamp);
}

function ensure_unique_nf(PDO $pdo, string $unit, string $nfNumber, $ignoreId = null)
{
    if (find_duplicate_nf($pdo, $unit, $nfNumber, $ignoreId)) {
        abort_request(duplicate_nf_message($pdo, $unit, $nfNumber, $ignoreId), 409);
    }
}

function score_nf_candidate(string $line, string $value, int $index): int
{
    $upperLine = strtoupper($line);
    $digits = only_digits($value);
    $score = 0;

    if (preg_match('/\bNF\b|\bNFE\b|\bNF-E\b/', $upperLine)) {
        $score += 60;
    }
    if (preg_match('/NOTA\s*FISCAL|DANFE/', $upperLine)) {
        $score += 45;
    }
    if (preg_match('/NUMERO|NO|NRO|N\./', $upperLine)) {
        $score += 25;
    }
    if (strlen($digits) >= 5 && strlen($digits) <= 9) {
        $score += 18;
    }
    if (strlen($digits) >= 3 && strlen($digits) <= 12) {
        $score += 8;
    }
    if ($index <= 8) {
        $score += 5;
    }
    if (strlen($digits) === 44 || strlen($digits) === 14) {
        $score -= 90;
    }
    if (preg_match('/CHAVE|CNPJ|CPF|CEP|SERIE|DATA|EMISSAO|VALOR/', $upperLine)) {
        $score -= 35;
    }

    return $score;
}

function extract_nf_number_from_text(string $text): string
{
    $normalized = normalize_ocr_text($text);
    if ($normalized === '') {
        return '';
    }

    $lines = preg_split('/\r?\n| {2,}/', $normalized) ?: [];
    $candidates = [];

    foreach ($lines as $index => $line) {
        $line = trim($line);
        if ($line === '') {
            continue;
        }

        $context = trim(implode(' ', array_slice($lines, (int) $index, 4)));
        if (preg_match('/(NF|NFE|NF-E|NOTA\s*FISCAL|DANFE|NUMERO|NO|NRO|N\.)[^\d]{0,80}(\d[\d.\-\/ ]{2,19}\d)/i', $context, $contextMatch)) {
            $digits = only_digits($contextMatch[2]);
            if (strlen($digits) >= 3 && strlen($digits) <= 12) {
                $candidates[] = [
                    'value' => $digits,
                    'score' => score_nf_candidate($context, $digits, (int) $index) + 12,
                ];
            }
        }

        if (preg_match_all('/(NF|NFE|NF-E|NOTA\s*FISCAL|DANFE|NUMERO|NO|NRO|N\.)[^\d]{0,24}([\d.\-\/ ]{3,20})/i', $line, $matches, PREG_SET_ORDER)) {
            foreach ($matches as $match) {
                $digits = only_digits($match[2]);
                if (strlen($digits) >= 3 && strlen($digits) <= 12) {
                    $candidates[] = [
                        'value' => $digits,
                        'score' => score_nf_candidate($line, $digits, (int) $index),
                    ];
                }
            }
        }

        if (preg_match('/NF|NFE|NF-E|NOTA|FISCAL|DANFE/i', $line) && preg_match_all('/\d[\d.\-\/ ]{2,19}\d/', $line, $numbers)) {
            foreach ($numbers[0] as $number) {
                $digits = only_digits($number);
                if (strlen($digits) >= 3 && strlen($digits) <= 12) {
                    $candidates[] = [
                        'value' => $digits,
                        'score' => score_nf_candidate($line, $digits, (int) $index),
                    ];
                }
            }
        }
    }

    if (!$candidates && preg_match('/\b\d{1,3}(?:[.\-]\d{3}){1,3}\b/', $normalized, $dottedFallback)) {
        return only_digits($dottedFallback[0]);
    }

    if (!$candidates && preg_match('/\b\d{5,9}\b/', $normalized, $fallback)) {
        return $fallback[0];
    }

    usort($candidates, function (array $a, array $b): int {
        $scoreComparison = $b['score'] <=> $a['score'];
        if ($scoreComparison !== 0) {
            return $scoreComparison;
        }

        return strlen($b['value']) <=> strlen($a['value']);
    });

    return $candidates[0]['value'] ?? '';
}

function show_canhoto(PDO $pdo, array $config, array $user, int $id)
{
    $canhoto = find_canhoto($pdo, $id);
    ensure_can_see_canhoto($pdo, $user, $canhoto);
    $updated = try_fill_missing_nf($pdo, $config, $canhoto);
    if ($updated !== null) {
        $canhoto = array_merge($canhoto, $updated);
    }

    respond(['canhoto' => format_canhoto($canhoto)]);
}

function update_canhoto_nf(PDO $pdo, array $user, int $id)
{
    if (!in_array($user['role'], ['master', 'admin'], true)) {
        abort_request('Perfil sem permissao para editar NF.', 403);
    }

    $canhoto = find_canhoto($pdo, $id);
    if (!can_access_unit($pdo, $user, $canhoto['unit'])) {
        abort_request('Acesso negado para esta unidade.', 403);
    }

    $input = json_input();
    $nfNumber = normalize_nf_number((string) ($input['nf_number'] ?? ''));
    ensure_unique_nf($pdo, (string) $canhoto['unit'], $nfNumber, $id);

    $statement = $pdo->prepare('
        UPDATE canhotos
        SET nf_number = ?
        WHERE id = ?
    ');

    try {
        $statement->execute([
            $nfNumber !== '' ? $nfNumber : null,
            $id,
        ]);
    } catch (PDOException $exception) {
        if ((string) $exception->getCode() === '23000') {
            abort_request(duplicate_nf_message($pdo, (string) $canhoto['unit'], $nfNumber, $id), 409);
        }

        throw $exception;
    }

    respond(['canhoto' => format_canhoto(find_canhoto($pdo, $id))]);
}

function review_canhoto(PDO $pdo, array $user, int $id)
{
    if (!in_array($user['role'], ['master', 'admin'], true)) {
        abort_request('Perfil sem permissao para revisar.', 403);
    }

    $input = json_input();
    $status = (string) ($input['status'] ?? '');
    $observation = trim((string) ($input['observation'] ?? ''));

    if (!in_array($status, ['conferido', 'reprovado'], true)) {
        abort_request('Status de revisao invalido.', 422);
    }

    $canhoto = find_canhoto($pdo, $id);
    if (!can_access_unit($pdo, $user, $canhoto['unit'])) {
        abort_request('Acesso negado para esta unidade.', 403);
    }

    $statement = $pdo->prepare('
        UPDATE canhotos
        SET status = ?, observation = ?, reviewed_by = ?, reviewed_at = ?
        WHERE id = ?
    ');
    $statement->execute([
        $status,
        $observation !== '' ? $observation : null,
        (int) $user['id'],
        current_datetime(),
        $id,
    ]);

    respond(['canhoto' => format_canhoto(find_canhoto($pdo, $id))]);
}

function delete_canhoto(PDO $pdo, array $config, array $user, int $id)
{
    if (!in_array($user['role'], ['master', 'admin'], true)) {
        abort_request('Perfil sem permissao para apagar.', 403);
    }

    $canhoto = find_canhoto($pdo, $id);
    if (!can_access_unit($pdo, $user, $canhoto['unit'])) {
        abort_request('Acesso negado para esta unidade.', 403);
    }

    $statement = $pdo->prepare('DELETE FROM canhotos WHERE id = ?');
    $statement->execute([$id]);

    delete_uploaded_image($pdo, $canhoto['image_path'] ?? '', $config);

    respond(['message' => 'Canhoto apagado com sucesso.']);
}

function delete_uploaded_image(PDO $pdo, string $imagePath, array $config)
{
    if ($imagePath === '') {
        return;
    }

    $statement = $pdo->prepare('SELECT COUNT(*) FROM canhotos WHERE image_path = ?');
    $statement->execute([$imagePath]);
    if ((int) $statement->fetchColumn() > 0) {
        return;
    }

    $fileName = basename(parse_url($imagePath, PHP_URL_PATH) ?: $imagePath);
    if ($fileName === '' || $fileName === '.' || $fileName === '..') {
        return;
    }

    $uploadDir = realpath($config['upload_dir']);
    if (!$uploadDir) {
        return;
    }

    $target = realpath($uploadDir . DIRECTORY_SEPARATOR . $fileName);
    $insideUploadDir = $target === $uploadDir || starts_with($target, $uploadDir . DIRECTORY_SEPARATOR);
    if ($target && $insideUploadDir && is_file($target)) {
        @unlink($target);
    }
}

function dashboard_master(PDO $pdo, array $user)
{
    require_master($user);

    $statement = $pdo->query('
        SELECT unit, status, COUNT(*) AS total
        FROM canhotos
        GROUP BY unit, status
    ');

    $dashboard = [
        'total' => 0,
        'pendente' => 0,
        'conferido' => 0,
        'reprovado' => 0,
        'units' => [],
    ];

    foreach (UNITS as $unit) {
        $dashboard['units'][$unit] = [
            'total' => 0,
            'pendente' => 0,
            'conferido' => 0,
            'reprovado' => 0,
        ];
    }

    foreach ($statement->fetchAll() as $row) {
        $unit = $row['unit'];
        $status = $row['status'];
        $total = (int) $row['total'];

        $dashboard[$status] += $total;
        $dashboard['total'] += $total;
        $dashboard['units'][$unit][$status] += $total;
        $dashboard['units'][$unit]['total'] += $total;
    }

    respond(['dashboard' => $dashboard]);
}

function backup_images(PDO $pdo, array $config, array $user)
{
    require_master($user);

    if (!class_exists('ZipArchive')) {
        abort_request('Extensao ZIP nao esta habilitada no PHP da hospedagem.', 500);
    }

    $uploadDir = realpath((string) $config['upload_dir']);
    if (!$uploadDir || !is_dir($uploadDir)) {
        abort_request('Diretorio de imagens nao encontrado para backup.', 404);
    }

    $zipPath = tempnam(sys_get_temp_dir(), 'canhotos-backup-');
    if (!$zipPath) {
        abort_request('Nao foi possivel criar arquivo temporario de backup.', 500);
    }

    $zip = new ZipArchive();
    if ($zip->open($zipPath, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
        @unlink($zipPath);
        abort_request('Nao foi possivel iniciar o backup das imagens.', 500);
    }

    $statement = $pdo->query('
        SELECT
            c.id,
            c.unit,
            c.nf_number,
            c.status,
            c.image_path,
            c.created_at,
            driver.name AS driver_name,
            uploader.name AS uploaded_by_name
        FROM canhotos c
        LEFT JOIN users driver ON driver.id = c.driver_id
        LEFT JOIN users uploader ON uploader.id = c.uploaded_by
        WHERE c.image_path IS NOT NULL
          AND c.image_path <> ""
        ORDER BY c.created_at DESC, c.id DESC
    ');

    $rows = $statement->fetchAll();
    $addedFiles = [];
    $csv = fopen('php://temp', 'r+');
    if (!$csv) {
        $zip->close();
        @unlink($zipPath);
        abort_request('Nao foi possivel criar o indice do backup.', 500);
    }

    fputcsv($csv, ['id', 'unidade', 'nf', 'status', 'motorista', 'enviado_por', 'data_hora', 'arquivo'], ';');

    foreach ($rows as $row) {
        $fileName = basename(parse_url((string) $row['image_path'], PHP_URL_PATH) ?: (string) $row['image_path']);
        $absolutePath = realpath($uploadDir . DIRECTORY_SEPARATOR . $fileName);
        $zipName = $fileName !== '' ? 'imagens/' . $fileName : '';

        if ($absolutePath && starts_with($absolutePath, $uploadDir . DIRECTORY_SEPARATOR) && is_file($absolutePath)) {
            if (!isset($addedFiles[$absolutePath])) {
                $zip->addFile($absolutePath, $zipName);
                $addedFiles[$absolutePath] = true;
            }
        } else {
            $zipName = 'arquivo_nao_encontrado';
        }

        fputcsv($csv, [
            (int) $row['id'],
            (string) $row['unit'],
            (string) ($row['nf_number'] ?? ''),
            (string) $row['status'],
            (string) ($row['driver_name'] ?? ''),
            (string) ($row['uploaded_by_name'] ?? ''),
            (string) $row['created_at'],
            $zipName,
        ], ';');
    }

    foreach (scandir($uploadDir) ?: [] as $fileName) {
        if ($fileName === '.' || $fileName === '..') {
            continue;
        }

        $extension = strtolower(pathinfo($fileName, PATHINFO_EXTENSION));
        if (!in_array($extension, ['jpg', 'jpeg', 'png', 'webp', 'pdf'], true)) {
            continue;
        }

        $absolutePath = realpath($uploadDir . DIRECTORY_SEPARATOR . $fileName);
        if (!$absolutePath || !starts_with($absolutePath, $uploadDir . DIRECTORY_SEPARATOR) || !is_file($absolutePath)) {
            continue;
        }

        if (!isset($addedFiles[$absolutePath])) {
            $zip->addFile($absolutePath, 'imagens/' . $fileName);
            $addedFiles[$absolutePath] = true;
        }
    }

    rewind($csv);
    $zip->addFromString('indice.csv', (string) stream_get_contents($csv));
    fclose($csv);

    $zip->addFromString('leia-me.txt', "Backup das imagens dos canhotos\nGerado em: " . current_datetime() . "\nTotal de registros no indice: " . count($rows) . "\nArquivos incluidos: " . count($addedFiles) . "\n");
    if (!$zip->close()) {
        @unlink($zipPath);
        abort_request('Nao foi possivel finalizar o backup das imagens.', 500);
    }

    if (!is_file($zipPath)) {
        abort_request('Backup nao foi gerado.', 500);
    }

    while (ob_get_level() > 0) {
        ob_end_clean();
    }

    $downloadName = 'backup-imagens-canhotos-' . date('Ymd-His') . '.zip';
    header('Content-Type: application/zip');
    header('Content-Disposition: attachment; filename="' . $downloadName . '"');
    header('Content-Length: ' . filesize($zipPath));
    header('Cache-Control: no-store, no-cache, must-revalidate');
    readfile($zipPath);
    @unlink($zipPath);
    exit;
}

function list_users(PDO $pdo, array $user)
{
    require_master($user);

    $statement = $pdo->query('SELECT * FROM users ORDER BY role, name');
    $users = array_map(function (array $item) use ($pdo): array {
        return public_user($pdo, $item);
    }, $statement->fetchAll());

    respond(['users' => $users]);
}

function create_user(PDO $pdo, array $user)
{
    require_master($user);
    $input = json_input();
    $data = validate_user_payload($input, true);

    $statement = $pdo->prepare('
        INSERT INTO users (name, email, password, role, unit, active, created_at)
        VALUES (?, ?, ?, ?, ?, ?, NOW())
    ');
    $statement->execute([
        $data['name'],
        $data['email'],
        password_hash($data['password'], PASSWORD_DEFAULT),
        $data['role'],
        $data['unit'],
        $data['active'],
    ]);

    $created = find_user($pdo, (int) $pdo->lastInsertId());
    respond(['user' => public_user($pdo, $created)], 201);
}

function update_user(PDO $pdo, array $user, int $id)
{
    require_master($user);
    $input = json_input();
    $fields = [];
    $params = [];

    if (array_key_exists('name', $input)) {
        $name = trim((string) $input['name']);
        if ($name === '') {
            abort_request('Nome obrigatorio.', 422);
        }
        $fields[] = 'name = ?';
        $params[] = $name;
    }

    if (array_key_exists('email', $input)) {
        $email = trim((string) $input['email']);
        if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            abort_request('Email invalido.', 422);
        }
        $fields[] = 'email = ?';
        $params[] = $email;
    }

    if (!empty($input['password'])) {
        $fields[] = 'password = ?';
        $params[] = password_hash((string) $input['password'], PASSWORD_DEFAULT);
    }

    if (array_key_exists('role', $input)) {
        $role = (string) $input['role'];
        if (!in_array($role, ROLES, true)) {
            abort_request('Perfil invalido.', 422);
        }
        $fields[] = 'role = ?';
        $params[] = $role;
    }

    if (array_key_exists('unit', $input)) {
        $unit = $input['unit'] !== null ? strtoupper(trim((string) $input['unit'])) : null;
        if ($unit !== null && !in_array($unit, UNITS, true)) {
            abort_request('Unidade invalida.', 422);
        }
        $fields[] = 'unit = ?';
        $params[] = $unit;
    }

    if (array_key_exists('active', $input)) {
        $fields[] = 'active = ?';
        $params[] = !empty($input['active']) ? 1 : 0;
    }

    if ($fields) {
        $params[] = $id;
        $statement = $pdo->prepare('UPDATE users SET ' . implode(', ', $fields) . ' WHERE id = ?');
        $statement->execute($params);
    }

    respond(['user' => public_user($pdo, find_user($pdo, $id))]);
}

function grant_unit_access(PDO $pdo, array $user, int $targetId)
{
    require_master($user);
    $input = json_input();
    $unit = strtoupper(trim((string) ($input['unit'] ?? '')));

    if (!in_array($unit, UNITS, true)) {
        abort_request('Unidade invalida.', 422);
    }

    $target = find_user($pdo, $targetId);
    if ($target['role'] !== 'admin') {
        abort_request('Apenas ADM pode receber acesso extra.', 422);
    }

    $statement = $pdo->prepare('
        INSERT IGNORE INTO user_unit_access (user_id, unit, granted_by, created_at)
        VALUES (?, ?, ?, NOW())
    ');
    $statement->execute([$targetId, $unit, (int) $user['id']]);

    respond(['user' => public_user($pdo, find_user($pdo, $targetId))], 201);
}

function validate_user_payload(array $input, bool $creating): array
{
    $name = trim((string) ($input['name'] ?? ''));
    $email = trim((string) ($input['email'] ?? ''));
    $password = (string) ($input['password'] ?? '');
    $role = (string) ($input['role'] ?? '');
    $rawUnit = $input['unit'] ?? null;
    $unit = $rawUnit !== null && $rawUnit !== ''
        ? strtoupper(trim((string) $rawUnit))
        : null;

    if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || !in_array($role, ROLES, true)) {
        abort_request('Dados de usuario invalidos.', 422);
    }

    if ($creating && $password === '') {
        abort_request('Senha obrigatoria.', 422);
    }

    if ($role !== 'master' && !in_array($unit, UNITS, true)) {
        abort_request('Unidade obrigatoria para ADM e motorista.', 422);
    }

    if ($role === 'master') {
        $unit = null;
    }

    return [
        'name' => $name,
        'email' => $email,
        'password' => $password,
        'role' => $role,
        'unit' => $unit,
        'active' => !array_key_exists('active', $input) || !empty($input['active']) ? 1 : 0,
    ];
}

function find_user(PDO $pdo, int $id): array
{
    $statement = $pdo->prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
    $statement->execute([$id]);
    $user = $statement->fetch();

    if (!$user) {
        abort_request('Usuario nao encontrado.', 404);
    }

    return $user;
}

function find_canhoto(PDO $pdo, int $id): array
{
    $statement = $pdo->prepare('
        SELECT c.*, driver.name AS driver_name, uploader.name AS uploaded_by_name, reviewer.name AS reviewed_by_name
        FROM canhotos c
        LEFT JOIN users driver ON driver.id = c.driver_id
        LEFT JOIN users uploader ON uploader.id = c.uploaded_by
        LEFT JOIN users reviewer ON reviewer.id = c.reviewed_by
        WHERE c.id = ?
        LIMIT 1
    ');
    $statement->execute([$id]);
    $canhoto = $statement->fetch();

    if (!$canhoto) {
        abort_request('Canhoto nao encontrado.', 404);
    }

    return $canhoto;
}

function ensure_can_see_canhoto(PDO $pdo, array $user, array $canhoto)
{
    if ($user['role'] === 'driver' && (int) ($canhoto['driver_id'] ?? 0) !== (int) $user['id']) {
        abort_request('Acesso negado.', 403);
    }

    if ($user['role'] !== 'driver' && !can_access_unit($pdo, $user, $canhoto['unit'])) {
        abort_request('Acesso negado para esta unidade.', 403);
    }
}

function format_canhoto(array $canhoto): array
{
    $canhoto['id'] = (int) $canhoto['id'];
    $canhoto['driver_id'] = $canhoto['driver_id'] !== null ? (int) $canhoto['driver_id'] : null;
    $canhoto['uploaded_by'] = isset($canhoto['uploaded_by']) ? (int) $canhoto['uploaded_by'] : null;
    $canhoto['reviewed_by'] = $canhoto['reviewed_by'] !== null ? (int) $canhoto['reviewed_by'] : null;

    if (!empty($canhoto['image_path']) && !starts_with($canhoto['image_path'], 'http') && !starts_with($canhoto['image_path'], '/')) {
        $base = '/' . trim(dirname($_SERVER['SCRIPT_NAME'] ?? ''), '/\\');
        $canhoto['image_path'] = rtrim($base, '/') . '/' . ltrim($canhoto['image_path'], '/');
    }

    return $canhoto;
}

function require_master(array $user)
{
    if ($user['role'] !== 'master') {
        abort_request('Somente MASTER pode acessar este recurso.', 403);
    }
}

function placeholders(array $values): string
{
    return implode(', ', array_fill(0, count($values), '?'));
}
