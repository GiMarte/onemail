import fs from 'node:fs'
import path from 'node:path'

export function loadServerEnv(cwd = process.cwd()) {
  const envPath = path.resolve(cwd, '.env')

  if (!fs.existsSync(envPath)) {
    return false
  }

  process.loadEnvFile(envPath)
  return true
}
