import type postgres from 'postgres'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closePrivateDatabase, getFoundationDatabase } from '../server/utils/private-database'

const { postgresMock } = vi.hoisted(() => ({ postgresMock: vi.fn() }))

vi.mock('postgres', () => ({
  default: postgresMock,
  PostgresError: class extends Error {}
}))

describe('private database connection', () => {
  const database = { end: vi.fn().mockResolvedValue(undefined) } as unknown as ReturnType<
    typeof postgres
  >

  beforeEach(() => {
    vi.stubEnv('NUXT_PRIVATE_DATABASE_URL', 'postgres://test@localhost/postgres')
    postgresMock.mockReturnValue(database)
  })

  afterEach(async () => {
    await closePrivateDatabase()
    vi.unstubAllEnvs()
    vi.clearAllMocks()
  })

  it('bounds queries and disables unsafe pool pipelining', () => {
    getFoundationDatabase()

    expect(postgresMock).toHaveBeenCalledWith(
      'postgres://test@localhost/postgres',
      expect.objectContaining({ max_pipeline: 1, query_timeout: 10 })
    )
  })
})
