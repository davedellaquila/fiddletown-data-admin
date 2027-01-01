#!/usr/bin/env node
/**
 * Build-time guard (added Jan 1, 2027, after the blank-admin deploy):
 * a production build made without web/.env.local bakes every
 * VITE_FIREBASE_* variable in as `undefined`; the resulting bundle
 * throws auth/invalid-api-key at load and renders a blank page.
 * Fail the build loudly instead, before any of that can ship.
 *
 * The Firebase web config is public by design (it ships in client
 * bundles); this script checks presence only and prints no values.
 */
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const REQUIRED = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
]

const webDir = join(dirname(fileURLToPath(import.meta.url)), '..')
const fromFile = {}
const envLocal = join(webDir, '.env.local')
if (existsSync(envLocal)) {
  for (const line of readFileSync(envLocal, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m) fromFile[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}

const missing = REQUIRED.filter((k) => !(process.env[k] || fromFile[k]))
if (missing.length) {
  console.error('')
  console.error('BUILD STOPPED — missing Firebase environment variables:')
  for (const k of missing) console.error(`  - ${k}`)
  console.error('')
  console.error('web/.env.local was not found (or is incomplete) on this machine.')
  console.error('A build without it produces a blank app. Restore web/.env.local')
  console.error('(see web/.env.local.example for the variable names), then rebuild.')
  console.error('')
  process.exit(1)
}
console.log('check-env: Firebase environment variables present.')
