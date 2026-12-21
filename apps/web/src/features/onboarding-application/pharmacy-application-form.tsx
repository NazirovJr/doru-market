/**
 * `PharmacyApplicationForm` (DTJ-076, DTJ-436) — заявка аптеки/сети: юрлицо + точка одной формой.
 * Поля — компоненты `@dorutj/ui`, строки — i18n (значения полей переживают смену локали: состояние
 * формы не зависит от языка). Клиентская валидация зеркалит zod-схемы контрактов; сервер получает
 * цепочку «сеть → аптека → отправка на рассмотрение».
 */
import { useCallback, useRef, useState, type ReactElement, type SyntheticEvent } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '@dorutj/ui'
import { useT, type TranslateFunction } from '@dorutj/i18n'
import { useLocale } from '@/shared/config/locale-provider'
import {
  EMPTY_PROGRESS,
  submitApplication,
  type SubmissionProgress,
  type SubmitResult,
} from './api/submit-application'
import {
  INITIAL_APPLICATION_STATE,
  validateApplication,
  type ApplicationField,
  type ApplicationFormErrors,
  type ApplicationFormState,
} from './model/application-form.model'
import { FieldGroup, LEGAL_FIELDS, PHARMACY_FIELDS } from './ui/application-fields'

const P = 'web.pharmacy_application.'

const SuccessPanel = ({
  id,
  t,
  onHome,
}: {
  readonly id: string
  readonly t: TranslateFunction
  readonly onHome: () => void
}): ReactElement => (
  <section
    className="mx-auto flex w-full max-w-xl flex-col items-start gap-3 py-6"
    data-testid="pharmacy-application-success"
    role="status"
  >
    <h1 className="text-2xl font-semibold text-ink">{t(`${P}success.title`)}</h1>
    <p className="text-base text-ink-muted">{t(`${P}success.description`)}</p>
    <p className="text-sm text-ink-muted">{t(`${P}success.reference`, { id })}</p>
    <Button onClick={onHome}>{t(`${P}success.cta`)}</Button>
  </section>
)

function resolveSubmitErrorKey(result: Extract<SubmitResult, { kind: 'error' }>): string {
  return result.stage === 'submit' ? `${P}error.partial` : `${P}error.submit`
}

interface FormController {
  readonly state: ApplicationFormState
  readonly errors: ApplicationFormErrors
  readonly submitting: boolean
  readonly errorKey: string | null
  readonly successId: string | null
  readonly update: (field: ApplicationField, value: string) => void
  readonly submit: (event: SyntheticEvent<HTMLFormElement>) => void
}

function useApplicationForm(): FormController {
  const [state, setState] = useState<ApplicationFormState>(INITIAL_APPLICATION_STATE)
  const [errors, setErrors] = useState<ApplicationFormErrors>({})
  const [submitting, setSubmitting] = useState(false)
  const [errorKey, setErrorKey] = useState<string | null>(null)
  const [successId, setSuccessId] = useState<string | null>(null)
  const progress = useRef<SubmissionProgress>(EMPTY_PROGRESS)

  const update = useCallback((field: ApplicationField, value: string): void => {
    setState((prev) => ({ ...prev, [field]: value }))
    setErrors((prev) => ({ ...prev, [field]: undefined }))
  }, [])

  const submit = useCallback(
    (event: SyntheticEvent<HTMLFormElement>): void => {
      event.preventDefault()
      if (submitting) {
        return
      }
      const found = validateApplication(state)
      setErrors(found)
      if (Object.keys(found).length > 0) {
        setErrorKey(`${P}error.summary`)
        return
      }
      setErrorKey(null)
      setSubmitting(true)
      submitApplication(state, progress.current, {
        onChainCreated: (chain) => {
          progress.current = { ...progress.current, chain }
        },
        onPharmacyCreated: (pharmacyId) => {
          progress.current = { ...progress.current, pharmacyId }
        },
      })
        .then((result) => {
          if (result.kind === 'ok') {
            setSuccessId(result.pharmacyId)
          } else {
            setErrorKey(resolveSubmitErrorKey(result))
          }
        })
        .catch(() => {
          setErrorKey(`${P}error.submit`)
        })
        .finally(() => {
          setSubmitting(false)
        })
    },
    [state, submitting],
  )

  return { state, errors, submitting, errorKey, successId, update, submit }
}

export const PharmacyApplicationForm = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const navigate = useNavigate()
  const form = useApplicationForm()

  if (form.successId !== null) {
    return (
      <SuccessPanel
        id={form.successId}
        t={t}
        onHome={() => {
          void navigate('/')
        }}
      />
    )
  }

  const groupProps = {
    state: form.state,
    errors: form.errors,
    disabled: form.submitting,
    t,
    onChange: form.update,
  }
  return (
    <form
      noValidate
      onSubmit={form.submit}
      className="mx-auto flex w-full max-w-xl flex-col gap-5 py-4"
      data-testid="pharmacy-application-form"
    >
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold text-ink">{t(`${P}title`)}</h1>
        <p className="text-sm text-ink-muted">{t(`${P}subtitle`)}</p>
      </div>
      <FieldGroup titleKey={`${P}section.legal`} fields={LEGAL_FIELDS} {...groupProps} />
      <FieldGroup titleKey={`${P}section.pharmacy`} fields={PHARMACY_FIELDS} {...groupProps} />
      {form.errorKey === null ? null : (
        <p role="alert" data-testid="pharmacy-application-error" className="text-sm text-brand-danger">
          {t(form.errorKey)}
        </p>
      )}
      <Button type="submit" loading={form.submitting} data-testid="pharmacy-application-submit" size="lg">
        {form.submitting ? t(`${P}submitting`) : t(`${P}submit`)}
      </Button>
    </form>
  )
}
