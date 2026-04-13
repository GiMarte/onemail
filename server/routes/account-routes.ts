import { Router } from 'express'
import { z } from 'zod'

import type { ServerConfig } from '../config.js'
import { AccountService } from '../services/account-service.js'

const yahooConnectSchema = z.object({
  address: z.email(),
  appPassword: z.string().min(1),
  displayName: z.string().min(1).optional(),
})

const oauthCallbackSchema = z.object({
  code: z.string().min(1),
  state: z.string().min(1),
})

export function createAccountRoutes(input: {
  accountService: AccountService
  config: ServerConfig
}) {
  const router = Router()

  router.get('/accounts', (_request, response) => {
    response.json({
      accounts: input.accountService.listAccounts(),
    })
  })

  router.post('/accounts/gmail/start', async (_request, response) => {
    try {
      const result = await input.accountService.startGmailOAuth()
      response.json(result)
    } catch (error) {
      response.status(400).json({
        error: error instanceof Error ? error.message : 'Unable to start Gmail OAuth',
      })
    }
  })

  router.get('/accounts/gmail/callback', async (request, response) => {
    const parsed = oauthCallbackSchema.safeParse(request.query)

    if (!parsed.success) {
      response.status(400).json({
        error: 'Missing Gmail OAuth callback parameters',
      })
      return
    }

    try {
      const account = await input.accountService.completeGmailOAuth(parsed.data)

      response.redirect(
        `${input.config.clientOrigin}/?gmail=connected&accountId=${encodeURIComponent(account.id)}`,
      )
    } catch (error) {
      response.status(400).json({
        error: error instanceof Error ? error.message : 'Unable to complete Gmail OAuth',
      })
    }
  })

  router.post('/accounts/yahoo/start', async (_request, response) => {
    try {
      const result = await input.accountService.startYahooOAuth()
      response.json(result)
    } catch (error) {
      response.status(400).json({
        error: error instanceof Error ? error.message : 'Unable to start Yahoo OAuth',
      })
    }
  })

  router.get('/accounts/yahoo/callback', async (request, response) => {
    const parsed = oauthCallbackSchema.safeParse(request.query)

    if (!parsed.success) {
      response.status(400).json({
        error: 'Missing Yahoo OAuth callback parameters',
      })
      return
    }

    try {
      const account = await input.accountService.completeYahooOAuth(parsed.data)

      response.redirect(
        `${input.config.clientOrigin}/?yahoo=connected&accountId=${encodeURIComponent(account.id)}`,
      )
    } catch (error) {
      response.status(400).json({
        error: error instanceof Error ? error.message : 'Unable to complete Yahoo OAuth',
      })
    }
  })

  router.post('/accounts/yahoo', async (request, response) => {
    const parsed = yahooConnectSchema.safeParse(request.body)

    if (!parsed.success) {
      response.status(400).json({
        error: 'Invalid Yahoo credentials payload',
      })
      return
    }

    try {
      const account = await input.accountService.connectYahoo(parsed.data)
      response.status(201).json({ account })
    } catch (error) {
      response.status(400).json({
        error:
          error instanceof Error ? error.message : 'Unable to connect Yahoo account',
      })
    }
  })

  router.delete('/accounts/:accountId', async (request, response) => {
    const disconnected = await input.accountService.disconnectAccount(
      request.params.accountId,
    )

    if (!disconnected) {
      response.status(404).json({
        error: 'Account not found',
      })
      return
    }

    response.status(204).send()
  })

  return router
}
