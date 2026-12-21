import { describe, expect, it } from 'vitest'
import { parseCoordinates } from './delivery-point'

describe('parseCoordinates', () => {
  it.each(['40.2833, 69.6222', '40.2833,69.6222', '40.2833 69.6222', ' 40.2833;  69.6222 '])(
    'разбирает «%s»',
    (raw) => {
      expect(parseCoordinates(raw)).toEqual({ latitude: 40.2833, longitude: 69.6222 })
    },
  )

  it.each([
    ['перепутанный порядок', '69.6222, 40.2833'],
    ['точка вне Таджикистана', '55.7558, 37.6173'],
    ['одно число', '40.2833'],
    ['текст', 'ул. Рудаки, 12'],
    ['пусто', ''],
  ])('%s — null', (_name, raw) => {
    expect(parseCoordinates(raw)).toBeNull()
  })
})
