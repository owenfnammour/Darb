import mongoose from 'mongoose'

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    // unique
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // Only the hash is stored and false att means it is left out unless asked for explicitely.
    passwordHash: { type: String, required: true, select: false },
    major: { type: String, default: '' },
    routine: { type: String, default: '' },
  },
  { timestamps: true },
)

// "Owen Nammour" => "ON" computed not stored
userSchema.virtual('initials').get(function () {
  return this.name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('')
})


userSchema.set('toJSON', {
  virtuals: true,
  transform(doc, ret) {
    delete ret._id
    delete ret.__v
    delete ret.passwordHash
    return ret
  },
})

export default mongoose.model('User', userSchema)
