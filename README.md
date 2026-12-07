# Darb — Seats going your way

Darb is a campus ride board for university students. Students who drive to campus post the trips they are already making and the seats they have spare; students without a car find a ride going their way and ask for a seat.

It is not a taxi service. The driver decides who rides, and whatever the trip costs is settled between the people in the car.

## How it works

1. **Post the trip you are making.** Where from, where to, when, how many seats are free, and the price per seat.
2. **Riders ask, the driver chooses.** Requests go to the driver, who accepts or declines each one.
3. **Seats can never oversell.** The moment the last seat is accepted, the ride closes to new requests. Anyone still waiting joins a queue and is offered a seat if one frees up.

### The house rule

- Accepted seats can never exceed the seats the driver offered.
- A rider cannot hold accepted seats on two rides that leave within three hours of each other.

Seats remaining is always calculated from the accepted requests and never stored.

## Features

- **Home**: route search and the rides leaving soonest.
- **Find a ride**: filter by route, day, seats needed and max price. Results are grouped by day and split into pages, and the filters stay in the address so a search can be shared or refreshed.
- **Ride detail**: a different view for the driver, for another signed-in student and for someone signed out, plus the waiting queue when a ride is full.
- **Driver profile**: who you would be riding with and their other trips.
- **Post a ride**: a form with validation that warns before you leave with unsaved changes.
- **My rides**: the trips you drive and the requests waiting on you, and where you stand on other people's trips.
- **Sign in and register.**
- **The seat counter**: the signature component, a row of seats that shows taken, free, pending and your own seat at a glance.

Every page that loads data handles four states: loading, empty, error and populated. Every page works on a phone at 390px wide.

## Tech stack

