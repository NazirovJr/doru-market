import 'reflect-metadata'
import { Test } from '@nestjs/testing'
import { describe, expect, it } from 'vitest'
import { InventorySyncFailedJobHandler } from './inventory-sync-failed.handler.js'
import {
  INVENTORY_OUTBOX_PORT,
  INVENTORY_SYNC_BATCH_REPOSITORY_PORT,
  InMemoryInventoryOutbox,
  InMemoryInventorySyncBatchRepository,
  LOGGER,
} from './in-memory-failed-ports.js'

describe('InventorySyncFailedJobHandler — DI', () => {
  it('Nest внедряет порты по токенам: обработчик не падает на undefined-зависимостях', async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        { provide: INVENTORY_SYNC_BATCH_REPOSITORY_PORT, useClass: InMemoryInventorySyncBatchRepository },
        { provide: INVENTORY_OUTBOX_PORT, useClass: InMemoryInventoryOutbox },
        {
          provide: LOGGER,
          useValue: { info: () => undefined, warn: () => undefined, error: () => undefined },
        },
        InventorySyncFailedJobHandler,
      ],
    }).compile()

    const handler = moduleRef.get(InventorySyncFailedJobHandler)
    const result = await handler.handle({
      jobId: 'job-1',
      data: { batchId: 'missing-batch' },
      attemptsMade: 3,
      opts: { attempts: 3 },
      failedReason: 'boom',
      stacktrace: [],
    })

    expect(result).toBeDefined()
  })
})
