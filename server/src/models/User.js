import mongoose from 'mongoose';
import { ROLES } from '../constants/roles.js';

const userSchema = new mongoose.Schema({ fullName: { type: String, required: true }, email: { type: String, required: true, unique: true, lowercase: true }, role: { type: String, enum: Object.values(ROLES), required: true }, accountStatus: { type: String, enum: ['active', 'inactive'], default: 'active' } }, { timestamps: true });
export default mongoose.model('User', userSchema);
