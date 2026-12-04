import express from 'express'
import cors from 'cors'
import logger from './middleware/logger.js'

const app = express()
const origins = (process.env.CLIENT_ORIGIN ?? 'http://localhost:5173').split(',').map((o) => o.trim())

app.use(cors({ origin: origins }))
app.use(express.json())
app.use(logger)

app.get('/api/health', (req, res) => {
  res.json({ ok: true })
})

export default app
