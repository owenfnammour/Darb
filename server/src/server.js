import 'dotenv/config'
import app from './app.js'
import { connectDB } from './db.js'

const PORT = process.env.PORT ?? 4000

try {
  await connectDB()
  app.listen(PORT, () => {
    console.log(`API listening on http://localhost:${PORT}`)
  })
} catch (err) {
  console.error('Could not start the API:', err.message)
  process.exit(1)
}
