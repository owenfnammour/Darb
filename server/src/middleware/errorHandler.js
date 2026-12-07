import HttpError from '../utils/HttpError.js'

export function notFound(req, res, next) {
  next(new HttpError(404, `No route for ${req.method} ${req.originalUrl}`))
}

export function errorHandler(err, req, res, next) {
  let status = 500
  let message = 'Something went wrong on our side. Please try again.'

  if (err instanceof HttpError) {
    status = err.status
    message = err.message
  } else if (err.type === 'entity.parse.failed') {
    status = 400
    message = 'The request body is not valid JSON.'
  } else if (err.type === 'entity.too.large') {
    status = 413
    message = 'The request is too large.'
  } else if (err.name === 'CastError') {
    status = 400
    message = `Invalid ${err.path}: ${err.value}`
  } else if (err.name === 'ValidationError') {
    status = 400
    message = Object.values(err.errors)[0].message
  } else if (err.code === 11000) {
    status = 409
    message = `That ${Object.keys(err.keyValue)[0]} is already taken.`
  }

  if (status === 500) console.error(err)

  res.status(status).json({ error: message })
}
