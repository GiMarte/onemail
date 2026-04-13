import { randomUUID } from 'node:crypto'

import type { ConnectedAccountSummary } from '../../shared/mail.js'
import {
  AccountRepository,
  type StoredAccount,
} from '../db/repositories/account-repository.js'
import type { ProviderRegistry } from '../providers/provider-types.js'

interface AccountServiceOptions {
  accountRepository: AccountRepository
  providers: ProviderRegistry
  gmailRedirectUri: string
  yahooRedirectUri: string
  stateGenerator?: () => string
}

interface YahooConnectInput {
  address: string
  appPassword: string
  displayName?: string
}

interface GmailCallbackInput {
  code: string
  state: string
}

interface YahooCallbackInput {
  code: string
  state: string
}

function buildAccountId(provider: StoredAccount['provider'], address: string) {
  return `${provider}:${address.trim().toLowerCase()}`
}

function toSummary(account: StoredAccount): ConnectedAccountSummary {
  return {
    id: account.id,
    provider: account.provider,
    address: account.address,
    displayName: account.displayName,
    status: account.status,
    lastSyncAt: account.lastSyncAt,
  }
}

export class AccountService {
  private readonly options: AccountServiceOptions
  private readonly pendingGmailStates = new Set<string>()
  private readonly pendingYahooStates = new Set<string>()
  private readonly stateGenerator: () => string

  constructor(options: AccountServiceOptions) {
    this.options = options
    this.stateGenerator = options.stateGenerator ?? randomUUID
  }

  listAccounts() {
    return this.options.accountRepository.list().map(toSummary)
  }

  async startGmailOAuth() {
    const state = this.stateGenerator()

    this.pendingGmailStates.add(state)

    return this.options.providers.gmail.startOAuth({
      redirectUri: this.options.gmailRedirectUri,
      state,
    })
  }

  async startYahooOAuth() {
    const state = this.stateGenerator()

    this.pendingYahooStates.add(state)

    return this.options.providers.yahoo.startOAuth({
      redirectUri: this.options.yahooRedirectUri,
      state,
    })
  }

  async completeGmailOAuth(input: GmailCallbackInput) {
    if (!this.pendingGmailStates.has(input.state)) {
      throw new Error('Invalid Gmail OAuth state')
    }

    this.pendingGmailStates.delete(input.state)

    const connectedAccount = await this.options.providers.gmail.completeOAuth({
      code: input.code,
      redirectUri: this.options.gmailRedirectUri,
    })

    const account: StoredAccount = {
      id: buildAccountId('gmail', connectedAccount.address),
      provider: 'gmail',
      address: connectedAccount.address,
      displayName: connectedAccount.displayName,
      status: 'connected',
      authType: 'oauth',
      credentials: connectedAccount.credentials,
      lastSyncAt: null,
    }

    this.options.accountRepository.save(account)

    return toSummary(account)
  }

  async connectYahoo(input: YahooConnectInput) {
    const connectedAccount = await this.options.providers.yahoo.connect(input)

    const account: StoredAccount = {
      id: buildAccountId('yahoo', connectedAccount.address),
      provider: 'yahoo',
      address: connectedAccount.address,
      displayName: connectedAccount.displayName,
      status: 'connected',
      authType: 'app_password',
      credentials: connectedAccount.credentials,
      lastSyncAt: null,
    }

    this.options.accountRepository.save(account)

    return toSummary(account)
  }

  async completeYahooOAuth(input: YahooCallbackInput) {
    if (!this.pendingYahooStates.has(input.state)) {
      throw new Error('Invalid Yahoo OAuth state')
    }

    this.pendingYahooStates.delete(input.state)

    const connectedAccount = await this.options.providers.yahoo.completeOAuth({
      code: input.code,
      redirectUri: this.options.yahooRedirectUri,
    })

    const account: StoredAccount = {
      id: buildAccountId('yahoo', connectedAccount.address),
      provider: 'yahoo',
      address: connectedAccount.address,
      displayName: connectedAccount.displayName,
      status: 'connected',
      authType: 'oauth',
      credentials: connectedAccount.credentials,
      lastSyncAt: null,
    }

    this.options.accountRepository.save(account)

    return toSummary(account)
  }

  async disconnectAccount(accountId: string) {
    const account = this.options.accountRepository.getById(accountId)

    if (!account) {
      return false
    }

    try {
      if (account.provider === 'gmail') {
        await this.options.providers.gmail.disconnect(account)
      } else {
        await this.options.providers.yahoo.disconnect(account)
      }
    } catch {
      // Local disconnect must still succeed even if provider-side revocation fails.
    }

    this.options.accountRepository.remove(accountId)
    return true
  }
}
