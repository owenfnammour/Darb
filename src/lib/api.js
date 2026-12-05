const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000'

function toFrontEnd(ride) {
  return {
    ...ride,
    driverId: ride.driver.id,
    requests: ride.requests.map((request) => ({ ...request, riderId: request.rider })),
  }
}

export async function getRides(signal) {
  const res = await fetch(`${API_URL}/api/rides`, { signal })
  const body = await res.json().catch(() => null)
  if (!res.ok) throw new Error(body?.error ?? 'The server did not answer.')
  return body.map(toFrontEnd)
}
