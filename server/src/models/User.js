// User model (auth, customers and technicians modules): every account — customer,
// technician or admin — with a hashed password (bcrypt) and role.
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

export const ROLES = ['customer', 'technician', 'admin'];

const addressSchema = new mongoose.Schema(
  {
    line1: { type: String, trim: true },
    area: { type: String, trim: true },
    city: { type: String, trim: true, default: 'Lahore' },
  },
  { _id: false },
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, trim: true },
    passwordHash: { type: String, select: false },
    googleId: { type: String, unique: true, sparse: true, select: false },
    role: { type: String, enum: ROLES, default: 'customer', index: true },
    // 'whatsapp' = created from a WhatsApp chat (placeholder email, no password login yet).
    source: { type: String, enum: ['web', 'whatsapp'], default: 'web' },
    address: addressSchema,
    avatarUrl: String,
    isActive: { type: Boolean, default: true },
    whatsappOptOut: { type: Boolean, default: false }, // true after the customer replies STOP on WhatsApp (START clears it)
    // The visit whose location pin we asked this customer to share on WhatsApp (set with the ETA
    // message); the incoming WhatsApp workflow forwards the pin to that visit's technician.
    awaitingLocationFor: {
      appointment: { type: mongoose.Schema.Types.ObjectId, ref: 'Appointment' },
      requestedAt: Date,
    },
    lastLoginAt: Date,
  },
  { timestamps: true },
);

// Hashes a plain password with bcrypt and stores the hash.
userSchema.methods.setPassword = async function setPassword(plain) {
  this.passwordHash = await bcrypt.hash(plain, 10);
};

// Checks a plain password against the stored hash.
userSchema.methods.comparePassword = function comparePassword(plain) {
  if (!this.passwordHash) return false;
  return bcrypt.compare(plain, this.passwordHash);
};

// Never send the password hash to the client.
userSchema.set('toJSON', {
  transform(doc, ret) {
    delete ret.passwordHash;
    delete ret.googleId;
    delete ret.__v;
    return ret;
  },
});

export default mongoose.model('User', userSchema);
