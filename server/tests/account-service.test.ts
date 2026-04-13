import { afterEach, describe, expect, it, vi } from 'vitest'

import { createDatabase } from '../db/database.js'
import { AccountRepository } from '../db/repositories/account-repository.js'
import { AccountService } from '../services/account-service.js'
import type { ProviderRegistry } from '../providers/provider-types.js'

const databases: Array<ReturnType<typeof createDatabase>> = []

afterEach(() => {
  for (const database of databases.splice(0)) {
    database.close()
  }
})

describe('AccountService', () => {
  it('removes a local account even when provider disconnect revocation fails', async () => {
    const database = createDatabase(':memory:')
    const accountRepository = new AccountRepository(database)
    const providers: ProviderRegistry = {
      gmail: {
        startOAuth: vi.fn(),
        completeOAuth: vi.fn(),
        syncInbox: vi.fn(),
        sendCompose: vi.fn(),
        sendReply: vi.fn(),
        markThreadRead: vi.fn(),
        archiveThread: vi.fn(),
        deleteThread: vi.fn(),
        downloadAttachment: vi.fn(),
        disconnect: vi.fn().mockRejectedValue(new Error('revoke failed')),
      },
      yahoo: {
        startOAuth: vi.fn(),
        completeOAuth: vi.fn(),
        connect: vi.fn(),
        syncInbox: vi.fn(),
        sendCompose: vi.fn(),
        sendReply: vi.fn(),
        markThreadRead: vi.fn(),
        archiveThread: vi.fn(),
        deleteThread: vi.fn(),
        downloadAttachment: vi.fn(),
        disconnect: vi.fn(),
      },
    }
    const accountService = new AccountService({
      accountRepository,
      providers,
      gmailRedirectUri: 'http://localhost:4310/api/accounts/gmail/callback',
      yahooRedirectUri: 'http://localhost:4310/api/accounts/yahoo/callback',
    })

    databases.push(database)

    accountRepository.save({
      id: 'gmail:owner@gmail.com',
      provider: 'gmail',
      address: 'owner@gmail.com',
      displayName: 'Owner Gmail',
      status: 'connected',
      authType: 'oauth',
      credentials: {
        accessToken: 'token',
      },
      lastSyncAt: null,
    })

    const disconnected = await accountService.disconnectAccount('gmail:owner@gmail.com')

    expect(disconnected).toBe(true)
    expect(accountRepository.getById('gmail:owner@gmail.com')).toBeNull()
    expect(providers.gmail.disconnect).toHaveBeenCalledTimes(1)
  })
})
