// Диспетчер по reportType: только типы, которые реально вызывает apps/admin (`top-analogs`, `onboarding-funnel`); остальные — UnsupportedReportTypeError.
import { Inject, Injectable } from '@nestjs/common'
import type { ReportExportDataBuilderPort, ReportExportDataset } from './report-export-data-builder.port.js'
import { OnboardingFunnelReportBuilder, ONBOARDING_FUNNEL_REPORT_TYPE } from './onboarding-funnel-report.builder.js'
import { TopAnalogsReportBuilder, TOP_ANALOGS_REPORT_TYPE } from './top-analogs-report.builder.js'

export class UnsupportedReportTypeError extends Error {
  constructor(reportType: string, supported: readonly string[]) {
    super(`report-export: тип отчёта "${reportType}" не поддерживается (доступны: ${supported.join(', ')})`)
    this.name = 'UnsupportedReportTypeError'
  }
}

type Builder = (params: Readonly<Record<string, unknown>>) => Promise<ReportExportDataset>

@Injectable()
export class RegistryReportExportDataBuilder implements ReportExportDataBuilderPort {
  private readonly builders: ReadonlyMap<string, Builder>

  public constructor(
    @Inject(TopAnalogsReportBuilder) topAnalogs: TopAnalogsReportBuilder,
    @Inject(OnboardingFunnelReportBuilder) onboardingFunnel: OnboardingFunnelReportBuilder,
  ) {
    this.builders = new Map<string, Builder>([
      [TOP_ANALOGS_REPORT_TYPE, (params) => topAnalogs.build(params)],
      [ONBOARDING_FUNNEL_REPORT_TYPE, (params) => onboardingFunnel.build(params)],
    ])
  }

  public build(reportType: string, params: Readonly<Record<string, unknown>>): Promise<ReportExportDataset> {
    const builder = this.builders.get(reportType)
    if (builder === undefined) {
      return Promise.reject(new UnsupportedReportTypeError(reportType, [...this.builders.keys()]))
    }
    return builder(params)
  }
}
