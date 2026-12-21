export interface DeliveryPoint {
  readonly latitude: number
  readonly longitude: number
}

// Границы Таджикистана с запасом. Диапазоны широты и долготы не пересекаются, поэтому проверка ловит
// и перепутанный порядок координат, и заказ родным из-за границы с «моим местоположением».
const LATITUDE_MIN = 36.5
const LATITUDE_MAX = 41.2
const LONGITUDE_MIN = 67.2
const LONGITUDE_MAX = 75.3

const COORDINATES_PATTERN = /^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/

export function isInDeliveryArea({ latitude, longitude }: DeliveryPoint): boolean {
  return (
    latitude >= LATITUDE_MIN &&
    latitude <= LATITUDE_MAX &&
    longitude >= LONGITUDE_MIN &&
    longitude <= LONGITUDE_MAX
  )
}

/** «38.5598, 68.7870» — в таком виде координаты копируются из картографических приложений. */
export function parseCoordinates(raw: string): DeliveryPoint | null {
  const match = COORDINATES_PATTERN.exec(raw)
  if (match === null) {
    return null
  }
  const point = { latitude: Number(match[1]), longitude: Number(match[2]) }
  return isInDeliveryArea(point) ? point : null
}
