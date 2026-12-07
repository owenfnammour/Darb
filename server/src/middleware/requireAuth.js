import jwt from 'jsonwebtoken'
import HttpError from '../utils/HttpError.js'

// Protects a route: the request must carry a valid token.
// Expects the header "Authorization: Bearer <token>".
// On success, req.user = { id } for the route to use.
export default function requireAuth(req, res, next) {
  const header = req.headers.authorization ?? ''
  const [scheme, token] = header.split(' ')

  if (scheme !== 'Bearer' || !token) {
    return next(new HttpError(401, 'Sign in to do this.'))
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET)
    req.user = { id: payload.sub }
    next()
  } catch {
    // Expired, edited or signed with another secret: treat it the same
    next(new HttpError(401, 'Your session has ended. Sign in again.'))
  }
}
