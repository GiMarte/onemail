import request from 'supertest'
import { describe, expect, it } from 'vitest'

import { createServerApp } from '../app.js'

describe('health route', () => {
  it('returns ok status', async () => {
    const app = createServerApp()

    const response = await request(app).get('/api/health')

    expect(response.status).toBe(200)
    expect(response.body.status).toBe('ok')
  })
})
