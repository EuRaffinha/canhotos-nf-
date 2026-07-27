<?php

return [
    'timezone' => 'America/Bahia',
    'db' => [
        'host' => 'localhost',
        'database' => 'canhotos_db',
        'user' => 'canhotos_user',
        'password' => 'troque_a_senha',
        'charset' => 'utf8mb4',
        'collation' => 'utf8mb4_unicode_ci',
        'time_zone' => '-03:00',
    ],
    'jwt_secret' => 'troque_este_segredo_por_um_valor_longo',
    'jwt_ttl_seconds' => 86400,
    'upload_dir' => __DIR__ . '/uploads/canhotos',
    'upload_public_path' => 'uploads/canhotos',
    'max_upload_bytes' => 8 * 1024 * 1024,
    'ocr' => [
        'enabled' => true,
        'driver' => 'ocr_space',
        'language' => 'por',
        'ocr_space_api_key' => 'troque_pela_sua_chave_ocr_space',
        'ocr_space_endpoint' => 'https://api.ocr.space/parse/image',
        'reprocess_missing_nf_limit' => 8,
        'tesseract_path' => 'tesseract',
        'tesseract_lang' => 'por+eng',
    ],
];
