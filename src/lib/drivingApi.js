// Calls for Post a ride and My rides: Driving (server/src/routes/driving.js).
// Accepting, declining and cancelling use answerRequest and cancelRide from rideApi.js.
import { apiFetch } from './authApi.js'
import { formToRide } from './rideForm.js'
import { rideFromApi } from './rideApi.js'

// My upcoming rides as their driver, with every rider's name and note
export async function getMyRides(signal) {
  const rides = await apiFetch('/api/me/rides', { signal })
  return rides.map(rideFromApi)
}

// Post a new ride from the form's values. A 400 carries one message per form field (error.fields).
export async function postRide(values) {
  return rideFromApi(await apiFetch('/api/rides', { method: 'POST', body: formToRide(values) }))
}

export async function editRide(rideId, values) {
  return rideFromApi(await apiFetch(`/api/rides/${rideId}`, { method: 'PATCH', body: formToRide(values) }))
}
