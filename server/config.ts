import path from 'node:path'

export interface ServerConfig {
  port: number
  host: string
  clientOrigin: string
  storagePath: string
  gmailClientId?: string
  gmailClientSecret?: string
  gmailRedirectUri: string
  yahooClientId?: string
  yahooClientSecret?: string
  yahooRedirectUri: string
}

function parsePort(value: string | undefined, fallback: number) {
  const parsed = Number(value)

  if (Number.isInteger(parsed) && parsed > 0) {
    return parsed
  }

  return fallback
}

function parseHost(value: string | undefined, fallback: string) {
  const normalized = value?.trim()

  return normalized && normalized.length > 0 ? normalized : fallback
}

export function getServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  return {
    port: parsePort(env.ONEMAIL_SERVER_PORT, 4310),
    host: parseHost(env.ONEMAIL_SERVER_HOST, '127.0.0.1'),
    clientOrigin: env.ONEMAIL_CLIENT_ORIGIN ?? 'http://localhost:5173',
    storagePath:
      env.ONEMAIL_DB_PATH ?? path.resolve(process.cwd(), 'data', 'onemail.db'),
    gmailClientId: env.GOOGLE_CLIENT_ID,
    gmailClientSecret: env.GOOGLE_CLIENT_SECRET,
    gmailRedirectUri:
      env.GOOGLE_REDIRECT_URI ??
      'http://localhost:4310/api/accounts/gmail/callback',
    yahooClientId: env.YAHOO_CLIENT_ID,
    yahooClientSecret: env.YAHOO_CLIENT_SECRET,
    yahooRedirectUri:
      env.YAHOO_REDIRECT_URI ??
      'http://localhost:4310/api/accounts/yahoo/callback',
  }
}
