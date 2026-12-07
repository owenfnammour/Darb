// Calls for the Ride detail and Driver profile pages (server/src/routes/rideDetail.js and drivers.js).
import { apiFetch } from './authApi.js'

// The API names the people "driver" and "rider"; the seat rules and components read driverId and
// riderId. A rider is an object ({ id, name, initials }), a bare id, or null when it is hidden.
function riderIdOf(request) {
  const { rider } = request
  if (!rider) return null
  return typeof rider === 'string' ? rider : rider.id
}

export function rideFromApi(ride) {
  return {
    ...ride,
    driverId: ride.driver.id,
    requests: ride.requests.map((request) => ({ ...request, riderId: riderIdOf(request) })),
  }
}

export async function getRide(id, signal) {
  return rideFromApi(await apiFetch(`/api/rides/${id}`, { signal }))
}

// { driver, upcoming: [ride] }
export async function getDriver(id, signal) {
  const { driver, upcoming } = await apiFetch(`/api/drivers/${id}`, { signal })
  return { driver, upcoming: upcoming.map(rideFromApi) }
}

// Ask for seats (or a place in the queue when the ride is full)
export function requestSeat(rideId, { seats, message }) {
  return apiFetch(`/api/rides/${rideId}/requests`, { method: 'POST', body: { seats, message } })
}

// The driver's answer: status is "accepted" or "declined"
export function answerRequest(rideId, requestId, status) {
  return apiFetch(`/api/rides/${rideId}/requests/${requestId}`, { method: 'PATCH', body: { status } })
}

export function cancelRide(rideId) {
  return apiFetch(`/api/rides/${rideId}/cancel`, { method: 'POST' })
}
