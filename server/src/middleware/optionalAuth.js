import jwt from 'jsonwebtoken'

// For pages anyone can open but that look different when you are signed in (ride detail).
// A good token sets req.user = { id }. No token, or a bad one, just means "signed out":
// the route still answers, it simply cannot show anything private.
export default function optionalAuth(req, res, next) {
  const [scheme, token] = (req.headers.authorization ?? '').split(' ')

  if (scheme === 'Bearer' && token) {
    try {
      req.user = { id: jwt.verify(token, process.env.JWT_SECRET).sub }
    } catch {
      // expired or edited: treated as signed out
    }
  }
  next()
}
