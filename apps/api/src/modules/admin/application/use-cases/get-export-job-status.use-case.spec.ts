import { describe, expect, it, vi } from 'vitest'
import { NotFoundError } from '@dorutj/contracts'
import type { ExportJobsRepositoryPort, ExportJobView } from '../ports/report-export.port.js'
import { GetExportJobStatusUseCase } from './get-export-job-status.use-case.js'

function buildHarness(findByIdResult: ExportJobView | null) {
  const jobsRepository: ExportJobsRepositoryPort = {
    create: vi.fn(),
    findById: vi.fn().mockResolvedValue(findByIdResult),
  }
  return { useCase: new GetExportJobStatusUseCase(jobsRepository), jobsRepository }
}

describe('GetExportJobStatusUseCase', () => {
  it('джоба найдена → возвращает view как есть', async () => {
    const view: ExportJobView = {
      id: 'job-1',
      status: 'ready',
      downloadUrl: 'file:///tmp/x.csv',
      requestedBy: 'user-1',
    }
    const { useCase } = buildHarness(view)

    await expect(useCase.execute({ exportJobId: 'job-1', actorUserId: 'user-1' })).resolves.toEqual(view)
  })

  it.each(['user-2', null])(
    'джобу запросил не этот пользователь (%s) → NotFoundError, существование не раскрываем',
    async (requestedBy) => {
      const { useCase } = buildHarness({
        id: 'job-1',
        status: 'ready',
        downloadUrl: 'file:///tmp/x.csv',
        requestedBy,
      })

      await expect(useCase.execute({ exportJobId: 'job-1', actorUserId: 'user-1' })).rejects.toThrow(
        NotFoundError,
      )
    },
  )

  it('джоба не найдена → NotFoundError (AC4)', async () => {
    const { useCase } = buildHarness(null)

    await expect(useCase.execute({ exportJobId: 'missing', actorUserId: 'user-1' })).rejects.toThrow(
      NotFoundError,
    )
  })
})
