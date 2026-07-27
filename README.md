# Sistema de Gestao de Canhotos

Projeto simples e leve com frontend React + Vite + TailwindCSS e backend PHP + MySQL via PDO, preparado para hospedagem em Hostinger.

## Estrutura

- `frontend/`: SPA React com login, dashboard Master, tela ADM e tela mobile/PWA do motorista.
- `backend/`: API PHP em `api.php`, rotas REST, JWT manual, upload em `uploads/canhotos`.
- `backend/schema.sql`: estrutura MySQL sem dados de demonstracao.
- `backend/migrations/`: ajustes para bancos ja criados.

## Rodar o frontend

```bash
cd frontend
npm install
npm run dev
```

Para apontar para a API:

```bash
cp .env.example .env
```

Edite `VITE_API_BASE_URL` se a API nao estiver em `/api`.

## Configurar backend

1. Importe `backend/schema.sql` no MySQL.
2. Crie o primeiro usuario `master` no banco com uma senha forte.
3. Copie `backend/config.example.php` para `backend/config.php`.
4. Edite usuario, senha, banco e `jwt_secret`.
5. Configure OCR em `ocr.ocr_space_api_key` ou use `ocr.driver = "tesseract"` se o servidor tiver Tesseract instalado.
6. Garanta permissao de escrita em `backend/uploads/canhotos`.

## Deploy na Hostinger

Dominio configurado: `canhotos.vetbahias.com`.

1. Crie o banco MySQL no painel da Hostinger.
2. Importe `backend/schema.sql` pelo phpMyAdmin.
3. Crie o primeiro usuario `master` com senha forte e depois cadastre os demais usuarios pelo sistema.
4. Envie o conteudo de `backend/` para `public_html/backend/`.
5. Crie `public_html/backend/config.php` baseado em `config.example.php`.
6. No frontend, rode:

```bash
cd frontend
npm install
npm run build
```

7. Envie o conteudo de `frontend/dist/` para `public_html/`.

Com essa organizacao, as chamadas ficam em `https://canhotos.vetbahias.com/backend/api.php/auth/login`, `https://canhotos.vetbahias.com/backend/api.php/canhotos` e demais rotas.

## Rotas da API

- `POST /auth/login`
- `GET /me`
- `GET /canhotos`
- `POST /canhotos`
- `GET /canhotos/{id}`
- `DELETE /canhotos/{id}`
- `PUT /canhotos/{id}/review`
- `GET /dashboard/master`
- `GET /users`
- `POST /users`
- `PUT /users/{id}`
- `POST /users/{id}/access`

## Regras implementadas

- Master ve FSA e LFR.
- ADM ve a propria unidade e acessos extras em `user_unit_access`.
- Motorista cria canhotos da propria unidade e visualiza somente registros vinculados ao proprio usuario.
- ADM cadastra canhotos da unidade dele e de unidades liberadas pelo MASTER.
- MASTER cadastra canhotos para FSA ou LFR.
- Revisao aceita `conferido` e `reprovado`, com observacao e auditoria de usuario/data.
- Canhotos enviados por ADM ou MASTER entram como `conferido`.
- `uploaded_by` e `uploaded_by_role` registram quem fez o envio.
- `driver_id` pode ficar vazio quando o envio foi feito por ADM ou MASTER sem motorista vinculado.
- A tela de upload usa NF como informacao principal; pedido e controle ficam apenas como campos tecnicos legados no banco.
- ADM e MASTER podem corrigir a NF manualmente nos detalhes do canhoto.
- A mesma NF nao pode ser cadastrada duas vezes na mesma unidade; a API informa o canhoto existente quando bloquear duplicidade.
- O upload aceita uma foto com varias NFs informadas em lista; o backend cria um canhoto por NF usando a mesma imagem.
- O OCR roda somente no backend PHP depois do upload da imagem.
- Se o motorista nao informar a NF, o backend tenta identificar a NF pela imagem e preencher `nf_number`.
- Se algum canhoto antigo estiver sem NF, a API tenta reprocessar automaticamente ao listar ou abrir o canhoto.
- O texto OCR bruto e a confianca sao gravados em `ocr_text` e `ocr_confidence` para auditoria.

## Atualizacao de banco existente

Se o banco ja foi criado antes do OCR de NF, rode:

```sql
SOURCE backend/migrations/001_ensure_nf_ocr_fields.sql;
SOURCE backend/migrations/003_admin_master_uploads.sql;
SOURCE backend/migrations/004_hostinger_repair_admin_uploads.sql;
SOURCE backend/migrations/006_unique_nf_per_unit.sql;
```

No phpMyAdmin, abra o arquivo da migracao e execute o SQL manualmente.
Se aparecer erro de collation na Hostinger, execute tambem `backend/migrations/005_hostinger_fix_collation.sql`.
