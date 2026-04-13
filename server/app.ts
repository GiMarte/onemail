import cors from 'cors'
import express from 'express'

import type { ServerConfig } from './config.js'
import { getServerConfig } from './config.js'
import { createDatabase } from './db/database.js'
import { AccountRepository } from './db/repositories/account-repository.js'
import { MailboxRepository } from './db/repositories/mailbox-repository.js'
import { GmailProvider } from './providers/gmail/gmail-provider.js'
import { YahooProvider } from './providers/yahoo/yahoo-provider.js'
import { createAccountRoutes } from './routes/account-routes.js'
import { createHealthRoute } from './routes/health-route.js'
import { createMailRoutes } from './routes/mail-routes.js'
import { AccountService } from './services/account-service.js'
import { MailService } from './services/mail-service.js'

interface CreateServerAppOptions {
  config?: ServerConfig
  accountService?: AccountService
  mailService?: MailService
}

const SAFE_HTTP_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

function createTrustedOriginMiddleware(clientOrigin: string) {
  return function trustedOriginMiddleware(
    request: express.Request,
    response: express.Response,
    next: express.NextFunction,
  ) {
    if (SAFE_HTTP_METHODS.has(request.method)) {
      next()
      return
    }

    const origin = request.get('origin')

    if (origin === clientOrigin) {
      next()
      return
    }

    response.status(403).json({
      error: `Forbidden origin. Requests must originate from ${clientOrigin}.`,
    })
  }
}

function createDefaultServices(config: ServerConfig) {
  const database = createDatabase(config.storagePath)
  const accountRepository = new AccountRepository(database)
  const mailboxRepository = new MailboxRepository(database)
  const providers = {
    gmail: new GmailProvider({
      clientId: config.gmailClientId,
      clientSecret: config.gmailClientSecret,
      redirectUri: config.gmailRedirectUri,
    }),
    yahoo: new YahooProvider({
      clientId: config.yahooClientId,
      clientSecret: config.yahooClientSecret,
      redirectUri: config.yahooRedirectUri,
    }),
  }

  return {
    accountService: new AccountService({
      accountRepository,
      providers,
      gmailRedirectUri: config.gmailRedirectUri,
      yahooRedirectUri: config.yahooRedirectUri,
    }),
    mailService: new MailService(accountRepository, mailboxRepository, providers),
  }
}

export function createServerApp(options: CreateServerAppOptions = {}) {
  const config = options.config ?? getServerConfig()
  const defaults =
    options.accountService && options.mailService ? null : createDefaultServices(config)
  const accountService =
    options.accountService ?? defaults?.accountService
  const mailService =
    options.mailService ?? defaults?.mailService

  if (!accountService || !mailService) {
    throw new Error('Server services were not initialized')
  }

  const app = express()

  app.use(
    cors({
      origin: config.clientOrigin,
      credentials: true,
    }),
  )
  app.use(express.json({ limit: '10mb' }))
  app.use('/api', createTrustedOriginMiddleware(config.clientOrigin))

  app.use('/api', createHealthRoute())
  app.use('/api', createAccountRoutes({ accountService, config }))
  app.use('/api', createMailRoutes({ mailService }))

  return app
}
