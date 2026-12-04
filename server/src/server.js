import 'dotenv/config' // loads server/.env into process.env
import app from './app.js'

const PORT = process.env.PORT ?? 4000

app.listen(PORT, () => {
  console.log(`API listening on http://localhost:${PORT}`)
})
