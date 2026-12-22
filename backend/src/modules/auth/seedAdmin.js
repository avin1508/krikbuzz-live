// Creates the admin account from .env when the server starts.
// Safe to run on every start: if the admin already exists, it does nothing.
import bcrypt from 'bcryptjs';
import { env } from '../../config/env.js';
import { User } from './user.model.js';

export async function seedAdmin() {
  const { email, password, name } = env.admin;
  if (!email || !password) {
    console.warn('ADMIN_EMAIL / ADMIN_PASSWORD not set, so there is no admin account');
    return;
  }

  const exists = await User.exists({ email: email.toLowerCase() });
  if (exists) return;

  try {
    const passwordHash = await bcrypt.hash(password, 10);
    await User.create({ email, passwordHash, name, role: 'admin' });
    console.log(`Admin account created: ${email}`);
  } catch (err) {
    // With 2 instances starting together, both may try to create it. The unique email
    // index lets only one win; the other gets a duplicate error, which is fine.
    if (err.code !== 11000) throw err;
  }
}
