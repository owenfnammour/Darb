// Calls for the Riding tab (server/src/routes/riding.js).
import { apiFetch } from './authApi.js'

// The API names the people "driver" and "rider"; the Phase 1 code reads driverId and riderId
function toFrontEnd(ride) {
  return {
    ...ride,
    driverId: ride.driver.id,
    requests: ride.requests.map((request) => ({ ...request, riderId: request.rider })),
  }
}

// Every upcoming ride I asked to join
export async function getMyRequests(signal) {
  const rides = await apiFetch('/api/me/requests', { signal })
  return rides.map(toFrontEnd)
}

// Withdraw, give up my seat, or leave the queue
export function leaveRide(rideId, requestId) {
  return apiFetch(`/api/rides/${rideId}/requests/${requestId}`, { method: 'DELETE' })
}
