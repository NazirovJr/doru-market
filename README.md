# DoruTJ

Фармацевтический маркетплейс Республики Таджикистан: поиск лекарств с ценами и остатками аптек, подбор аналогов по действующему
веществу, заказ с оплатой наличными и учётным escrow-ledger, доставка курьером. Он же — White-Label платформа для аптечных сетей
(бренд, домен и палитра — в конфиге тенанта). Интерфейс: таджикский, русский, английский.
Стек: монорепо pnpm + Turborepo, NestJS 11 на Fastify, PostgreSQL + Drizzle, Redis + BullMQ, React 19 + Vite, Node >= 22.22.2.

## Как это разработано

Весь код написан координируемыми AI-агентами и принимается по детерминированным проверкам, а не по самоотчётам моделей.

- **Процесс.** Координатор планирует волны задач и принимает работу; до 6 исполнителей работают параллельно, каждый в своей ветке и своём git worktree. Пройдено 11 волн: 1017 требований SRS → тикеты `DTJ-*` → код.
- **Приёмка.** Только через запуск команд: `pnpm verify` (typecheck, lint, архитектурные правила, архитектурные тесты, юнит-тесты, сборка) и интеграционный набор (835 тестов) со сравнением по именам тестов. Те же проверки идут в CI на GitHub Actions.
- **Аудит.** Из 111 построчно проверенных «закрытых» тикетов 27 оказались не готовы (2026-09-28). Блокеры закрыты отдельными волнами, а каждое правило для агентов привязано к реальному сбою.
- **Где читать.** [`docs/process/`](docs/process/) — роль координатора, протокол волны, шаблон брифа и [разбор сбоев агентов](docs/process/lessons-learned.md); правила исполнителя — [`AGENTS.md`](AGENTS.md); текущие цифры тестов — [`docs/status/state.md`](docs/status/state.md).

## Быстрый старт

Нужны Node >= 22.22.2, pnpm >= 10 и Docker (для Postgres и Redis).

```bash
pnpm install
pnpm bootstrap     # .env из .env.example + JWT-ключи, Postgres/Redis в docker, миграции, сборка, сид
pnpm dev           # api, worker и три фронта (turbo run dev)
pnpm verify        # typecheck + lint + arch:check + test:arch + test + build
```

`pnpm bootstrap`, а не `pnpm bootstrap`: `setup` — встроенная команда pnpm. Если Postgres и Redis уже запущены, docker не нужен:
`pnpm bootstrap --no-docker` (адреса берутся из `apps/api/.env`). Повторный запуск безопасен: существующие `.env` не перезаписываются.

Весь стек в Docker: `pnpm bootstrap --env-only && pnpm docker:up`, сайт на http://localhost. Занят порт — задайте другой в
`infra/docker/.env` ([`infra/README.md`](infra/README.md)).

| Что | Адрес |
|---|---|
| Покупатель (`web`) | http://localhost:5173 |
| Кабинет аптеки (`pharmacy`) | http://localhost:5174 |
| Админка (`admin`) | http://localhost:5175 |
| API | http://localhost:3000 |

Вход в демо — по телефону, код OTP всегда `000000` (dev-режим `DEV_FIXED_OTP=true`):

| Роль | Телефон | Где входить |
|---|---|---|
| Покупатель | `+992900000101` | web |
| Фармацевт | `+992900000201` | pharmacy |
| Администратор аптеки | `+992900000301` | pharmacy |
| Супер-админ | `+992900000501` | admin |

Остальные демо-аккаунты — [`packages/testing-kit/src/seed-contract.ts`](packages/testing-kit/src/seed-contract.ts).
Интеграционные тесты с реальными Postgres и Redis — `pnpm itest` ([гайд](docs/guides/integration-tests.md)).

## Карта репозитория

| Папка | Что там |
|---|---|
| [`apps/`](apps/api/README.md) | `api`, `worker`, `web` (покупатели), `pharmacy` (кабинет аптеки), `admin` (операторы) |
| [`packages/`](packages/contracts/README.md) | общие библиотеки `@dorutj/*`: contracts, domain-kernel, i18n, testing-kit, ui |
| [`tests/`](tests/README.md) | сквозные наборы: arch, e2e, invariants, security, фикстуры |
| [`infra/`](infra/README.md) | Docker, nginx, скрипты деплоя |
| [`scripts/`](scripts/README.md) | CI-проверки, данные, локальные модели, инструменты координатора |
| [`tickets/`](tickets/README.md) | бэклог: тикеты `DTJ-*` по эпикам |
| [`docs/`](docs/README.md) | вся документация; текущее состояние — [`docs/status/state.md`](docs/status/state.md) |

Правила работы для людей и агентов — [`AGENTS.md`](AGENTS.md).
