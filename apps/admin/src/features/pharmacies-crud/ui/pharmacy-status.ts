import type { BadgeTone } from '@dorutj/ui'

export const PHARMACY_STATUS_VALUES = [
  'draft',
  'pending_review',
  'changes_requested',
  'approved',
  'active',
  'rejected',
  'suspended',
  'terminated',
] as const

export type PharmacyStatus = (typeof PHARMACY_STATUS_VALUES)[number]

const STATUS_TONE: Readonly<Record<PharmacyStatus, BadgeTone>> = {
  draft: 'neutral',
  pending_review: 'warning',
  changes_requested: 'warning',
  approved: 'success',
  active: 'success',
  rejected: 'danger',
  suspended: 'danger',
  terminated: 'danger',
}

export function isKnownPharmacyStatus(status: string): status is PharmacyStatus {
  return (PHARMACY_STATUS_VALUES as readonly string[]).includes(status)
}

export function pharmacyStatusTone(status: string): BadgeTone {
  return isKnownPharmacyStatus(status) ? STATUS_TONE[status] : 'neutral'
}
