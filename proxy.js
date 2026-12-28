import { next } from '@vercel/functions/middleware'
import { requireLogin } from './server/auth.js'

// The default matcher includes the app shell, static assets and both APIs.
export default function proxy(request) {
  return requireLogin(request.headers.get('authorization')) ?? next()
}
