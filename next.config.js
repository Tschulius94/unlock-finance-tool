/** @type {import('next').NextConfig} */
const pkg = require('./package.json')

const nextConfig = {
  output: 'standalone',
  // Required for instrumentation.ts (register()) to run in Next.js 14 – it
  // boots the recurring-expense cron scheduler once per server start.
  experimental: {
    instrumentationHook: true,
  },
  // Stamped at build time so the NavBar can show which build is running –
  // both are inlined into the client bundle, not read at request time.
  env: {
    NEXT_PUBLIC_APP_VERSION: pkg.version,
    NEXT_PUBLIC_BUILD_DATE: new Date().toISOString().slice(0, 10),
  },
}

module.exports = nextConfig
