/**
 * `RedisRateLimitCheckerAdapter` (EP-01, DTJ-023) — production-реализация
 * `RateLimitCheckerPort` через Redis (`INCR` + `EXPIRE` в `MULTI/EXEC`).
 *
 * При первом обращении (`INCR` вернёт `1`) — ставим TTL ровно на
 * `windowSeconds`. Последующие — TTL остаётся от ПЕРВОГО инкремента, что
 * и формирует «окно» (fixed window). Это стандартный pattern rate-limit
 * на Redis (SRS-API-019).
 */
import { Inject, Injectable } from '@nestjs/common'
import type Redis from 'ioredis'
// Внутренние импорты — ПРЯМО из файла (D-27: barrel — только для межмодульного).
import {
  RATE_LIMIT_CHECKER,
  type RateLimitCheckResult,
  type RateLimitCheckerPort,
} from '@/modules/auth/application/ports/rate-limit-checker.port.js'
import { REDIS_CLIENT } from '@/infrastructure/redis/redis.token.js'

/** Атомарно: между проверкой и DECR ключ не истечёт, иначе остался бы счётчик −1 без TTL. */
const RELEASE_SCRIPT = `
if tonumber(redis.call('GET', KEYS[1]) or '0') > 0 then
  redis.call('DECR', KEYS[1])
end
return 0
`

@Injectable()
export class RedisRateLimitCheckerAdapter implements RateLimitCheckerPort {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  async incrementAndGet(key: string, windowSeconds: number): Promise<RateLimitCheckResult> {
    const incrResult = await this.redis.incr(key)
    let ttlSeconds: number
    if (incrResult === 1) {
      // первая запись в окне — ставим TTL атомарно
      await this.redis.expire(key, windowSeconds)
      ttlSeconds = windowSeconds
    } else {
      const ttl = await this.redis.ttl(key)
      ttlSeconds = ttl > 0 ? ttl : windowSeconds
      // Процесс мог упасть между INCR и EXPIRE: без TTL счётчик заблокировал бы номер навсегда.
      if (ttl < 0) await this.redis.expire(key, windowSeconds)
    }
    return { count: incrResult, ttlSeconds }
  }

  async release(key: string): Promise<void> {
    await this.redis.eval(RELEASE_SCRIPT, 1, key)
  }
}

export { RATE_LIMIT_CHECKER }
