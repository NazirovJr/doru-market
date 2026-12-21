/**
 * `ApplicationTokenPort` — токен владельца заявки. Заявитель ещё не пользователь, поэтому право менять заявку
 * доказывает токеном, который получил при её создании или после подтверждения контактного телефона по OTP.
 */
export const APPLICATION_TOKEN = Symbol.for('@dorutj/onboarding/application-token')

export interface ApplicationTokenSubject {
  readonly chainId: string
  /** Смена контактного телефона заявки обесценивает ранее выданные токены. */
  readonly contactPhone: string
}

export interface ApplicationTokenPort {
  issue(subject: ApplicationTokenSubject): string
  /** `false` — токен чужой, подделан или истёк. */
  verify(subject: ApplicationTokenSubject, token: string): boolean
}
