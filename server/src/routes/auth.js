import { Router } from 'express'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import User from '../models/User.js'
import HttpError from '../utils/HttpError.js'
import requireAuth from '../middleware/requireAuth.js'
// Same rules as the forms, so the browser and the server never disagree
import { validateRegister, validateSignIn, hasErrors, normalizeEmail } from '../../../src/lib/validation.js'

const router = Router()

const SALT_ROUNDS = 10

const allText = (...values) => values.every((value) => typeof value === 'string')

// The token only holds the user's id ("sub" = subject)
function makeToken(user) {
  return jwt.sign({ sub: user.id }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN ?? '1d' })
}

// POST /api/auth/register  { name, email, password, password2 }
router.post('/register', async (req, res) => {
  const { name = '', email = '', password = '', password2 = '' } = req.body ?? {}
  if (!allText(name, email, password, password2)) throw new HttpError(400, 'Name, email and passwords must be text.')

  // 400 with one message per field, so the form can show them under each box
  const fields = validateRegister({ name, email, password, password2 })
  if (hasErrors(fields)) {
    return res.status(400).json({ error: 'Check the highlighted fields.', fields })
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS)

  try {
    const user = await User.create({ name: name.trim(), email: normalizeEmail(email), passwordHash })
    res.status(201).json({ token: makeToken(user), user })
  } catch (err) {
    // 11000 = the unique index on email said no
    if (err.code === 11000) throw new HttpError(409, 'An account with this email already exists. Try signing in.')
    throw err
  }
})

// POST /api/auth/login  { email, password }
router.post('/login', async (req, res) => {
  const { email = '', password = '' } = req.body ?? {}
  if (!allText(email, password)) throw new HttpError(400, 'Enter your email and password.')

  if (hasErrors(validateSignIn({ email, password }))) {
    throw new HttpError(400, 'Enter your email and password.')
  }

  // The hash is hidden by default in the model, so ask for it here only
  const user = await User.findOne({ email: normalizeEmail(email) }).select('+passwordHash')
  const ok = user && (await bcrypt.compare(password, user.passwordHash))

  // Same answer for a wrong email or a wrong password, like Phase 1
  if (!ok) throw new HttpError(401, 'That email and password do not match.')

  res.json({ token: makeToken(user), user })
})

// GET /api/auth/me  (token required): who am I?
router.get('/me', requireAuth, async (req, res) => {
  const user = await User.findById(req.user.id)
  // Valid token but the account is gone
  if (!user) throw new HttpError(401, 'Your session has ended. Sign in again.')
  res.json({ user })
})

export default router
