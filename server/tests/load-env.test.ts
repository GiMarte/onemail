import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { loadServerEnv } from '../load-env.js'

const ENV_KEYS = [
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'GOOGLE_REDIRECT_URI',
]

const originalEnv = new Map<string, string | undefined>()

function snapshotEnv() {
  for (const key of ENV_KEYS) {
    originalEnv.set(key, process.env[key])
    delete process.env[key]
  }
}

function restoreEnv() {
  for (const key of ENV_KEYS) {
    const value = originalEnv.get(key)

    if (value === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = value
    }
  }

  originalEnv.clear()
}

afterEach(() => {
  restoreEnv()
})

describe('loadServerEnv', () => {
  it('loads gmail oauth variables from a local .env file', () => {
    snapshotEnv()

    const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'onemail-env-'))

    try {
      fs.writeFileSync(
        path.join(tempDirectory, '.env'),
        [
          'GOOGLE_CLIENT_ID=test-client-id',
          'GOOGLE_CLIENT_SECRET=test-client-secret',
          'GOOGLE_REDIRECT_URI=http://localhost:4310/api/accounts/gmail/callback',
        ].join('\n'),
      )

      const loaded = loadServerEnv(tempDirectory)

      expect(loaded).toBe(true)
      expect(process.env.GOOGLE_CLIENT_ID).toBe('test-client-id')
      expect(process.env.GOOGLE_CLIENT_SECRET).toBe('test-client-secret')
      expect(process.env.GOOGLE_REDIRECT_URI).toBe(
        'http://localhost:4310/api/accounts/gmail/callback',
      )
    } finally {
      fs.rmSync(tempDirectory, { recursive: true, force: true })
    }
  })
})
