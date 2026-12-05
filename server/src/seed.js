import 'dotenv/config'
import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'
import { connectDB } from './db.js'
import User from './models/User.js'
import Ride from './models/Ride.js'

const PASSWORD = 'password123'

const users = [
  { key: 'karim', name: 'Karim Hawa', major: 'Computer Science', routine: 'drives Jbeil → Byblos most weekdays' },
  { key: 'fatme', name: 'Fatme Akar', major: 'Business', routine: 'drives to Beirut campus on Mondays' },
  { key: 'hana', name: 'Hana Ali' },
  { key: 'owen', name: 'Owen Nammour' },
  { key: 'saad', name: 'Saad Eldin' },
  { key: 'marc', name: 'Marc Hebbo' },
  { key: 'njteh', name: 'Njteh Balian' },
  { key: 'lea', name: 'Lea Haddad' },
  { key: 'rami', name: 'Rami Khoury' },
]

const rides = [
  {
    from: 'Jbeil', to: 'Byblos campus', day: 1, time: '07:30', price: 4, driver: 'karim', seatsOffered: 5,
    pickup: 'Jbeil highway entrance, by the Total station.',
    notes: 'Parking at the north gate. Back around 17:00 if anyone wants the return.',
    requests: [
      { rider: 'marc', seats: 1, status: 'accepted' },
      { rider: 'njteh', seats: 1, status: 'accepted' },
      { rider: 'saad', seats: 1, status: 'accepted' },
      { rider: 'fatme', seats: 1, status: 'pending', message: 'Can you drop me at the roundabout?' },
      { rider: 'owen', seats: 2, status: 'pending', message: 'Me and a friend, if there is room.' },
    ],
  },
  {
    from: 'Achrafieh', to: 'Beirut campus', day: 1, time: '08:00', price: 3, driver: 'fatme', seatsOffered: 4,
    pickup: 'Sassine square, outside the pharmacy.',
    notes: 'Small car, small bags please.',
    requests: [
      { rider: 'lea', seats: 2, status: 'accepted' },
      { rider: 'rami', seats: 2, status: 'accepted' },
      { rider: 'marc', seats: 1, status: 'waitlisted' },
      { rider: 'hana', seats: 1, status: 'waitlisted' },
    ],
  },
  {
    from: 'Byblos campus', to: 'Jbeil', day: 1, time: '09:30', price: 4, driver: 'fatme', seatsOffered: 3,
    pickup: 'North gate of the campus.',
    requests: [{ rider: 'owen', seats: 1, status: 'accepted' }],
  },
  {
    from: 'Jbeil', to: 'Byblos campus', day: 3, time: '07:30', price: 4, driver: 'karim', seatsOffered: 5,
    pickup: 'Jbeil highway entrance, by the Total station.',
    notes: 'Parking at the north gate.',
    requests: [{ rider: 'saad', seats: 1, status: 'accepted' }],
  },
  {
    from: 'Byblos campus', to: 'Jbeil', day: 3, time: '17:00', price: 4, driver: 'karim', seatsOffered: 5,
    pickup: 'North gate of the campus.',
    requests: [],
  },
]

function departsAt(day, time) {
  const date = new Date()
  date.setDate(date.getDate() + day)
  const ymd = date.toLocaleDateString('en-CA', { timeZone: 'Asia/Beirut' })
  return new Date(`${ymd}T${time}:00+02:00`)
}

function emailOf(name) {
  return `${name.toLowerCase().replace(/\s+/g, '.')}@lau.edu`
}

try {
  await connectDB()

  // !! Lethal, only for dev purposes NOT PRODUCTION
  await Ride.deleteMany({})
  await User.deleteMany({})

  const passwordHash = await bcrypt.hash(PASSWORD, 10)
  const ids = {}
  for (const { key, ...user } of users) {
    const saved = await User.create({ ...user, email: emailOf(user.name), passwordHash })
    ids[key] = saved._id
  }

  for (const { day, time, driver, requests, ...ride } of rides) {
    await Ride.create({
      ...ride,
      departsAt: departsAt(day, time),
      driver: ids[driver],
      requests: requests.map((r) => ({ ...r, rider: ids[r.rider] })),
    })
  }

  console.log(`Seeded ${users.length} users and ${rides.length} rides. Every password is "${PASSWORD}".`)
} catch (err) {
  console.error('Seeding failed:', err.message)
  process.exitCode = 1
} finally {
  await mongoose.disconnect()
}
