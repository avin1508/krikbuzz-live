// Creates the test accounts from .env when the server starts:
// the admin (signup can never make one) and a demo fan for one-click testing.
// Safe to run on every start: an account that already exists is left alone.
import bcrypt from 'bcryptjs';
import { env } from '../../config/env.js';
import { User } from './user.model.js';

async function seedUser({ email, password, name, role }) {
  if (!email || !password) {
    console.warn(`No ${role} test account: email or password missing in .env`);
    return;
  }

  const exists = await User.exists({ email: email.toLowerCase() });
  if (exists) return;

  try {
    const passwordHash = await bcrypt.hash(password, 10);
    await User.create({ email, passwordHash, name, role });
    console.log(`${role} account created: ${email}`);
  } catch (err) {
    // With 2 instances starting together, both may try to create it. The unique email
    // index lets only one win; the other gets a duplicate error, which is fine.
    if (err.code !== 11000) throw err;
  }
}

export async function seedUsers() {
  await seedUser({ ...env.admin, role: 'admin' });
  await seedUser({ ...env.demoFan, role: 'fan' });
}
