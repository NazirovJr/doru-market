import { describe, expect, it, vi } from 'vitest'
import { RegistryReportExportDataBuilder, UnsupportedReportTypeError } from './registry-report-export-data-builder.adapter.js'
import type { TopAnalogsReportBuilder } from './top-analogs-report.builder.js'
import type { OnboardingFunnelReportBuilder } from './onboarding-funnel-report.builder.js'

function harness() {
  const topAnalogs = { build: vi.fn().mockResolvedValue({ rows: [], columns: [] }) }
  const onboardingFunnel = { build: vi.fn().mockResolvedValue({ rows: [], columns: [] }) }
  const registry = new RegistryReportExportDataBuilder(
    topAnalogs as unknown as TopAnalogsReportBuilder,
    onboardingFunnel as unknown as OnboardingFunnelReportBuilder,
  )
  return { registry, topAnalogs, onboardingFunnel }
}

describe('RegistryReportExportDataBuilder', () => {
  it('top-analogs и onboarding-funnel уходят в свои построители с params', async () => {
    const { registry, topAnalogs, onboardingFunnel } = harness()
    await registry.build('top-analogs', { a: 1 })
    await registry.build('onboarding-funnel', { b: 2 })
    expect(topAnalogs.build).toHaveBeenCalledWith({ a: 1 })
    expect(onboardingFunnel.build).toHaveBeenCalledWith({ b: 2 })
  })

  it('неизвестный тип → UnsupportedReportTypeError с именем типа и списком доступных', async () => {
    const { registry } = harness()
    const promise = registry.build('pharmacy-sales', {})
    await expect(promise).rejects.toThrow(UnsupportedReportTypeError)
    await expect(promise).rejects.toThrow(/pharmacy-sales.*не поддерживается.*top-analogs, onboarding-funnel/)
  })
})
