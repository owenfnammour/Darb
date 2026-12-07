import mongoose from 'mongoose'


const requestSchema = new mongoose.Schema(
  {
    rider: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    seats: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'declined', 'waitlisted', 'withdrawn'],
      default: 'pending',
    },
    message: { type: String, default: '', trim: true },
  },
  { timestamps: true },
)

const rideSchema = new mongoose.Schema(
  {
    from: { type: String, required: true, trim: true },
    to: { type: String, required: true, trim: true },
    departsAt: { type: Date, required: true },
    price: { type: Number, required: true, min: 0 }, // price per seat
    driver: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    seatsOffered: { type: Number, required: true, min: 1 },
    pickup: { type: String, default: '', trim: true },
    notes: { type: String, default: '', trim: true },
    cancelled: { type: Boolean, default: false },
    requests: [requestSchema],
  },
  { timestamps: true },
)

rideSchema.index({ departsAt: 1 })

const clean = {
  virtuals: true,
  transform(doc, ret) {
    delete ret._id
    delete ret.__v
    return ret
  },
}
requestSchema.set('toJSON', clean)
rideSchema.set('toJSON', clean)

export default mongoose.model('Ride', rideSchema)
