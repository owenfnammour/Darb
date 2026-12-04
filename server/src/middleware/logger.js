// Request logging: one line per request once the response is sent.
// e.g. GET /api/rides?day=2026-11-02 200 12ms
export default function logger(req, res, next) {
  const start = Date.now()
  res.on('finish', () => {
    console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - start}ms`)
  })
  next()
}
