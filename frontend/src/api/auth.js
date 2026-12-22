// Auth API. Dummy for now; later these call POST /api/auth/login and /api/auth/signup.
// Both resolve to { token, user } exactly like the real contract.
import { DUMMY_ACCOUNTS } from '../data/dummy.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function toUser({ id, name, email, role }) {
  return { id, name, email, role };
}

export async function login({ email, password }) {
  await wait(600);
  const account = DUMMY_ACCOUNTS.find((a) => a.email === email.toLowerCase());
  if (!account || account.password !== password) {
    throw new Error('Invalid email or password.');
  }
  return { token: `dummy-token-${account.id}`, user: toUser(account) };
}

export async function signup({ name, email, password }) {
  await wait(600);
  if (DUMMY_ACCOUNTS.some((a) => a.email === email.toLowerCase())) {
    throw new Error('An account with this email already exists.');
  }
  const user = { id: `u_${Date.now()}`, name, email: email.toLowerCase(), role: 'fan' };
  return { token: `dummy-token-${user.id}`, user };
}
