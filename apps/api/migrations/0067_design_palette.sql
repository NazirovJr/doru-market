-- Новый дизайн витрины (docs/product/design/claude-design-canvas, страница «Новый дизайн»): палитра
-- маркетплейса DoruTJ (нейтральный тенант) — зелёная, фон #f4f6f3. Sifat остаётся бирюзовым (свой бренд, CUJ-7),
-- но получает читаемые цвета: старый сид путал фон и поверхность и делал вторичный текст светло-бирюзовым.
-- Это данные тенантов, а не код: жёсткий фолбэк NEUTRAL_FALLBACK_PALETTE (SRS-TEN-015) остаётся серым.
-- Условие по старому primary: палитру, которую уже поменяли через админку, не трогаем.
UPDATE tenant_settings
SET brand_palette = brand_palette || '{"--brand-primary": "#0b7a5e", "--brand-primary-hover": "#075e48", "--brand-secondary": "#9fd5c2", "--brand-accent": "#b45309", "--brand-bg": "#f4f6f3", "--brand-surface": "#ffffff", "--brand-text": "#13201b", "--brand-text-muted": "#56655f", "--brand-border": "#e3e8e4", "--brand-radius": "12px"}'::jsonb
WHERE tenant_id = '00000000-0000-4000-8000-000000000001'
  AND brand_palette ->> '--brand-primary' = '#64748b';

UPDATE tenant_settings
SET brand_palette = brand_palette || '{"--brand-primary": "#0f766e", "--brand-primary-hover": "#115e59", "--brand-secondary": "#99d6cf", "--brand-accent": "#b45309", "--brand-bg": "#f3f7f6", "--brand-surface": "#ffffff", "--brand-text": "#10302d", "--brand-text-muted": "#4f6662", "--brand-border": "#dbe7e4", "--brand-radius": "12px"}'::jsonb
WHERE tenant_id = 'e0000000-0000-4000-8000-00000000a001'
  AND brand_palette ->> '--brand-primary' = '#0f766e'
  AND brand_palette ->> '--brand-text-muted' = '#5eead4';
