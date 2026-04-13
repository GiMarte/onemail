import { Router } from 'express'

import type { HealthResponse } from '../../shared/mail.js'

export function createHealthRoute() {
  const router = Router()

  router.get('/health', (_request, response) => {
    const payload: HealthResponse = { status: 'ok' }

    response.json(payload)
  })

  return router
}
