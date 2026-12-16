import type { ReactElement } from 'react'
import { useT, type TranslateFunction } from '@dorutj/i18n'
import { Card, ErrorState, Skeleton } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'
import {
  formatIsoDate,
  useLicenseScanBlobUrl,
  usePharmacyVerificationDetail,
  type PharmacyVerificationDetail,
} from './use-pharmacy-verification-detail'

const PDF_CONTENT_TYPE = 'application/pdf'

interface ScanPreviewProps {
  readonly scan: PharmacyVerificationDetail['licenseScan']
  readonly t: TranslateFunction
}

const LicenseScanPreview = ({ scan, t }: ScanPreviewProps): ReactElement => {
  const blob = useLicenseScanBlobUrl(scan)
  const title = t('admin.onboarding_detail.scan_title')
  if (scan === null) {
    return <p className="text-sm text-ink-muted">{t('admin.onboarding_detail.scan_missing')}</p>
  }
  if (blob.failed) {
    return (
      <ErrorState
        t={t}
        variant="inline"
        titleKey="admin.onboarding_detail.error"
        descriptionKey="ux.error.generic_500"
      />
    )
  }
  if (blob.url === null) {
    return (
      <div role="status" aria-busy="true">
        <span className="sr-only">{t('admin.onboarding_detail.loading')}</span>
        <Skeleton variant="card" />
      </div>
    )
  }
  return (
    <div data-testid="onboarding-document-preview">
      {scan.contentType === PDF_CONTENT_TYPE ? (
        <iframe src={blob.url} title={title} className="h-[480px] w-full rounded-sm border border-line" />
      ) : (
        <img src={blob.url} alt={t('admin.onboarding_detail.scan_alt')} className="max-w-full rounded-sm" />
      )}
    </div>
  )
}

export const PharmacyVerificationDetailView = ({ id }: { readonly id: string }): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const detail = usePharmacyVerificationDetail(id)

  if (detail.isError) {
    return (
      <ErrorState
        t={t}
        variant="inline"
        titleKey="admin.onboarding_detail.error"
        descriptionKey="ux.error.generic_500"
        onRetry={() => void detail.refetch()}
      />
    )
  }
  if (detail.data === undefined) {
    return (
      <div role="status" aria-busy="true">
        <span className="sr-only">{t('admin.onboarding_detail.loading')}</span>
        <Skeleton variant="card" />
      </div>
    )
  }
  const data = detail.data
  const fields: readonly (readonly [string, string])[] = [
    [t('admin.onboarding_detail.name'), data.name],
    [t('admin.onboarding_detail.address'), data.addressText],
    [t('admin.onboarding_detail.phone'), data.phone],
    [t('admin.onboarding_detail.license_number'), data.licenseNumber],
    [t('admin.onboarding_detail.license_expiry'), formatIsoDate(data.licenseExpiryDate)],
    [t('admin.onboarding_detail.pharmacist'), data.pharmacistInChargeName ?? ''],
    [t('admin.onboarding_detail.status'), data.status],
  ]
  return (
    <Card className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">{t('admin.onboarding_detail.section')}</h2>
      <dl className="grid gap-3 sm:grid-cols-2">
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-ink-muted">{label}</dt>
            <dd className="text-sm">{value}</dd>
          </div>
        ))}
      </dl>
      <h2 className="text-lg font-semibold">{t('admin.onboarding_detail.scan_title')}</h2>
      <LicenseScanPreview scan={data.licenseScan} t={t} />
    </Card>
  )
}
