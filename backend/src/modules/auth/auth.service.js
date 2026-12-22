// The real auth logic. Nothing here knows about req/res, so it is easy to test.
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { HttpError } from '../../common/errors.js';
import { User } from './user.model.js';

const SALT_ROUNDS = 10;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Used when the email does not exist, so a wrong email takes as long as a wrong password.
// Otherwise an attacker could time the response to find out which emails are registered.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', SALT_ROUNDS);

function asText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function validateSignup(body = {}) {
  const email = asText(body.email).toLowerCase();
  const name = asText(body.name);
  const password = typeof body.password === 'string' ? body.password : '';

  if (!EMAIL_RE.test(email) || email.length > 254) throw new HttpError(400, 'Enter a valid email');
  if (password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
  // bcrypt ignores everything after 72 bytes, so longer passwords would be silently cut.
  if (Buffer.byteLength(password) > 72) throw new HttpError(400, 'Password is too long');
  if (!name || name.length > 50) throw new HttpError(400, 'Name must be 1 to 50 characters');

  return { email, password, name };
}

// What the client may see. passwordHash never leaves the server.
export function toPublicUser(user) {
  return { id: user._id.toString(), email: user.email, name: user.name, role: user.role };
}

export function signToken(user) {
  return jwt.sign({ role: user.role, name: user.name }, env.jwtSecret, {
    subject: user._id.toString(),
    expiresIn: env.jwtExpiresIn,
  });
}

// Throws if the token is fake, changed, or expired.
// Pinning the algorithm stops tricks like a token signed with "none".
export function verifyToken(token) {
  return jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
}

export async function signup(body) {
  const { email, password, name } = validateSignup(body);
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

  let user;
  try {
    // role is not taken from the body: every signup is a fan.
    user = await User.create({ email, passwordHash, name });
  } catch (err) {
    if (err.code === 11000) throw new HttpError(409, 'Email is already registered');
    throw err;
  }

  return { token: signToken(user), user: toPublicUser(user) };
}

export async function login(body = {}) {
  const email = asText(body.email).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  if (!email || !password) throw new HttpError(400, 'Email and password are required');

  const user = await User.findOne({ email });
  const passwordOk = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);

  // Same message for a wrong email and a wrong password.
  if (!user || !passwordOk) throw new HttpError(401, 'Invalid email or password');

  return { token: signToken(user), user: toPublicUser(user) };
}

export async function getUserById(id) {
  const user = await User.findById(id);
  if (!user) throw new HttpError(401, 'Account no longer exists');
  return toPublicUser(user);
}
