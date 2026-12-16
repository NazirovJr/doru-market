import {
  SubmitChainApplicationRequestSchema,
  SubmitPharmacyApplicationRequestSchema,
  type SubmitChainApplicationRequest,
  type SubmitPharmacyApplicationRequest,
} from '@dorutj/contracts'
import { httpRequest } from '@/shared/api/http-client'
import { normalizePhone, type ApplicationFormState } from '../model/application-form.model'

// Координаты точки в форме не вводятся: по умолчанию — центр Душанбе, уточняет модератор при проверке.
const DEFAULT_LATITUDE = 38.5598
const DEFAULT_LONGITUDE = 68.787

export type SubmitStage = 'chain' | 'pharmacy' | 'submit'

export type SubmitResult =
  | { readonly kind: 'ok'; readonly pharmacyId: string }
  | { readonly kind: 'error'; readonly stage: SubmitStage }

type ApiResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false }

async function postJson<T>(path: string, payload: unknown): Promise<ApiResult<T>> {
  const res = await httpRequest(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    return { ok: false }
  }
  const body = (await res.json()) as { data: T }
  return { ok: true, value: body.data }
}

function buildChainPayload(state: ApplicationFormState): SubmitChainApplicationRequest {
  return {
    legalEntityName: state.legalEntityName.trim(),
    tinInn: state.tinInn.trim(),
    directorFullName: state.directorFullName.trim(),
    contactPhone: normalizePhone(state.contactPhone),
    legalAddress: null,
    isWhitelabelRequested: false,
  }
}

function buildPharmacyPayload(state: ApplicationFormState, chainId: string): SubmitPharmacyApplicationRequest {
  return {
    chainId,
    name: state.name.trim(),
    addressText: state.addressText.trim(),
    latitude: DEFAULT_LATITUDE,
    longitude: DEFAULT_LONGITUDE,
    phone: normalizePhone(state.contactPhone),
    isOpen247: false,
    licenseNumber: state.licenseNumber.trim(),
    licenseExpiryDate: state.licenseExpiryDate,
    pharmacistInChargeName: state.pharmacistInChargeName.trim(),
  }
}

/** Уже созданные на сервере сущности: повторная отправка после сбоя не плодит дубликаты. */
export interface SubmissionProgress {
  readonly chainId: string | null
  readonly pharmacyId: string | null
}

export const EMPTY_PROGRESS: SubmissionProgress = { chainId: null, pharmacyId: null }

async function ensureChain(
  state: ApplicationFormState,
  known: string | null,
  remember: (chainId: string) => void,
): Promise<string | null> {
  if (known !== null) {
    return known
  }
  const parsed = SubmitChainApplicationRequestSchema.safeParse(buildChainPayload(state))
  if (!parsed.success) {
    return null
  }
  const chain = await postJson<{ id: string }>('/api/v1/pharmacy-chains', parsed.data)
  if (!chain.ok) {
    return null
  }
  remember(chain.value.id)
  return chain.value.id
}

interface EnsurePharmacyInput {
  readonly state: ApplicationFormState
  readonly chainId: string
  readonly known: string | null
  readonly remember: (pharmacyId: string) => void
}

async function ensurePharmacy({ state, chainId, known, remember }: EnsurePharmacyInput): Promise<string | null> {
  if (known !== null) {
    return known
  }
  const parsed = SubmitPharmacyApplicationRequestSchema.safeParse(buildPharmacyPayload(state, chainId))
  if (!parsed.success) {
    return null
  }
  const pharmacy = await postJson<{ id: string }>('/api/v1/pharmacy-accounts', parsed.data)
  if (!pharmacy.ok) {
    return null
  }
  remember(pharmacy.value.id)
  return pharmacy.value.id
}

export interface SubmitCallbacks {
  readonly onChainCreated: (chainId: string) => void
  readonly onPharmacyCreated: (pharmacyId: string) => void
}

export async function submitApplication(
  state: ApplicationFormState,
  progress: SubmissionProgress,
  callbacks: SubmitCallbacks,
): Promise<SubmitResult> {
  const chainId = await ensureChain(state, progress.chainId, callbacks.onChainCreated)
  if (chainId === null) {
    return { kind: 'error', stage: 'chain' }
  }
  const pharmacyId = await ensurePharmacy({
    state,
    chainId,
    known: progress.pharmacyId,
    remember: callbacks.onPharmacyCreated,
  })
  if (pharmacyId === null) {
    return { kind: 'error', stage: 'pharmacy' }
  }
  const submit = await postJson<unknown>(`/api/v1/pharmacy-accounts/${pharmacyId}/submit`, {})
  return submit.ok ? { kind: 'ok', pharmacyId } : { kind: 'error', stage: 'submit' }
}
