import express from 'express'
import cors from 'cors'
import logger from './middleware/logger.js'

const app = express()

// Only our own front end may call the API from a browser.
// CLIENT_ORIGIN can hold several origins separated by commas (local + deployed).
const origins = (process.env.CLIENT_ORIGIN ?? 'http://localhost:5173').split(',').map((o) => o.trim())
app.use(cors({ origin: origins }))

app.use(express.json()) // turns a JSON body into req.body
app.use(logger)

// Lets us (and Render) check the API is up
app.get('/api/health', (req, res) => {
  res.json({ ok: true })
})

export default app
