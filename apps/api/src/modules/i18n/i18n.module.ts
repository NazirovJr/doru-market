import { Module } from '@nestjs/common'
import { GetI18nDictionaryUseCase } from './application/get-i18n-dictionary.use-case.js'
import { I18nController } from './presentation/i18n.controller.js'

/** DTJ-437 (SRS-API-058): публичная раздача словарей packages/i18n. */
@Module({
  controllers: [I18nController],
  providers: [GetI18nDictionaryUseCase],
})
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- NestJS-модуль: пустое тело класса — его контракт, вся конфигурация в декораторе @Module(...) выше.
export class I18nModule {}
