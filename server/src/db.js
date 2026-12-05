import mongoose from 'mongoose'

// Connects to MongoDB Atlas once when the server starts.
export async function connectDB() {
  const uri = process.env.MONGODB_URI
  if (!uri) {
    throw new Error('MONGODB_URI is missing. Copy .env.example to .env and fill it in.')
  }

  await mongoose.connect(uri)
  console.log(`MongoDB connected: ${mongoose.connection.name}`)
}
