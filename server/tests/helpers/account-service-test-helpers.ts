import { AccountService } from '../../services/account-service.js'
import type { AccountRepository } from '../../db/repositories/account-repository.js'
import type { ProviderRegistry } from '../../providers/provider-types.js'

export function createTestAccountService(accountRepository: AccountRepository) {
  const providers: ProviderRegistry = {
    gmail: {
      async startOAuth({ state }) {
        return {
          authorizationUrl: `https://accounts.google.com/o/oauth2/v2/auth?state=${state}`,
          state,
        }
      },
      async completeOAuth() {
        return {
          address: 'gmail@example.com',
          displayName: 'Gmail Test',
          credentials: {
            accessToken: 'test-access-token',
          },
        }
      },
      async syncInbox() {
        return {
          messages: [],
          syncedAt: new Date('2026-04-08T00:00:00.000Z').toISOString(),
        }
      },
      async sendCompose() {},
      async sendReply() {},
      async markThreadRead() {},
      async archiveThread() {},
      async deleteThread() {},
      async downloadAttachment() {
        return {
          fileName: 'noop.txt',
          mimeType: 'text/plain',
          content: Buffer.from('', 'utf8'),
        }
      },
      async disconnect() {},
    },
    yahoo: {
      async startOAuth({ state }) {
        return {
          authorizationUrl: `https://api.login.yahoo.com/oauth2/request_auth?state=${state}`,
          state,
        }
      },
      async completeOAuth() {
        return {
          address: 'yahoo-oauth@example.com',
          displayName: 'Yahoo OAuth Test',
          credentials: {
            accessToken: 'yahoo-access-token',
            refreshToken: 'yahoo-refresh-token',
          },
        }
      },
      async connect({ address, appPassword, displayName }) {
        return {
          address,
          displayName: displayName ?? address,
          credentials: {
            appPassword,
          },
        }
      },
      async syncInbox() {
        return {
          messages: [],
          syncedAt: new Date('2026-04-08T00:00:00.000Z').toISOString(),
        }
      },
      async sendCompose() {},
      async sendReply() {},
      async markThreadRead() {},
      async archiveThread() {},
      async deleteThread() {},
      async downloadAttachment() {
        return {
          fileName: 'noop.txt',
          mimeType: 'text/plain',
          content: Buffer.from('', 'utf8'),
        }
      },
      async disconnect() {},
    },
  }

  return new AccountService({
    accountRepository,
    providers,
    gmailRedirectUri: 'http://localhost:4310/api/accounts/gmail/callback',
    yahooRedirectUri: 'http://localhost:4310/api/accounts/yahoo/callback',
    stateGenerator: () => 'test-state',
  })
}
