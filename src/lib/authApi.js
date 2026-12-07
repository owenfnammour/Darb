// Talks to the real auth API (server/src/routes/auth.js).
// Same function names as Phase 1, so the pages did not change.
// The only thing kept in the browser is the login token.
import { users } from '../data/rides.js'

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000'
const TOKEN_KEY = 'darb.token'

export class AuthError extends Error {
  constructor(code, message, fields) {
    super(message)
    this.code = code
    this.fields = fields // per-field messages on a 400 from register
  }
}

// Status code -> a name the pages can check
const CODES = { 400: 'invalid', 401: 'invalid-credentials', 409: 'email-taken' }

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

function saveToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    // storage blocked: the user just stays signed in until the tab closes
  }
}

// Any call that needs the user signed in goes through here.
// Adds the token, and turns a failed answer into an AuthError with the server's message.
export async function apiFetch(path, { method = 'GET', body, signal } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`

  let res
  try {
    res = await fetch(`${API_URL}${path}`, { method, headers, body: body && JSON.stringify(body), signal })
  } catch (err) {
    if (err.name === 'AbortError') throw err
    throw new AuthError('network', 'Could not reach the server. Check your connection.')
  }

  const data = res.status === 204 ? null : await res.json().catch(() => null)

  if (!res.ok) {
    // Token missing or expired on a protected call: forget it and tell the app
    if (res.status === 401 && token && path !== '/api/auth/login') {
      saveToken(null)
      window.dispatchEvent(new Event('darb:signed-out'))
    }
    const code = CODES[res.status] ?? (res.status === 403 ? 'forbidden' : 'server')
    const error = new AuthError(code, data?.error ?? 'Something went wrong on our side. Try again in a moment.', data?.fields)
    error.status = res.status // pages that need to tell a 404 from a 500 read this
    throw error
  }
  return data
}

export async function register({ name, email, password, password2 }) {
  const { token, user } = await apiFetch('/api/auth/register', { method: 'POST', body: { name, email, password, password2 } })
  saveToken(token)
  return user
}

export async function signIn({ email, password }) {
  const { token, user } = await apiFetch('/api/auth/login', { method: 'POST', body: { email, password } })
  saveToken(token)
  return user
}

// Nothing to tell the server: forgetting the token is signing out
export async function signOut() {
  saveToken(null)
}

// Who is signed in right now (used when the page loads)
export async function getSession() {
  if (!getToken()) return null
  try {
    const { user } = await apiFetch('/api/auth/me')
    return user
  } catch {
    // Expired token (already forgotten above) or server asleep: start signed out
    return null
  }
}

// Development only: the "Viewing as" switch signs in as a seeded sample user.
// Sample accounts are firstname.lastname@lau.edu with password123 (see server/src/seed.js).
export async function signInAs(id) {
  if (id === null) {
    saveToken(null)
    return null
  }
  const sample = users[id]
  if (!sample) throw new AuthError('unknown-user', 'There is no test user with that id')
  const email = `${sample.name.toLowerCase().replace(/\s+/g, '.')}@lau.edu`
  return signIn({ email, password: 'password123' })
}
