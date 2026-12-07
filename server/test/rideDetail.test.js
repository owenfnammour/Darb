// Tests for the ride detail and driver profile routes. They run against a throwaway in-memory
// MongoDB, so nothing touches the real database:  cd server && npm test
import { before, after, beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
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
let people // { karim, fatme, hana, owen, marc }

const HOUR = 60 * 60 * 1000
const inHours = (h) => new Date(Date.now() + h * HOUR)
const tokenFor = (user) => jwt.sign({ sub: user.id }, process.env.JWT_SECRET)

async function call(method, path, { as, body } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  if (as) headers.Authorization = `Bearer ${tokenFor(as)}`
  const res = await fetch(`${base}${path}`, { method, headers, body: body && JSON.stringify(body) })
  return { status: res.status, body: await res.json() }
}

async function makeRide(overrides = {}) {
  return Ride.create({
    from: 'Jbeil', to: 'Byblos campus', departsAt: inHours(24), price: 4, seatsOffered: 4,
    pickup: 'By the Total station', driver: people.karim.id, requests: [], ...overrides,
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
  const names = { karim: 'Karim Hawa', fatme: 'Fatme Akar', hana: 'Hana Ali', owen: 'Owen Nammour', marc: 'Marc Hebbo' }
  people = {}
  for (const [key, name] of Object.entries(names)) {
    people[key] = await User.create({ name, email: `${key}@lau.edu`, passwordHash: 'not-a-real-hash' })
  }
})

describe('GET /api/rides/:id', () => {
  it('shows a signed-out visitor the ride without private details', async () => {
    const ride = await makeRide({
      requests: [
        { rider: people.hana.id, seats: 1, status: 'accepted', message: 'private note' },
        { rider: people.owen.id, seats: 1, status: 'waitlisted' },
        { rider: people.marc.id, seats: 1, status: 'declined' },
      ],
    })
    const { status, body } = await call('GET', `/api/rides/${ride.id}`)

    assert.equal(status, 200)
    assert.equal(body.driver.name, 'Karim Hawa')
    assert.equal(JSON.stringify(body).includes('@lau.edu'), false, 'no email anywhere')
    assert.equal(JSON.stringify(body).includes('private note'), false, 'no messages')
    assert.equal(body.requests.length, 2, 'declined requests of others are left out')
    assert.equal(body.requests.find((r) => r.status === 'accepted').rider, null, 'accepted riders stay anonymous')
    assert.equal(body.requests.find((r) => r.status === 'waitlisted').rider.name, 'Owen Nammour', 'the queue is public')
  })

  it('shows the driver every request, with the notes and whether each can be accepted', async () => {
    const ride = await makeRide({ requests: [{ rider: people.hana.id, seats: 2, status: 'pending', message: 'hi' }] })
    const { body } = await call('GET', `/api/rides/${ride.id}`, { as: people.karim })

    assert.equal(body.requests[0].message, 'hi')
    assert.equal(body.requests[0].rider.name, 'Hana Ali')
    assert.deepEqual(body.requests[0].canAccept, { ok: true })
  })

  it('tells a rider when another ride of theirs is within three hours', async () => {
    await makeRide({ departsAt: inHours(48), driver: people.fatme.id, requests: [{ rider: people.hana.id, seats: 1, status: 'accepted' }] })
    const ride = await makeRide({ departsAt: inHours(50) })

    const { body } = await call('GET', `/api/rides/${ride.id}`, { as: people.hana })
    assert.ok(body.conflictsWith)
    const far = await makeRide({ departsAt: inHours(60) })
    assert.equal((await call('GET', `/api/rides/${far.id}`, { as: people.hana })).body.conflictsWith, null)
  })

  it('copes with deleted accounts: no driver is a 404, a missing rider is skipped', async () => {
    const ride = await makeRide({
      requests: [
        { rider: people.hana.id, seats: 1, status: 'waitlisted' },
        { rider: people.owen.id, seats: 1, status: 'pending' },
      ],
    })
    await User.deleteOne({ _id: people.hana.id })
    const shown = await call('GET', `/api/rides/${ride.id}`, { as: people.karim })
    assert.equal(shown.status, 200)
    assert.deepEqual(shown.body.requests.map((r) => r.rider.name), ['Owen Nammour'])

    await User.deleteOne({ _id: people.karim.id })
    assert.equal((await call('GET', `/api/rides/${ride.id}`, { as: people.owen })).status, 404)
  })

  it('answers 404 for an unknown or malformed id', async () => {
    assert.equal((await call('GET', `/api/rides/${new mongoose.Types.ObjectId()}`)).status, 404)
    assert.equal((await call('GET', '/api/rides/nope')).status, 404)
  })
})

describe('POST /api/rides/:id/requests', () => {
  it('needs a token', async () => {
    const ride = await makeRide()
    assert.equal((await call('POST', `/api/rides/${ride.id}/requests`, { body: { seats: 1 } })).status, 401)
  })

  it('creates a pending request', async () => {
    const ride = await makeRide()
    const { status, body } = await call('POST', `/api/rides/${ride.id}/requests`, { as: people.hana, body: { seats: 2, message: ' hello ' } })
    assert.equal(status, 201)
    assert.equal(body.request.status, 'pending')
    assert.equal(body.request.message, 'hello')
  })

  it('puts a request on a full ride in the queue', async () => {
    const ride = await makeRide({ seatsOffered: 1, requests: [{ rider: people.owen.id, seats: 1, status: 'accepted' }] })
    const { body } = await call('POST', `/api/rides/${ride.id}/requests`, { as: people.hana, body: { seats: 1 } })
    assert.equal(body.request.status, 'waitlisted')
  })

  it('rejects bad input and break-the-rule requests', async () => {
    const ride = await makeRide({ seatsOffered: 2 })
    const ask = (as, body) => call('POST', `/api/rides/${ride.id}/requests`, { as, body })

    assert.equal((await ask(people.hana, { seats: 3 })).status, 400, 'more seats than are left')
    assert.equal((await ask(people.hana, { seats: 0 })).status, 400)
    assert.equal((await ask(people.hana, { seats: 'two' })).status, 400)
    assert.equal((await ask(people.hana, { seats: 1, message: 'x'.repeat(141) })).status, 400)
    assert.equal((await ask(people.karim, { seats: 1 })).status, 403, 'a driver cannot ride their own car')

    assert.equal((await ask(people.hana, { seats: 1 })).status, 201)
    assert.equal((await ask(people.hana, { seats: 1 })).status, 409, 'only one live request per ride')
  })

  it('refuses a rider who holds a seat on a ride within three hours', async () => {
    await makeRide({ departsAt: inHours(30), driver: people.fatme.id, requests: [{ rider: people.hana.id, seats: 1, status: 'accepted' }] })
    const ride = await makeRide({ departsAt: inHours(32) })
    const { status, body } = await call('POST', `/api/rides/${ride.id}/requests`, { as: people.hana, body: { seats: 1 } })
    assert.equal(status, 409)
    assert.match(body.error, /three hours/)
  })

  it('refuses cancelled and departed rides', async () => {
    const cancelled = await makeRide({ cancelled: true })
    const gone = await makeRide({ departsAt: inHours(-2) })
    assert.equal((await call('POST', `/api/rides/${cancelled.id}/requests`, { as: people.hana, body: { seats: 1 } })).status, 409)
    assert.equal((await call('POST', `/api/rides/${gone.id}/requests`, { as: people.hana, body: { seats: 1 } })).status, 409)
  })
})

describe('PATCH /api/rides/:id/requests/:requestId', () => {
  const decide = (ride, request, as, status) =>
    call('PATCH', `/api/rides/${ride.id}/requests/${request.id}`, { as, body: { status } })

  it('lets only the driver answer', async () => {
    const ride = await makeRide({ requests: [{ rider: people.hana.id, seats: 1, status: 'pending' }] })
    const request = ride.requests[0]
    assert.equal((await decide(ride, request, undefined, 'accepted')).status, 401)
    assert.equal((await decide(ride, request, people.hana, 'accepted')).status, 403, 'a rider cannot accept themself')
    assert.equal((await decide(ride, request, people.fatme, 'accepted')).status, 403)
    assert.equal((await decide(ride, request, people.karim, 'maybe')).status, 400)
    assert.equal((await decide(ride, request, people.karim, 'accepted')).status, 200)
    assert.equal((await decide(ride, request, people.karim, 'declined')).status, 409, 'already answered')
  })

  it('never lets accepted seats go over the seats offered', async () => {
    const ride = await makeRide({
      seatsOffered: 2,
      requests: [
        { rider: people.hana.id, seats: 1, status: 'accepted' },
        { rider: people.owen.id, seats: 2, status: 'pending' },
      ],
    })
    const { status, body } = await decide(ride, ride.requests[1], people.karim, 'accepted')
    assert.equal(status, 409)
    assert.match(body.error, /Only 1 seat left/)
  })

  it('lets only one of two accepts at the same moment take the last seat', async () => {
    const ride = await makeRide({
      seatsOffered: 1,
      requests: [
        { rider: people.hana.id, seats: 1, status: 'pending' },
        { rider: people.owen.id, seats: 1, status: 'pending' },
      ],
    })
    const answers = await Promise.all([
      decide(ride, ride.requests[0], people.karim, 'accepted'),
      decide(ride, ride.requests[1], people.karim, 'accepted'),
    ])
    assert.deepEqual(answers.map((a) => a.status).sort(), [200, 409])
    const after = await Ride.findById(ride.id)
    assert.equal(after.requests.filter((r) => r.status === 'accepted').length, 1, 'the car is never oversold')
  })

  it('closes the ride when the last seat is accepted: pending riders join the queue', async () => {
    const ride = await makeRide({
      seatsOffered: 2,
      requests: [
        { rider: people.hana.id, seats: 2, status: 'pending' },
        { rider: people.owen.id, seats: 1, status: 'pending' },
      ],
    })
    await decide(ride, ride.requests[0], people.karim, 'accepted')
    const after = await Ride.findById(ride.id)
    assert.deepEqual(after.requests.map((r) => r.status), ['accepted', 'waitlisted'])
  })

  it('refuses a rider who already holds a seat within three hours', async () => {
    await makeRide({ departsAt: inHours(30), driver: people.fatme.id, requests: [{ rider: people.hana.id, seats: 1, status: 'accepted' }] })
    const ride = await makeRide({ departsAt: inHours(31), requests: [{ rider: people.hana.id, seats: 1, status: 'pending' }] })
    const { status } = await decide(ride, ride.requests[0], people.karim, 'accepted')
    assert.equal(status, 409)
  })

  it('offers freed seats to the queue after a decline', async () => {
    const ride = await makeRide({
      seatsOffered: 2,
      requests: [
        { rider: people.hana.id, seats: 2, status: 'pending' },
        { rider: people.owen.id, seats: 1, status: 'waitlisted' },
        { rider: people.marc.id, seats: 1, status: 'waitlisted' },
      ],
    })
    // The car is not full (nothing accepted), so declining Hana frees 2 seats for the line
    await decide(ride, ride.requests[0], people.karim, 'declined')
    const after = await Ride.findById(ride.id)
    assert.deepEqual(after.requests.map((r) => r.status), ['declined', 'pending', 'pending'])
  })
})

describe('POST /api/rides/:id/cancel', () => {
  it('lets only the driver cancel, once', async () => {
    const ride = await makeRide()
    assert.equal((await call('POST', `/api/rides/${ride.id}/cancel`)).status, 401)
    assert.equal((await call('POST', `/api/rides/${ride.id}/cancel`, { as: people.hana })).status, 403)
    assert.equal((await call('POST', `/api/rides/${ride.id}/cancel`, { as: people.karim })).status, 200)
    assert.equal((await call('POST', `/api/rides/${ride.id}/cancel`, { as: people.karim })).status, 409)
    assert.equal((await call('GET', `/api/rides/${ride.id}`)).body.cancelled, true)
  })
})

describe('GET /api/drivers/:id', () => {
  it('returns the profile, honest stats and upcoming rides, with no contact details', async () => {
    await makeRide({ departsAt: inHours(-48), requests: [{ rider: people.hana.id, seats: 2, status: 'accepted' }] })
    await makeRide({ departsAt: inHours(-24), cancelled: true })
    await makeRide({ departsAt: inHours(24), requests: [{ rider: people.hana.id, seats: 1, status: 'pending' }] })

    const { status, body } = await call('GET', `/api/drivers/${people.karim.id}`, { as: people.hana })
    assert.equal(status, 200)
    assert.equal(body.driver.ridesDriven, 1, 'a cancelled ride is not driven')
    assert.equal(body.driver.seatsShared, 2)
    assert.equal(body.driver.onTime, null)
    assert.equal(body.upcoming.length, 1)
    assert.equal(body.upcoming[0].requests[0].rider, people.hana.id, 'the viewer sees their own seat')
    assert.equal(JSON.stringify(body).includes('@lau.edu'), false)
    assert.equal(JSON.stringify(body).includes('passwordHash'), false)
  })

  it('answers 404 for someone who does not exist', async () => {
    assert.equal((await call('GET', `/api/drivers/${new mongoose.Types.ObjectId()}`)).status, 404)
    assert.equal((await call('GET', '/api/drivers/nope')).status, 404)
  })
})
