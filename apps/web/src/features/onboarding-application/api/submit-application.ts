import {
  APPLICATION_TOKEN_HEADER,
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

async function postJson<T>(path: string, payload: unknown, applicationToken?: string): Promise<ApiResult<T>> {
  const res = await httpRequest(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(applicationToken === undefined ? {} : { [APPLICATION_TOKEN_HEADER]: applicationToken }),
    },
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

function buildPharmacyPayload(
  state: ApplicationFormState,
  chainId: string,
): SubmitPharmacyApplicationRequest {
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

/** Созданная сеть и токен, которым заявитель доказывает право менять свою заявку. */
export interface CreatedChain {
  readonly id: string
  readonly applicationToken: string
}

/** Уже созданные на сервере сущности: повторная отправка после сбоя не плодит дубликаты. */
export interface SubmissionProgress {
  readonly chain: CreatedChain | null
  readonly pharmacyId: string | null
}

export const EMPTY_PROGRESS: SubmissionProgress = { chain: null, pharmacyId: null }

async function ensureChain(
  state: ApplicationFormState,
  known: CreatedChain | null,
  remember: (chain: CreatedChain) => void,
): Promise<CreatedChain | null> {
  if (known !== null) {
    return known
  }
  const parsed = SubmitChainApplicationRequestSchema.safeParse(buildChainPayload(state))
  if (!parsed.success) {
    return null
  }
  const chain = await postJson<CreatedChain>('/api/v1/pharmacy-chains', parsed.data)
  if (!chain.ok) {
    return null
  }
  remember(chain.value)
  return chain.value
}

interface EnsurePharmacyInput {
  readonly state: ApplicationFormState
  readonly chain: CreatedChain
  readonly known: string | null
  readonly remember: (pharmacyId: string) => void
}

async function ensurePharmacy({
  state,
  chain,
  known,
  remember,
}: EnsurePharmacyInput): Promise<string | null> {
  if (known !== null) {
    return known
  }
  const parsed = SubmitPharmacyApplicationRequestSchema.safeParse(buildPharmacyPayload(state, chain.id))
  if (!parsed.success) {
    return null
  }
  const pharmacy = await postJson<{ id: string }>(
    '/api/v1/pharmacy-accounts',
    parsed.data,
    chain.applicationToken,
  )
  if (!pharmacy.ok) {
    return null
  }
  remember(pharmacy.value.id)
  return pharmacy.value.id
}

export interface SubmitCallbacks {
  readonly onChainCreated: (chain: CreatedChain) => void
  readonly onPharmacyCreated: (pharmacyId: string) => void
}

export async function submitApplication(
  state: ApplicationFormState,
  progress: SubmissionProgress,
  callbacks: SubmitCallbacks,
): Promise<SubmitResult> {
  const chain = await ensureChain(state, progress.chain, callbacks.onChainCreated)
  if (chain === null) {
    return { kind: 'error', stage: 'chain' }
  }
  const pharmacyId = await ensurePharmacy({
    state,
    chain,
    known: progress.pharmacyId,
    remember: callbacks.onPharmacyCreated,
  })
  if (pharmacyId === null) {
    return { kind: 'error', stage: 'pharmacy' }
  }
  const submit = await postJson<unknown>(
    `/api/v1/pharmacy-accounts/${pharmacyId}/submit`,
    {},
    chain.applicationToken,
  )
  return submit.ok ? { kind: 'ok', pharmacyId } : { kind: 'error', stage: 'submit' }
}
