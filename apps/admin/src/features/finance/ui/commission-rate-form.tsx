import { useState, type ChangeEvent, type ReactElement, type SyntheticEvent } from 'react'
import type { TranslateFunction } from '@dorutj/i18n'
import {
  COMMISSION_CATEGORY_VALUES,
  type CommissionCategoryValue,
  type CommissionRateDto,
  type UpsertCommissionRateDto,
} from '@dorutj/contracts'
import { Button, Input, Select, type SelectOption } from '@dorutj/ui'

export const BPS_PER_PERCENT = 100

function percentDraftToRateBps(percentDraft: string): number | null {
  const percent = Number(percentDraft)
  if (!Number.isFinite(percent) || percent < 0) {
    return null
  }
  return Math.round(percent * BPS_PER_PERCENT)
}

interface FormDraft {
  readonly category: CommissionCategoryValue
  readonly rateBps: number
  readonly tenantId: string
  readonly chainId: string
  readonly effectiveFrom: string
  readonly effectiveTo: string
}

interface FormInitialValues {
  readonly category: CommissionCategoryValue
  readonly tenantId: string
  readonly chainId: string
  readonly percentDraft: string
  readonly effectiveFrom: string
  readonly effectiveTo: string
}

const DEFAULT_FORM_VALUES: FormInitialValues = {
  category: 'rx',
  tenantId: '',
  chainId: '',
  percentDraft: '',
  effectiveFrom: '',
  effectiveTo: '',
}

function resolveInitialFormValues(initial: CommissionRateDto | null): FormInitialValues {
  if (initial === null) {
    return DEFAULT_FORM_VALUES
  }
  return {
    category: initial.category ?? DEFAULT_FORM_VALUES.category,
    tenantId: initial.tenantId ?? DEFAULT_FORM_VALUES.tenantId,
    chainId: initial.chainId ?? DEFAULT_FORM_VALUES.chainId,
    percentDraft: String(initial.rateBps / BPS_PER_PERCENT),
    effectiveFrom: initial.effectiveFrom,
    effectiveTo: initial.effectiveTo ?? DEFAULT_FORM_VALUES.effectiveTo,
  }
}

function buildUpsertBody(draft: FormDraft): UpsertCommissionRateDto {
  return {
    category: draft.category,
    rateBps: draft.rateBps,
    effectiveFrom: draft.effectiveFrom,
    ...(draft.tenantId.trim() !== '' && { tenantId: draft.tenantId.trim() }),
    ...(draft.chainId.trim() !== '' && { chainId: draft.chainId.trim() }),
    ...(draft.effectiveTo.trim() !== '' && { effectiveTo: draft.effectiveTo.trim() }),
  }
}

export function categoryOptions(t: TranslateFunction): readonly SelectOption[] {
  return COMMISSION_CATEGORY_VALUES.map((value) => ({
    value,
    label: t(`admin.finance.commission_rates.category.${value}`),
  }))
}

export interface CommissionRateFormProps {
  readonly initial: CommissionRateDto | null
  readonly onSubmit: (body: UpsertCommissionRateDto) => void
  readonly onCancel: () => void
  readonly t: TranslateFunction
}

export const CommissionRateForm = ({
  initial,
  onSubmit,
  onCancel,
  t,
}: CommissionRateFormProps): ReactElement => {
  const initialValues = resolveInitialFormValues(initial)
  const [category, setCategory] = useState<CommissionCategoryValue>(initialValues.category)
  const [tenantId, setTenantId] = useState(initialValues.tenantId)
  const [chainId, setChainId] = useState(initialValues.chainId)
  const [percentDraft, setPercentDraft] = useState(initialValues.percentDraft)
  const [effectiveFrom, setEffectiveFrom] = useState(initialValues.effectiveFrom)
  const [effectiveTo, setEffectiveTo] = useState(initialValues.effectiveTo)
  const [rateError, setRateError] = useState<string | undefined>(undefined)

  function handleSubmit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault()
    const rateBps = percentDraftToRateBps(percentDraft)
    if (rateBps === null) {
      setRateError(t('admin.finance.commission_rates.form.rate_invalid'))
      return
    }
    onSubmit(buildUpsertBody({ category, rateBps, tenantId, chainId, effectiveFrom, effectiveTo }))
  }

  return (
    <form
      onSubmit={handleSubmit}
      data-testid="commission-rate-form"
      className="flex max-w-xl flex-col gap-4 rounded-card border border-line bg-surface p-5"
    >
      {/* Критерий приёмки 1 — предупреждение видно БЕЗ дополнительного действия, статичный текст, не тултип/модалка. */}
      <p
        role="note"
        className="rounded-card border border-warning-border bg-warning-bg px-4 py-3 text-sm text-warning-text"
        data-testid="commission-rate-not-retroactive-warning"
      >
        {t('admin.finance.commission_rate_not_retroactive_warning')}
      </p>

      <Select
        label={t('admin.finance.commission_rates.form.category_label')}
        value={category}
        onChange={(value) => {
          setCategory(value as CommissionCategoryValue)
        }}
        options={categoryOptions(t)}
      />
      <Input
        label={t('admin.finance.commission_rates.form.tenant_id_label')}
        value={tenantId}
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          setTenantId(e.target.value)
        }}
      />
      <Input
        label={t('admin.finance.commission_rates.form.chain_id_label')}
        value={chainId}
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          setChainId(e.target.value)
        }}
      />
      <Input
        label={t('admin.finance.commission_rates.form.rate_label')}
        type="number"
        step="0.01"
        min={0}
        max={100}
        value={percentDraft}
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          setPercentDraft(e.target.value)
          setRateError(undefined)
        }}
        required
        {...(rateError !== undefined && { error: rateError })}
      />
      <Input
        label={t('admin.finance.commission_rates.form.effective_from_label')}
        type="date"
        value={effectiveFrom}
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          setEffectiveFrom(e.target.value)
        }}
        required
      />
      <Input
        label={t('admin.finance.commission_rates.form.effective_to_label')}
        type="date"
        value={effectiveTo}
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          setEffectiveTo(e.target.value)
        }}
      />

      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" size="md">
          {t('admin.finance.commission_rates.form.submit')}
        </Button>
        <Button type="button" variant="ghost" size="md" onClick={onCancel}>
          {t('admin.finance.commission_rates.form.cancel')}
        </Button>
      </div>
    </form>
  )
}
