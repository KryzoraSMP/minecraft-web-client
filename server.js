#!/usr/bin/env node

const express = require('express')
const netApi = require('net-browserify')
const compression = require('compression')
const path = require('path')
const cors = require('cors')
const https = require('https')
const fs = require('fs')

let siModule

try {
  siModule = require('systeminformation')
} catch (err) {}

// Create our app
const app = express()

const isProd =
  process.argv.includes('--prod') ||
  process.env.NODE_ENV === 'production'

const timeoutIndex = process.argv.indexOf('--timeout')

let timeout =
  timeoutIndex > -1 && timeoutIndex + 1 < process.argv.length
    ? parseInt(process.argv[timeoutIndex + 1])
    : process.env.TIMEOUT
      ? parseInt(process.env.TIMEOUT)
      : 10000

if (isNaN(timeout) || timeout < 0) {
  console.warn('Invalid timeout value provided, using default of 10000ms')
  timeout = 10000
}

app.use(compression())
app.use(cors())

// KRYZORA Minecraft WebSocket Proxy
// Only KRYZORA SMP is allowed as a destination.
app.use(netApi({
  allowOrigin: '*',

  log:
    process.argv.includes('--log') ||
    process.env.LOG === 'true',

  timeout,

  to: [
    {
      host: 'play.kryzorasmp.com.tr',
      port: 25869
    }
  ]
}))

if (!isProd) {
  app.use(
    '/sounds',
    express.static(path.join(__dirname, './generated/sounds/'))
  )
}

// Patch config
app.get('/config.json', (req, res, next) => {
  let config = {}
  let publicConfig = {}

  try {
    config = require('./config.json')
  } catch {
    try {
      config = require('./dist/config.json')
    } catch {}
  }

  try {
    publicConfig = require('./public/config.json')
  } catch {}

  res.json({
    ...config,
    defaultProxy: '',
    ...publicConfig,
  })
})

if (isProd) {
  // Enable SharedArrayBuffer
  app.use((req, res, next) => {
    res.setHeader(
      'Cross-Origin-Opener-Policy',
      'same-origin'
    )

    res.setHeader(
      'Cross-Origin-Embedder-Policy',
      'require-corp'
    )

    if (req.path.endsWith('.wasm')) {
      res.setHeader(
        'Content-Type',
        'application/wasm'
      )
    }

    next()
  })

  // Serve Minecraft renderer WASM files
  try {
    const rendererPkg = require.resolve(
      'minecraft-renderer/package.json'
    )

    const rendererDir = path.dirname(rendererPkg)

    for (const file of [
      'wasm_mesher.js',
      'wasm_mesher_bg.wasm'
    ]) {
      const filePath = path.join(
        rendererDir,
        'public',
        file
      )

      if (fs.existsSync(filePath)) {
        app.get(`/${file}`, (req, res) => {
          res.sendFile(filePath)
        })
      }
    }
  } catch (err) {
    console.warn(
      'Failed to locate minecraft-renderer WASM assets',
      err
    )
  }

  // Custom public files
  app.use(
    express.static(
      path.join(__dirname, './public')
    )
  )

  // Minecraft web client build
  app.use(
    express.static(
      path.join(__dirname, './dist')
    )
  )
}

const numArg = process.argv.find(
  x => x.match(/^\d+$/)
)

const port =
  (require.main === module ? numArg : undefined) ||
  process.env.PORT ||
  8080

// Start server
const server = app.listen(port, async function () {
  console.log(
    'KRYZORA Browser server listening on port ' +
    server.address().port
  )

  console.log(
    'Minecraft destination: play.kryzorasmp.com.tr:25869'
  )

  if (siModule && isProd) {
    const _interfaces =
      await siModule.networkInterfaces()

    const interfaces = Array.isArray(_interfaces)
      ? _interfaces
      : [_interfaces]

    let netInterface = interfaces.find(
      int => int.default
    )

    if (!netInterface) {
      netInterface =
        interfaces.find(int => !int.virtual) ??
        interfaces[0]

      console.warn(
        'Failed to get the default network interface, searching for fallback'
      )
    }

    if (netInterface) {
      const address = netInterface.ip4

      console.log(
        `You can access the server on http://localhost:${port} or http://${address}:${port}`
      )
    }
  }
})

module.exports = { app }
