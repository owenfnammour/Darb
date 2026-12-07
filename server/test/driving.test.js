// Tests for Post a ride and My rides: Driving (routes/driving.js). They run against a throwaway
// in-memory MongoDB (or TEST_MONGODB_URI), so nothing touches the real database:  cd server && npm test
import { before, after, beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import process from 'node:process'
import jwt from 'jsonwebtoken'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'
import 'dotenv/config'

process.env.JWT_SECRET = 'test-secret'
const { default: app } = await import('../src/app.js')
const { default: User } = await import('../src/models/User.js')
const { default: Ride } = await import('../src/models/Ride.js')

let mongod
let server
let base
let people // { karim, fatme, hana, owen }

const HOUR = 60 * 60 * 1000
const inHours = (h) => new Date(Date.now() + h * HOUR)
// Whole minutes, because the form (and so the API) works to the minute
const inHoursIso = (h) => new Date(Math.ceil(inHours(h).getTime() / 60000) * 60000).toISOString()
const tokenFor = (user) => jwt.sign({ sub: user.id }, process.env.JWT_SECRET)

async function call(method, path, { as, body } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  if (as) headers.Authorization = `Bearer ${tokenFor(as)}`
  const res = await fetch(`${base}${path}`, { method, headers, body: body && JSON.stringify(body) })
  return { status: res.status, body: await res.json() }
}

const newRide = (overrides = {}) => ({
  from: 'Batroun', to: 'Byblos campus', departsAt: inHoursIso(24), seatsOffered: 3, price: 3.5, notes: 'Small bag only', ...overrides,
})

async function makeRide(overrides = {}) {
  return Ride.create({
    from: 'Jbeil', to: 'Byblos campus', departsAt: inHours(24), price: 4, seatsOffered: 3,
    pickup: 'Jbeil', driver: people.karim.id, requests: [], ...overrides,
  })
}

before(async () => {
  // Use TEST_MONGODB_URI (a database whose name ends in "test") if set; otherwise a throwaway in-memory one.
  const testUri = process.env.TEST_MONGODB_URI
  if (testUri) {
    if (!/test(\?|$)/.test(testUri)) throw new Error('TEST_MONGODB_URI must name a database ending in "test"')
    await mongoose.connect(testUri)
  } else {
    mongod = await MongoMemoryServer.create()
    await mongoose.connect(mongod.getUri('darb'))
  }
  server = app.listen(0)
  base = `http://localhost:${server.address().port}`
})

after(async () => {
  server.close()
  await mongoose.disconnect()
  if (mongod) await mongod.stop()
})

beforeEach(async () => {
  await Ride.deleteMany({})
  await User.deleteMany({})
  const names = { karim: 'Karim Hawa', fatme: 'Fatme Akar', hana: 'Hana Ali', owen: 'Owen Nammour' }
  people = {}
  for (const [key, name] of Object.entries(names)) {
    people[key] = await User.create({ name, email: `${key}@lau.edu`, passwordHash: 'not-a-real-hash' })
  }
})

describe('POST /api/rides', () => {
  it('needs a token', async () => {
    const res = await call('POST', '/api/rides', { body: newRide() })
    assert.equal(res.status, 401)
  })

  it('posts a ride for the signed-in driver, whatever the body says', async () => {
    const res = await call('POST', '/api/rides', { as: people.fatme, body: newRide({ driver: people.karim.id }) })
    assert.equal(res.status, 201)
    assert.equal(res.body.driver.id, people.fatme.id)
    assert.equal(res.body.from, 'Batroun')
    assert.equal(res.body.pickup, 'Batroun')
    assert.equal(res.body.seatsOffered, 3)
    assert.deepEqual(res.body.requests, [])
    assert.equal(await Ride.countDocuments({ driver: people.fatme.id }), 1)
  })

  it('answers 400 with one message per form field', async () => {
    const res = await call('POST', '/api/rides', {
      as: people.fatme,
      body: { from: ' ', to: 'Mars', departsAt: inHours(-2).toISOString(), seatsOffered: 9, price: -1 },
    })
    assert.equal(res.status, 400)
    assert.deepEqual(Object.keys(res.body.fields).sort(), ['destination', 'offeredSeats', 'origin', 'price', 'time'])
    assert.equal(await Ride.countDocuments(), 0)
  })

  it('rejects a missing or malformed departure, fractional seats and prices with more than two decimals', async () => {
    for (const body of [newRide({ departsAt: undefined }), newRide({ departsAt: 'soon' })]) {
      const res = await call('POST', '/api/rides', { as: people.fatme, body })
      assert.equal(res.status, 400)
      assert.ok(res.body.fields.date)
    }
    const res = await call('POST', '/api/rides', { as: people.fatme, body: newRide({ seatsOffered: 1.5, price: 2.555 }) })
    assert.ok(res.body.fields.offeredSeats)
    assert.ok(res.body.fields.price)
  })

  it('refuses wrong types for seats and price, and never answers 500', async () => {
    for (const bad of [{ seatsOffered: '3' }, { seatsOffered: [3] }, { price: true }, { price: [1] }, { notes: 5 }, { from: ['x'] }, { departsAt: 12345 }]) {
      const res = await call('POST', '/api/rides', { as: people.fatme, body: newRide(bad) })
      assert.equal(res.status, 400, JSON.stringify(bad))
      assert.ok(res.body.fields)
    }
    assert.equal(await Ride.countDocuments(), 0)
  })
})

describe('PATCH /api/rides/:id', () => {
  it('lets only the driver edit, and keeps riders and pickup', async () => {
    const ride = await makeRide({ requests: [{ rider: people.hana.id, seats: 1, status: 'accepted' }] })
    const other = await call('PATCH', `/api/rides/${ride.id}`, { as: people.fatme, body: newRide() })
    assert.equal(other.status, 403)

    const res = await call('PATCH', `/api/rides/${ride.id}`, { as: people.karim, body: newRide({ price: 2 }) })
    assert.equal(res.status, 200)
    assert.equal(res.body.price, 2)
    assert.equal(res.body.pickup, 'Jbeil')
    assert.equal(res.body.requests[0].rider.name, 'Hana Ali')
    assert.equal(res.body.requests[0].status, 'accepted')
  })

  it('never offers fewer seats than are already accepted', async () => {
    const ride = await makeRide({ requests: [{ rider: people.hana.id, seats: 2, status: 'accepted' }] })
    const res = await call('PATCH', `/api/rides/${ride.id}`, { as: people.karim, body: newRide({ seatsOffered: 1 }) })
    assert.equal(res.status, 400)
    assert.match(res.body.fields.offeredSeats, /already accepted/)
  })

  it('keeps a seeded 5-seat ride editable', async () => {
    const ride = await makeRide({ seatsOffered: 5 })
    const res = await call('PATCH', `/api/rides/${ride.id}`, { as: people.karim, body: newRide({ seatsOffered: 5 }) })
    assert.equal(res.status, 200)
  })

  it('offers new seats to the queue, and queues waiting requests when the car becomes full', async () => {
    const full = await makeRide({
      seatsOffered: 1,
      requests: [
        { rider: people.hana.id, seats: 1, status: 'accepted' },
        { rider: people.owen.id, seats: 1, status: 'waitlisted' },
      ],
    })
    const more = await call('PATCH', `/api/rides/${full.id}`, { as: people.karim, body: newRide({ seatsOffered: 2 }) })
    assert.deepEqual(more.body.requests.map((r) => r.status), ['accepted', 'pending'])

    const open = await makeRide({
      seatsOffered: 3,
      departsAt: inHours(48),
      requests: [
        { rider: people.hana.id, seats: 1, status: 'accepted' },
        { rider: people.owen.id, seats: 1, status: 'pending' },
      ],
    })
    const fewer = await call('PATCH', `/api/rides/${open.id}`, { as: people.karim, body: newRide({ seatsOffered: 1, departsAt: inHoursIso(48) }) })
    assert.deepEqual(fewer.body.requests.map((r) => r.status), ['accepted', 'waitlisted'])
  })

  it('refuses a new time that clashes with another seat an accepted rider holds', async () => {
    const ride = await makeRide({ requests: [{ rider: people.hana.id, seats: 1, status: 'accepted' }] })
    await makeRide({ driver: people.fatme.id, departsAt: inHours(50), requests: [{ rider: people.hana.id, seats: 1, status: 'accepted' }] })
    const res = await call('PATCH', `/api/rides/${ride.id}`, { as: people.karim, body: newRide({ departsAt: inHoursIso(49) }) })
    assert.equal(res.status, 409)
    assert.equal((await Ride.findById(ride.id)).departsAt.getTime(), ride.departsAt.getTime())
  })

  it('refuses an edit when a request changed after the ride was read, instead of overselling', async () => {
    const ride = await makeRide({
      seatsOffered: 4,
      requests: [
        { rider: people.hana.id, seats: 2, status: 'accepted' },
        { rider: people.owen.id, seats: 2, status: 'pending' },
      ],
    })
    // The edit reads the ride, then the driver accepts Owen in another tab before the edit saves
    const stale = await Ride.findById(ride.id)
    await Ride.updateOne({ _id: ride._id }, { $set: { 'requests.1.status': 'accepted' } })
    const findById = Ride.findById
    Ride.findById = async () => stale
    let res
    try {
      res = await call('PATCH', `/api/rides/${ride.id}`, { as: people.karim, body: newRide({ seatsOffered: 3 }) })
    } finally {
      Ride.findById = findById
    }
    assert.equal(res.status, 409)
    const stored = await Ride.findById(ride.id)
    assert.equal(stored.seatsOffered, 4)
    assert.deepEqual(stored.requests.map((r) => r.status), ['accepted', 'accepted'])
  })

  it('makes an accept that read the ride before an edit fail instead of overselling', async () => {
    const ride = await makeRide({
      seatsOffered: 4,
      requests: [
        { rider: people.hana.id, seats: 2, status: 'accepted' },
        { rider: people.owen.id, seats: 1, status: 'pending' },
      ],
    })
    const stale = await Ride.findById(ride.id) // what the accept route read
    const res = await call('PATCH', `/api/rides/${ride.id}`, { as: people.karim, body: newRide({ seatsOffered: 2 }) })
    assert.deepEqual(res.body.requests.map((r) => r.status), ['accepted', 'waitlisted'])

    stale.requests[1].status = 'accepted'
    await assert.rejects(stale.save(), { name: 'VersionError' })
    const stored = await Ride.findById(ride.id)
    assert.deepEqual(stored.requests.map((r) => r.status), ['accepted', 'waitlisted'])
  })

  it('refuses cancelled and departed rides, and unknown ids', async () => {
    const cancelled = await makeRide({ cancelled: true })
    assert.equal((await call('PATCH', `/api/rides/${cancelled.id}`, { as: people.karim, body: newRide() })).status, 409)
    const departed = await makeRide({ departsAt: inHours(-1) })
    assert.equal((await call('PATCH', `/api/rides/${departed.id}`, { as: people.karim, body: newRide() })).status, 409)
    assert.equal((await call('PATCH', '/api/rides/not-an-id', { as: people.karim, body: newRide() })).status, 404)
    assert.equal((await call('PATCH', `/api/rides/${new mongoose.Types.ObjectId()}`, { as: people.karim, body: newRide() })).status, 404)
  })
})

describe('GET /api/me/rides', () => {
  it('needs a token', async () => {
    assert.equal((await call('GET', '/api/me/rides')).status, 401)
  })

  it("lists only the driver's upcoming, active rides, soonest first, with riders' names, notes and whether each can be accepted", async () => {
    await makeRide({ from: 'Later', departsAt: inHours(30) })
    await makeRide({
      from: 'Sooner', departsAt: inHours(5), seatsOffered: 1,
      requests: [
        { rider: people.hana.id, seats: 1, status: 'pending', message: 'by the gate' },
        { rider: people.owen.id, seats: 2, status: 'pending' },
      ],
    })
    await makeRide({ from: 'Cancelled', cancelled: true })
    await makeRide({ from: 'Gone', departsAt: inHours(-1) })
    await makeRide({ from: 'Not mine', driver: people.fatme.id })

    const res = await call('GET', '/api/me/rides', { as: people.karim })
    assert.equal(res.status, 200)
    assert.deepEqual(res.body.map((r) => r.from), ['Sooner', 'Later'])
    const [hana, owen] = res.body[0].requests
    assert.equal(hana.rider.name, 'Hana Ali')
    assert.equal(hana.message, 'by the gate')
    assert.deepEqual(hana.canAccept, { ok: true })
    assert.equal(owen.canAccept.ok, false)
  })
})
