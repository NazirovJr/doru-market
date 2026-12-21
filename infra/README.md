# infra/

Всё, что собирает, запускает и выкатывает продукт; кода приложений здесь нет.

## docker/

| Файл | Назначение |
|---|---|
| `docker-compose.yml` | dev-стек: `postgres`, `redis`, `minio`, `migrate`, `seed`, `api`, `worker`, `web`, `admin`, `pharmacy`, `nginx`, `certbot` (профиль prod) |
| `docker-compose.prod.yml` | prod-оверрайд: `NODE_ENV=production`, обязательные секреты, без публикации портов БД/api, реплики, лимиты; `seed` только с `--profile dev` |
| `docker-compose.test.yml` | эфемерный оверлей для integration/e2e: данные в tmpfs, эфемерные порты, `redis-test` на 6380 |
| `.env.example` | шаблон `infra/docker/.env` с JWT-ключами (создаёт `pnpm bootstrap`, отдельно — `pnpm bootstrap --env-only`) |
| `Dockerfile.api`, `Dockerfile.web` | образы (контекст сборки — корень репозитория) |
| `nginx/` | конфигурация nginx (`conf.d/00-gateway.conf`, `api-locations.inc`), лимиты запросов (`limits.dev.conf` для dev, `limits.prod.conf` со значениями SRS-NFR-052 для prod) и SPA-fallback с заголовками безопасности (`spa-security-headers.inc.template`: CSP, nosniff) |
| `postgres-init/` | `01-test-database.sql` создаёт роль `test` и БД `dorutj_test`; применяется только на пустом volume |

### Сервисы и порты

| Сервис | Порт на хосте | Назначение |
|---|---|---|
| `nginx` | 80 | покупательский сайт (`web`) и `/api/` |
| `nginx` | 8081 | кабинет администратора (`admin`) и `/api/` |
| `nginx` | 8082 | кабинет аптеки (`pharmacy`) и `/api/` |
| `nginx` | 443 | TLS, включается переименованием `conf.d/01-tls.conf.disabled` |
| `api` | 3000 | API напрямую (dev) |
| `postgres` | 5432 | БД `dorutj` (роль `dorutj_migrator`) и `dorutj_test` |
| `redis` | 6379 | Redis dev-стека |
| `minio` | 9000, 9001 | S3 API и консоль |
| `worker` | — | фоновые задачи, health на 3001 внутри сети |
| `migrate`, `seed` | — | одноразовые: миграции, затем наполнение каталога |

Фронты собираются с `VITE_API_BASE_URL` равным origin своего порта nginx (без `/api`), а nginx проксирует `/api/` на `api`,
поэтому запросы same-origin. Если стек открывается не по `localhost`, задай `WEB_ORIGIN`, `ADMIN_ORIGIN`, `PHARMACY_ORIGIN`
в `infra/docker/.env`. Порты из таблицы тоже меняются там: `POSTGRES_PORT`, `REDIS_PORT`, `WEB_PORT` и другие, список — в
[`.env.example`](docker/.env.example).

```bash
pnpm bootstrap --env-only   # создаёт infra/docker/.env с JWT-ключами (или скопируй .env.example и заполни вручную)
pnpm docker:up      # docker compose -f infra/docker/docker-compose.yml up -d
pnpm docker:down
# тестовый оверлей: перечисляй сервисы, иначе соберутся и фронты
docker compose -f infra/docker/docker-compose.yml -f infra/docker/docker-compose.test.yml \
  up -d postgres redis redis-test minio migrate seed api worker
```

Compose-файлы — barrel ([`AGENTS.md`](../AGENTS.md), правило 8): правятся только добавлением строк. Контейнеры создаются из основной
копии репозитория, не из worktree агента (bind-mount путей worktree ломается после его удаления).

### Production: пароли и ключи

`docker-compose.prod.yml` не запустится без `POSTGRES_PASSWORD`, `APP_ROLE_PASSWORD`, `REDIS_PASSWORD`, `MINIO_ROOT_USER`,
`MINIO_ROOT_PASSWORD`, `INTERNAL_API_KEY`, `JWT_PRIVATE_KEY`, `JWT_PUBLIC_KEY`, `CORS_STATIC_ORIGINS`, `PAYMENT_DRIVER`
(`alif_mobi` или `dc_next`) и секрета вебхука этого банка. Пароли — `openssl rand -hex 32`: они попадают в строки подключения,
поэтому без символов `@`, `/`, `:`. Значения из репозитория отклоняют при старте `api`, `worker` и `migrate`.

Миграции создают `app_role` и `audit_retention_role` с дев-паролями, поэтому контейнер `migrate` после миграций каждый раз
выставляет пароль `app_role` из `APP_ROLE_PASSWORD`. Пароль `audit_retention_role` он берёт из `AUDIT_RETENTION_DATABASE_URL`,
а без неё отключает роли вход.

Смена паролей на уже работающей базе:

1. `POSTGRES_PASSWORD` действует только при создании volume. Сначала смени пароль в базе:
   `docker compose ... exec postgres psql -U dorutj_migrator -d dorutj -c '\password dorutj_migrator'`, затем в `.env`.
2. `APP_ROLE_PASSWORD`: поменяй в `.env` и запусти `rolling-deploy.sh`. Между шагом `migrate` и пересозданием `api` старые
   контейнеры не смогут открыть новые подключения к БД, поэтому меняй пароль в окно с низкой нагрузкой.
3. Стенд, который раньше запускался без этих переменных, работал с паролями из репозитория: смени все, включая JWT-пару.

## deploy/

`rolling-deploy.sh <IMAGE_TAG>` — миграции, затем `api` и `worker` без простоя; `rollback.sh` — откат;
`backup-restore-drill.sh` — учебное восстановление из бэкапа; `lib/common.sh` — общие функции. Порядок первого релиза —
[`docs/runbooks/production-readiness.md`](../docs/runbooks/production-readiness.md).
