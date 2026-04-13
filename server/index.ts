import { loadServerEnv } from './load-env.js'
import { createServerApp } from './app.js'
import { getServerConfig } from './config.js'

loadServerEnv()

const config = getServerConfig()
const app = createServerApp({ config })

app.listen(config.port, config.host, () => {
  console.log(`OneMail API listening on http://${config.host}:${config.port}`)
})
