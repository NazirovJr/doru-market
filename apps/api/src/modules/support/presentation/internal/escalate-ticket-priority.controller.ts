/**
 * `EscalateTicketPriorityController` — `POST /api/v1/internal/support-tickets/:id/escalate-priority`, единственный
 * HTTP-вход `EscalateTicketPriorityUseCase`.
 *
 * Мост между процессами (как `SystemCancelOrderController`): `apps/worker` не импортирует `apps/api/src/modules/support`
 * (`02` §1.1), сам находит просроченные тикеты SQL-сканом (`SupportSlaMonitorJob`) и вызывает этот эндпоинт под
 * `SupportInternalServiceGuard` (секрет `INTERNAL_API_KEY`); браузеры и мобильные клиенты его не видят.
 * Тело пустое (`ticketId` — из пути): `tenantId` use case читает из тикета сам. Вызывает use case через `SupportFacade`
 * (`SUPPORT_FACADE`), единая точка входа. `TicketNotFoundError` (`NotFoundError` из `@dorutj/contracts`, `TICKET_NOT_FOUND`)
 * пробрасывается в `AllExceptionsFilter` — это закрывает гонку «тикет удалён между сканом воркера и вызовом» (C12).
 */
import { Controller, HttpCode, HttpStatus, Inject, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common'
import { ok, type SuccessEnvelope } from '@dorutj/contracts'
import { SUPPORT_FACADE, type SupportFacade, type EscalateTicketPriorityFacadeResult } from '@/modules/support/index.js'
import { SupportInternalServiceGuard } from './support-internal-service.guard.js'

const ID_PARSE_UUID = new ParseUUIDPipe({ version: '4' })

@Controller({ path: 'internal/support-tickets', version: '1' })
@UseGuards(SupportInternalServiceGuard)
export class EscalateTicketPriorityController {
  public constructor(@Inject(SUPPORT_FACADE) private readonly supportFacade: SupportFacade) {}

  @Post(':id/escalate-priority')
  @HttpCode(HttpStatus.OK)
  public async escalate(
    @Param('id', ID_PARSE_UUID) ticketId: string,
  ): Promise<SuccessEnvelope<EscalateTicketPriorityFacadeResult>> {
    const result = await this.supportFacade.escalateTicketPriority(ticketId)
    return ok(result)
  }
}