| Tool | Used for |
|---|---|
| [React 19](https://react.dev) | User interface |
| [React Router 7](https://reactrouter.com) | Pages and navigation |
| [Tailwind CSS 4](https://tailwindcss.com) | Styling, through the `@tailwindcss/vite` plugin |
| [Vite 8](https://vite.dev) | Dev server and production build |
| [ESLint 10](https://eslint.org) | Linting, with the React Hooks and React Refresh plugins |
| Git and GitHub | Version control, branches and pull requests |
| Node.js + [Express 5](https://expressjs.com) | The API, in `server/` |
| [MongoDB Atlas](https://www.mongodb.com/atlas) + [Mongoose](https://mongoosejs.com) | The database |
| [bcryptjs](https://www.npmjs.com/package/bcryptjs) | Hashing passwords |

## Getting started

You need [Node.js](https://nodejs.org) 20.19 or newer and a free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster. Run the two halves in two terminals:

```bash
git clone https://github.com/owenfnammour/Darb.git
cd Darb

# 1. The API (http://localhost:4000)
cd server
npm install
cp .env.example .env    # then fill in the values in .env
npm run seed            # loads the sample data
npm run dev

# 2. The front end (http://localhost:5173), in a second terminal from Darb/
npm install
npm run dev
```

**`npm run seed` !! deletes every user and ride before loading the sample data.** Use it for development and demos only. Every sample password is `password123`.

### Environment variables

| File | Variable | What it is for |
|---|---|---|
| `server/.env` | `PORT` | Port the API listens on (default `4000`) |
| `server/.env` | `CLIENT_ORIGIN` | Front-end address allowed to call the API (CORS), e.g. `http://localhost:5173` |
| `server/.env` | `MONGODB_URI` | MongoDB Atlas connection string, ending in `/darb`. **Secret.** |
| `server/.env` | `JWT_SECRET` | Signs and checks login tokens. Any long random text. **Secret.** |
| `server/.env` | `JWT_EXPIRES_IN` | How long a login lasts, e.g. `1d` |
| `.env` | `VITE_API_URL` | Address of the API. Optional locally (defaults to `http://localhost:4000`) |

Neither `.env` is committed. Copy the `.env.example` next to each one.

| Command | What it does |
|---|---|
| `npm run dev` | Starts the dev server with hot reload |
| `npm run build` | Builds the production version into `dist/` |
| `npm run preview` | Serves the production build locally |
| `npm run lint` | Checks the code with ESLint |
| `npm run test:driving` | Runs the Post and Driving tests with Node's built-in test runner (no browser download) |

## Post a ride and Driving

Post trips at `/post`, edit at `/post?edit=ID` or `/ride/:id/edit`, and review requests at `/my-rides/driving`. Drivers can accept, decline, edit, and cancel before departure. Cancellation and declining a request ask for confirmation.

Rides are saved through the API (`POST /api/rides`, `PATCH /api/rides/:id`) and Driving loads `GET /api/me/rides`; accept, decline and cancel use the Ride detail routes. The form checks the real current time, and the server checks again with the same `validateRide`. Form dates use Asia/Beirut (including daylight saving) and are stored as ISO instants. A car seats 4 passengers, or more when the ride being edited already offers more.


## Project structure

```
src/
├── components/   Reusable pieces: header, footer, ride card, seat counter, buttons, status pills
├── pages/        One file per screen: Home, Browse, Ride detail, Driver profile
├── context/      Who is signed in (AuthProvider and useAuth)
├── lib/          Plain logic: api.js (calls to the API), form validation, the fake auth API, riding statuses, ride rules
├── state/        App-wide state: rides and the current viewer (React context)
├── data/         Sample rides and users, and the seat rules
├── hooks/        Shared hooks, e.g. useApiRides (loads rides from the API)
├── App.jsx       Routes
└── main.jsx      Entry point

server/src/
├── server.js     Connects to the database, then starts the API
├── app.js        Middleware, routes and error handlers, in order
├── db.js         MongoDB connection
├── seed.js       Sample data loader
├── models/       User and Ride schemas
├── routes/       API routes
├── middleware/   Request logger, 404 and error handler
└── utils/        HttpError (an error with a status code)
```


## API

Every error comes back as `{ "error": "message" }` with one of these codes: `400` bad request, `401` not signed in, `403` signed in but not allowed, `404` not found, `409` already exists, `500` server error.

| Method | Path | Token | Request | Returns |
|---|---|---|---|---|
| `GET` | `/api/health` | No | Nothing | `200` `{ "ok": true }` |
| `GET` | `/api/rides` | No | Nothing | `200` array of upcoming rides, soonest first. `500` if the database is down. |
| `POST` | `/api/auth/register` | No | `{ name, email, password, password2 }` | `201` `{ token, user }`. `400` `{ error, fields }` with one message per field. `409` email already has an account. |
| `POST` | `/api/auth/login` | No | `{ email, password }` | `200` `{ token, user }`. `400` a box is empty. `401` wrong email or password (same message for both). |
| `GET` | `/api/auth/me` | Yes | Nothing | `200` `{ user }` for the token. `401` no token, or it is expired or invalid. |
| `GET` | `/api/me/requests` | Yes | Nothing | `200` array of upcoming rides the user asked to join (cancelled ones included), soonest first, same shape as `GET /api/rides` without riders' messages. `401`. |
| `DELETE` | `/api/rides/:rideId/requests/:requestId` | Yes | Nothing | `200` `{ request }` now `withdrawn`. `401`. `403` the request belongs to someone else. `404` no such ride or request. `409` already closed, or the ride has left. `400` malformed id. |
| `GET` | `/api/rides/:id` | Optional | Nothing | `200` the ride with its car, driver and requests, filtered for whoever is looking (see below). `404` unknown or malformed id. |
| `POST` | `/api/rides/:id/requests` | Yes | `{ seats, message }` | `201` `{ request }`, `pending`, or `waitlisted` when the car is full. `400` bad seats or message over 140 characters. `403` your own ride. `409` cancelled, departed, already requested, or you hold a seat on a ride within three hours. |
| `PATCH` | `/api/rides/:id/requests/:requestId` | Yes | `{ status: "accepted" | "declined" }` | `200` `{ request }`. `403` not the driver. `409` not pending, would overfill the car, or the rider has a seat within three hours. |
| `POST` | `/api/rides/:id/cancel` | Yes | Nothing | `200` the cancelled ride. `403` not the driver. `409` already cancelled or departed. |
| `POST` | `/api/rides` | Yes | `{ from, to, departsAt, seatsOffered, price, notes }` | `201` the new ride, as its driver sees it. `400` `{ error, fields }` with one message per form field (`origin`, `destination`, `date`, `time`, `offeredSeats`, `price`, `notes`). |
| `PATCH` | `/api/rides/:id` | Yes | Same as `POST /api/rides` | `200` the updated ride. `400` `{ error, fields }`, including fewer seats than are already accepted. `403` not the driver. `404` unknown or malformed id. `409` cancelled, departed, the new time clashes with another seat an accepted rider holds, or the ride changed at the same moment. |
| `GET` | `/api/me/rides` | Yes | Nothing | `200` the user's upcoming, not-cancelled rides as their driver, soonest first, shaped like `GET /api/rides/:id` for the driver (riders' names, notes, and `canAccept` on each pending request). `401`. |
| `GET` | `/api/drivers/:id` | Optional | Nothing | `200` `{ driver, upcoming }`: name, major, routine, member since, rides driven, seats shared, and upcoming rides. No email or phone. `404` unknown id. |

*Each member adds their own routes to this table.*

**`GET /api/rides`** returns rides that are not cancelled, have not left yet and still have a driver. Each ride looks like:

```json
{
  "id": "...", "from": "Jbeil", "to": "Byblos campus",
  "departsAt": "2026-12-06T05:30:00.000Z", "price": 4, "seatsOffered": 5,
  "pickup": "...", "notes": "...", "cancelled": false,
  "driver": { "id": "...", "name": "Karim Hawa", "initials": "KH" },
  "requests": [{ "id": "...", "seats": 1, "status": "accepted" }]
}
```

Riders' ids and messages, and drivers' emails, are left out on purpose. Filtering by route, day, seats and price is done in the browser.

**Signing in.** Register and login answer with a JSON Web Token. Send it on every call marked "Token: Yes" as the header `Authorization: Bearer <token>`. It holds only the user's id and lasts `JWT_EXPIRES_IN` (1 day). A `user` looks like `{ "id", "name", "email", "major", "routine", "initials" }`; the password hash is never sent.

**Leaving a ride** (`DELETE /api/rides/:rideId/requests/:requestId`) works for a pending request, an accepted seat or a place in the queue. The server loads the ride, finds the request, and answers `403` unless the request's `rider` is the user in the token. The request is kept with status `withdrawn`. If it held an accepted seat, the freed seats are offered to the queue in order: those who fit become `pending`, so the driver still decides.

**Ride detail privacy.** `GET /api/rides/:id` shows the driver every request with the rider's name and message. A rider sees their own request in full; everyone sees the names of people in the queue; other accepted or pending riders appear as `rider: null`, and other people's declined or withdrawn requests are left out. The owner also gets `canAccept` on each pending request, and a signed-in rider with no request gets `conflictsWith` when they already hold a seat within three hours.

**House rules are enforced here, not in the browser:** accepted seats never exceed the seats offered, a rider cannot hold accepted seats on two rides leaving within three hours, freed seats are offered to the queue in order, and a ride that fills up moves its pending requests to the queue. Two edits at once on the same ride answer `409` instead of overwriting each other.

## Database

MongoDB, database `darb`, two collections:

- **users**: `name`, `email` (unique), `passwordHash` (bcrypt, never sent out), `major`, `routine`.
- **rides**: `from`, `to`, `departsAt`, `price`, `seatsOffered`, `pickup`, `notes`, `cancelled`, `driver` → **users**, and `requests`: a list of `{ rider → users, seats, status, message }`. `status` is `pending`, `accepted`, `declined`, `waitlisted` or `withdrawn`.

Relationships: a ride belongs to its driver, and each request belongs to its rider. Requests are stored inside their ride so a ride and its seats are read and updated together. Seats left is never stored: it is calculated from the accepted requests.

## Surface Distribution

| Surface | Owner |
|---|---|
| Home | Owen Nammour |
| Find a ride (Browse) | Owen Nammour |
| Seat counter and shared components | Owen Nammour |
| Ride detail | Saad El Chakra |
| Driver profile | Saad El Chakra |
| Post a ride | Fatme Akar |
| My rides: driving | Fatme Akar |
| My rides: riding | Hana Ali |
| Sign in and register | Hana Ali |

## Member-to-files

| Member | Files |
|---|---|
| Owen Nammour | **Front end:** `pages/Home.jsx`, `pages/Browse.jsx`, `RideCard.jsx`, `RideCardSkeleton.jsx`, `SeatCounter.jsx`, `SeatGlyph.jsx`, `StatusPill.jsx`, `RoadLine.jsx`, `Button.jsx`, `Footer.jsx`, `lib/api.js`, `hooks/useApiRides.js` (shared: `Header.jsx`, `data/seats.js`, `data/rides.js`). **Back end:** `server.js`, `app.js`, `db.js`, `seed.js`, `models/`, `middleware/`, `utils/HttpError.js`, `GET /api/rides` in `routes/rides.js`. |
| Saad El Chakra | **Front end:** `pages/RidePage.jsx`, `pages/DriverPage.jsx`, `pages/NotFound.jsx`, `components/RideActions.jsx`, `components/RequestForm.jsx`, `components/RequestList.jsx`, `components/CarPanel.jsx`, `components/DemoViewerSwitch.jsx`, `components/PageShell.jsx`, `components/PageStates.jsx`, `components/Breadcrumb.jsx`, `components/Avatar.jsx`, `lib/rideApi.js`, `hooks/useApi.js` (shared: `App.jsx`, `Header.jsx`, `state/`, `data/seats.js`, `data/rides.js`, `hooks/usePageState.js`). **Back end:** `routes/rideDetail.js` (`GET /api/rides/:id`, `POST /api/rides/:id/requests`, `PATCH /api/rides/:id/requests/:requestId`, `POST /api/rides/:id/cancel`), `routes/drivers.js` (`GET /api/drivers/:id`), `middleware/optionalAuth.js`, `utils/rideRules.js` (house rule: three-hour conflict, accept check, queue), `test/rideDetail.test.js`. **Deployment:** `.github/workflows/deploy.yml`, `vite.config.js`. |
| Fatme Akar | **Front end:** `pages/PostRidePage.jsx`, `pages/MyRidesDriving.jsx`, `components/RideForm.jsx`, `components/DriverRequests.jsx`, `components/DrivingRideRow.jsx`, `components/ConfirmDialog.jsx`, `lib/rideForm.js` (form rules, shared with the API), `lib/drivingApi.js`, `tests/driving/`. **Back end:** `routes/driving.js` (`POST /api/rides`, `PATCH /api/rides/:id`, `GET /api/me/rides`), `test/driving.test.js`. Accept, decline and cancel reuse `routes/rideDetail.js`. |
| Hana Ali | **Front end:** `pages/SignIn.jsx`, `pages/Register.jsx`, `pages/MyRidesRiding.jsx`, `components/MyRidesTabs.jsx`, `components/riding/RidingRow.jsx`, `components/auth/` (`FormField`, `FormAlert`, `AuthLayout`), `context/AuthProvider.jsx`, `context/authContext.js`, `lib/authApi.js` (token, `apiFetch`), `lib/ridingApi.js`, `lib/validation.js`, `lib/riding.js`, `lib/afterSignIn.js` (shared: `Header.jsx`, `state/Providers.jsx`). **Back end:** `routes/auth.js` (register, login, me), `middleware/requireAuth.js`, `routes/riding.js` (`GET /api/me/requests`, `DELETE /api/rides/:rideId/requests/:requestId`). |

## Problems we hit

- **Old responses could overwrite new ones.** If a user leaves Browse, or presses Try again while rides are still loading, the old request's answer can arrive late and update a page that is gone or replace newer data. Fixed by giving each request an `AbortController` and cancelling it in `useEffect`'s cleanup, so only the newest request updates the page. Cancelled requests (`AbortError`) are ignored, so they are not shown as errors.
- **Two riders taking the last seat at the same moment.** If seats left were stored as a number, or requests kept in their own collection, two accepts arriving together could both read "1 seat left" and both succeed. Handled in the schema design: seats left is never stored, and requests live inside their ride, so a single atomic update on one document can check the seats and save the acceptance together.
- **Atlas refused the connection** after our IP address changed. Fixed by adding my current IP address to the allowed IP addresses that are able to use the Database in Network Access.
- **`GET /api/rides` returned 500** because the User model was never loaded on the server, so Mongoose could not fill in each ride's driver. Fixed by importing the model in the route.
- **Rides could show under the wrong day** because the API sends UTC times and Browse read the date straight from the text. Fixed by converting to local time first.

- **One set of rules on both sides.** The register form and the API must agree on what a valid name, email and password are. Instead of writing the rules twice, the server imports the same `src/lib/validation.js` the forms use, and the leave route counts seats with the same `src/data/seats.js`. That only works because those files are plain JavaScript with no React in them.
- **The login check could not see the password hash.** The User model hides `passwordHash` (`select: false`) so it can never be sent out by mistake, which also meant login got a user with no hash to compare. Fixed by asking for it in that one query only: `.select('+passwordHash')`.
- **A token that expires while the app is open.** Pages kept showing a signed-in user after the token had expired, and every call failed. Now every call goes through `apiFetch`: on a `401` it forgets the token and tells `AuthProvider`, which signs the user out, so the page shows its signed-out version with a Sign in link.
- **The form and the API could disagree on what a valid ride is.** Fixed by having `routes/driving.js` import the form's own `validateRide`, converting the API's `{ from, to, departsAt, ... }` into the form's fields first. The API answers with one message per form field, so a refused ride shows the error under the box the user typed in.
- **Seeded rides became impossible to edit.** Car capacity was looked up by the Phase 1 sample ids (`karim`, `hana`), which no longer match the database ids, so every driver fell back to 4 seats and Karim's 5-seat rides failed validation. Fixed by never letting the capacity drop below the seats the ride already offers.
- **Editing seats left the queue stuck.** Offering more seats did not reach the people waiting, and offering exactly the accepted seats left others pending on a full car. Fixed by running the same `closeIfFull` and `offerFreedSeats` rules after every edit.
- **An edit and an accept at the same moment could oversell the car.** Mongoose only version-checks array changes, so an edit that lowered the seats could save on top of an accept it never saw, or undo it. Fixed by saving the edit with one `updateOne` that only applies if no request changed since the ride was read, and that bumps the version so a stale accept is refused with `409`.

*Each member adds their own.*

## Team

Owen Nammour · Saad Eldin Elchakra · Hana Ali · Fatme Akar

CSC443 Web Programming · Fall 2026
