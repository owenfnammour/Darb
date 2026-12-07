import express from 'express'
import cors from 'cors'
import logger from './middleware/logger.js'
import ridesRouter from './routes/rides.js'
import authRouter from './routes/auth.js'
import ridingRouter from './routes/riding.js'
import rideDetailRouter from './routes/rideDetail.js'
import driversRouter from './routes/drivers.js'
import drivingRouter from './routes/driving.js'
import { notFound, errorHandler } from './middleware/errorHandler.js'

const app = express()
const origins = (process.env.CLIENT_ORIGIN ?? 'http://localhost:5173').split(',').map((o) => o.trim())

app.use(logger)
app.use(cors({ origin: origins }))
app.use(express.json())

app.get('/api/health', (req, res) => {
  res.json({ ok: true })
})

app.use('/api/auth', authRouter)
app.use('/api/rides', ridesRouter)
app.use('/api/rides', rideDetailRouter)
app.use('/api/drivers', driversRouter)
app.use('/api', ridingRouter)
app.use('/api', drivingRouter)
app.use(notFound)
app.use(errorHandler)

export default app
