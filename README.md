# DoruTJ

Фармацевтический маркетплейс Республики Таджикистан: поиск лекарств с ценами и остатками аптек, подбор аналогов по действующему
веществу, заказ с оплатой наличными и учётным escrow-ledger, доставка курьером. Он же — White-Label платформа для аптечных сетей
(бренд, домен и палитра — в конфиге тенанта). Интерфейс: таджикский, русский, английский.
Стек: монорепо pnpm + Turborepo, NestJS 11 на Fastify, PostgreSQL + Drizzle, Redis + BullMQ, React 19 + Vite, Node >= 22.13.

## Как это разработано

Весь код написан координируемыми AI-агентами и принимается по детерминированным проверкам, а не по самоотчётам моделей.

- **Процесс.** Координатор планирует волны задач и принимает работу; до 6 исполнителей работают параллельно, каждый в своей ветке и своём git worktree. Пройдено 11 волн: 1017 требований SRS → тикеты `DTJ-*` → код.
- **Приёмка.** Только через запуск команд: `pnpm verify` (typecheck, lint, архитектурные правила, архитектурные тесты, юнит-тесты, сборка) и интеграционный набор (835 тестов) со сравнением по именам тестов. Те же проверки идут в CI на GitHub Actions.
- **Аудит.** Из 111 построчно проверенных «закрытых» тикетов 27 оказались не готовы (2026-09-28). Блокеры закрыты отдельными волнами, а каждое правило для агентов привязано к реальному сбою.
- **Где читать.** [`docs/process/`](docs/process/) — роль координатора, протокол волны, шаблон брифа и [разбор сбоев агентов](docs/process/lessons-learned.md); правила исполнителя — [`AGENTS.md`](AGENTS.md); текущие цифры тестов — [`docs/status/state.md`](docs/status/state.md).

## Быстрый старт

```bash
pnpm install
docker compose -f infra/docker/docker-compose.yml up -d postgres redis   # зависимости dev-стека
# .env для apps/api, apps/worker, apps/web — по образцам .env.example рядом с ними
pnpm db:migrate && pnpm db:seed    # схема и каталог
pnpm dev                           # turbo run dev: api, worker и фронты
pnpm verify                        # typecheck + lint + arch:check + test:arch + test + build
```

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
