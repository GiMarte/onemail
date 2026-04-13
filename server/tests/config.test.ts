import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { getServerConfig } from '../config.js'

describe('getServerConfig', () => {
  it('uses local defaults when optional env overrides are omitted', () => {
    const config = getServerConfig({
      ONEMAIL_DB_PATH: './data/custom.db',
      GOOGLE_CLIENT_ID: 'client-id',
      GOOGLE_CLIENT_SECRET: 'client-secret',
    } as NodeJS.ProcessEnv)

    expect(config.port).toBe(4310)
    expect(config.host).toBe('127.0.0.1')
    expect(config.clientOrigin).toBe('http://localhost:5173')
    expect(config.storagePath).toBe('./data/custom.db')
    expect(config.gmailClientId).toBe('client-id')
    expect(config.gmailClientSecret).toBe('client-secret')
    expect(config.gmailRedirectUri).toBe(
      'http://localhost:4310/api/accounts/gmail/callback',
    )
    expect(config.yahooClientId).toBeUndefined()
    expect(config.yahooClientSecret).toBeUndefined()
    expect(config.yahooRedirectUri).toBe(
      'http://localhost:4310/api/accounts/yahoo/callback',
    )
  })

  it('uses built-in storage path default when db path is omitted', () => {
    const config = getServerConfig({} as NodeJS.ProcessEnv)

    expect(config.storagePath).toBe(
      path.resolve(process.cwd(), 'data', 'onemail.db'),
    )
  })

  it('allows explicit server host override when needed', () => {
    const config = getServerConfig({
      ONEMAIL_SERVER_HOST: 'localhost',
    } as NodeJS.ProcessEnv)

    expect(config.host).toBe('localhost')
  })
})
