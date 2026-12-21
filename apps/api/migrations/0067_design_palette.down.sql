-- Down-миграция для 0067_design_palette.sql: возвращает прежние сид-палитры.
UPDATE tenant_settings
SET brand_palette = brand_palette || '{"--brand-primary": "#64748b", "--brand-primary-hover": "#475569", "--brand-secondary": "#94a3b8", "--brand-accent": "#0ea5e9", "--brand-bg": "#f8fafc", "--brand-surface": "#ffffff", "--brand-text": "#0f172a", "--brand-text-muted": "#64748b", "--brand-border": "#e2e8f0", "--brand-radius": "8px"}'::jsonb
WHERE tenant_id = '00000000-0000-4000-8000-000000000001'
  AND brand_palette ->> '--brand-primary' = '#0b7a5e';

UPDATE tenant_settings
SET brand_palette = brand_palette || '{"--brand-primary": "#0f766e", "--brand-primary-hover": "#115e59", "--brand-secondary": "#5eead4", "--brand-accent": "#f59e0b", "--brand-bg": "#ffffff", "--brand-surface": "#f0fdfa", "--brand-text": "#134e4a", "--brand-text-muted": "#5eead4", "--brand-border": "#99f6e4", "--brand-radius": "12px"}'::jsonb
WHERE tenant_id = 'e0000000-0000-4000-8000-00000000a001'
  AND brand_palette ->> '--brand-text-muted' = '#4f6662';
