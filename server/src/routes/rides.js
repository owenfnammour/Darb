import { Router } from 'express'
import Ride from '../models/Ride.js'
import User from '../models/User.js'

const router = Router()

router.get('/', async (req, res) => {
  const rides = await Ride.find({ cancelled: false, departsAt: { $gte: new Date() } })
    .select('-requests.message')
    .populate({ path: 'driver', select: 'name', model: User })
    .sort({ departsAt: 1 })

  res.json(rides)
})

export default router
