import type { GeoCoords } from './geo-store'

// Точное положение для адреса доставки. Поиск берёт округлённое до ~100 м и до 5 минут старое
// (`geo-store.ts`) — курьеру такая точка не годится, поэтому запрос отдельный и в стор не попадает.

const TIMEOUT_MS = 15_000
const PERMISSION_DENIED = 1

export type PreciseLocation =
  | { readonly ok: true; readonly coords: GeoCoords }
  | { readonly ok: false; readonly reason: 'denied' | 'unavailable' }

export function locatePrecisely(): Promise<PreciseLocation> {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return Promise.resolve({ ok: false, reason: 'unavailable' })
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        resolve({ ok: true, coords: { lat: coords.latitude, lon: coords.longitude } })
      },
      (error) => {
        resolve({ ok: false, reason: error.code === PERMISSION_DENIED ? 'denied' : 'unavailable' })
      },
      { enableHighAccuracy: true, timeout: TIMEOUT_MS, maximumAge: 0 },
    )
  })
}
