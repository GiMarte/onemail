import request from 'supertest'
import { afterEach, describe, expect, it } from 'vitest'

import { createServerApp } from '../app.js'
import type { ServerConfig } from '../config.js'
import { createDatabase } from '../db/database.js'
import { AccountRepository } from '../db/repositories/account-repository.js'
import { createTestAccountService } from './helpers/account-service-test-helpers.js'

const databases: Array<ReturnType<typeof createDatabase>> = []

afterEach(() => {
  for (const database of databases.splice(0)) {
    database.close()
  }
})

function createTestConfig(overrides: Partial<ServerConfig> = {}): ServerConfig {
  return {
    port: 4310,
    host: '127.0.0.1',
    clientOrigin: 'http://localhost:5173',
    storagePath: ':memory:',
    gmailRedirectUri: 'http://localhost:4310/api/accounts/gmail/callback',
    yahooRedirectUri: 'http://localhost:4310/api/accounts/yahoo/callback',
    ...overrides,
  }
}

describe('account routes', () => {
  it('lists connected accounts from local storage', async () => {
    const database = createDatabase(':memory:')
    const accountRepository = new AccountRepository(database)
    const accountService = createTestAccountService(accountRepository)
    const app = createServerApp({
      config: createTestConfig(),
      accountService,
    })

    databases.push(database)

    await accountService.connectYahoo({
      address: 'owner@yahoo.com',
      appPassword: 'app-password',
    })

    const response = await request(app).get('/api/accounts')

    expect(response.status).toBe(200)
    expect(response.body.accounts).toHaveLength(1)
    expect(response.body.accounts[0].address).toBe('owner@yahoo.com')
  })

  it('starts the gmail oauth flow and returns a redirect url', async () => {
    const database = createDatabase(':memory:')
    const accountRepository = new AccountRepository(database)
    const accountService = createTestAccountService(accountRepository)
    const app = createServerApp({
      config: createTestConfig(),
      accountService,
    })

    databases.push(database)

    const response = await request(app)
      .post('/api/accounts/gmail/start')
      .set('Origin', 'http://localhost:5173')

    expect(response.status).toBe(200)
    expect(response.body.authorizationUrl).toContain('accounts.google.com')
  })

  it('rejects the gmail oauth flow when google credentials are missing locally', async () => {
    const app = createServerApp({
      config: createTestConfig({
        gmailClientId: undefined,
        gmailClientSecret: undefined,
      }),
    })

    const response = await request(app)
      .post('/api/accounts/gmail/start')
      .set('Origin', 'http://localhost:5173')

    expect(response.status).toBe(400)
    expect(response.body.error).toContain('GOOGLE_CLIENT_ID')
    expect(response.body.error).toContain('GOOGLE_CLIENT_SECRET')
  })

  it('rejects the yahoo oauth flow when yahoo credentials are missing locally', async () => {
    const app = createServerApp({
      config: createTestConfig({
        yahooClientId: undefined,
        yahooClientSecret: undefined,
      }),
    })

    const response = await request(app)
      .post('/api/accounts/yahoo/start')
      .set('Origin', 'http://localhost:5173')

    expect(response.status).toBe(400)
    expect(response.body.error).toContain('YAHOO_CLIENT_ID')
    expect(response.body.error).toContain('YAHOO_CLIENT_SECRET')
  })

  it('starts the yahoo oauth flow and returns a redirect url', async () => {
    const database = createDatabase(':memory:')
    const accountRepository = new AccountRepository(database)
    const accountService = createTestAccountService(accountRepository)
    const app = createServerApp({
      config: createTestConfig(),
      accountService,
    })

    databases.push(database)

    const response = await request(app)
      .post('/api/accounts/yahoo/start')
      .set('Origin', 'http://localhost:5173')

    expect(response.status).toBe(200)
    expect(response.body.authorizationUrl).toContain('api.login.yahoo.com')
  })

  it('completes yahoo oauth and redirects back to the client origin', async () => {
    const database = createDatabase(':memory:')
    const accountRepository = new AccountRepository(database)
    const accountService = createTestAccountService(accountRepository)
    const app = createServerApp({
      config: createTestConfig(),
      accountService,
    })

    databases.push(database)

    await request(app)
      .post('/api/accounts/yahoo/start')
      .set('Origin', 'http://localhost:5173')
    const response = await request(app).get(
      '/api/accounts/yahoo/callback?code=test-code&state=test-state',
    )

    expect(response.status).toBe(302)
    expect(response.headers.location).toContain(
      'http://localhost:5173/?yahoo=connected&accountId=',
    )
    expect(accountRepository.list()).toHaveLength(1)
    expect(accountRepository.list()[0]?.authType).toBe('oauth')
  })

  it('accepts yahoo credentials and stores a connected yahoo account on successful verification', async () => {
    const database = createDatabase(':memory:')
    const accountRepository = new AccountRepository(database)
    const accountService = createTestAccountService(accountRepository)
    const app = createServerApp({
      config: createTestConfig(),
      accountService,
    })

    databases.push(database)

    const response = await request(app)
      .post('/api/accounts/yahoo')
      .set('Origin', 'http://localhost:5173')
      .send({
        address: 'fresh@yahoo.com',
        appPassword: 'app-password',
      })

    expect(response.status).toBe(201)
    expect(response.body.account.address).toBe('fresh@yahoo.com')
    expect(accountRepository.list()).toHaveLength(1)
  })

  it('disconnects an account and removes local credentials', async () => {
    const database = createDatabase(':memory:')
    const accountRepository = new AccountRepository(database)
    const accountService = createTestAccountService(accountRepository)
    const app = createServerApp({
      config: createTestConfig(),
      accountService,
    })

    databases.push(database)

    const account = await accountService.connectYahoo({
      address: 'remove@yahoo.com',
      appPassword: 'app-password',
    })

    const response = await request(app)
      .delete(`/api/accounts/${account.id}`)
      .set('Origin', 'http://localhost:5173')

    expect(response.status).toBe(204)
    expect(accountRepository.getById(account.id)).toBeNull()
  })

  it('rejects cross-origin account mutations', async () => {
    const database = createDatabase(':memory:')
    const accountRepository = new AccountRepository(database)
    const accountService = createTestAccountService(accountRepository)
    const app = createServerApp({
      config: createTestConfig(),
      accountService,
    })

    databases.push(database)

    const response = await request(app)
      .post('/api/accounts/gmail/start')
      .set('Origin', 'https://evil.example')

    expect(response.status).toBe(403)
    expect(response.body.error).toContain('http://localhost:5173')
  })
})
