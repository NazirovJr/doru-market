-- Тестовая роль и БД dorutj_test для интеграционных тестов apps/api.
-- Креды test/test непроизводственные и коммитятся намеренно. Скрипт идемпотентен и
-- выполняется образом postgres только на ПУСТОМ volume (вручную: psql -f).
--
-- test: NOSUPERUSER, без доступа к БД dorutj; владеет dorutj_test и схемой public.

DO
$$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'test') THEN
    CREATE ROLE test WITH LOGIN PASSWORD 'test' NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION;
  END IF;
END
$$;

SELECT 'CREATE DATABASE dorutj_test OWNER test'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'dorutj_test')\gexec

-- Владелец БД по умолчанию не становится владельцем схемы public (PostgreSQL 15+:
-- public принадлежит pg_database_owner физически, но фактическая запись под управлением
-- бутстрап-роли шаблона) — переустанавливаем явно, иначе тесты не смогут CREATE TABLE.
\c dorutj_test
ALTER SCHEMA public OWNER TO test;
GRANT ALL ON SCHEMA public TO test;

-- Изоляция: test не должен иметь доступа к рабочей БД dorutj (кластер общий для dev-стека).
REVOKE CONNECT ON DATABASE dorutj FROM PUBLIC;

-- Миграции (в т.ч. CREATE ROLE app_role) идут под dorutj_migrator, поэтому таблицы создаёт он, а
-- не test. Default privileges дают test доступ ко всему, что мигратор создаст в этой БД позже.
-- TRUNCATE — отдельная привилегия (тесты чистят таблицы TRUNCATE ... CASCADE).
ALTER DEFAULT PRIVILEGES FOR ROLE dorutj_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE ON TABLES TO test;
ALTER DEFAULT PRIVILEGES FOR ROLE dorutj_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO test;
