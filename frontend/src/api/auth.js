// Auth API: the real backend endpoints. login and signup resolve to { token, user }.
import { request } from './http.js';

export function login({ email, password }) {
  return request('/auth/login', { method: 'POST', body: { email, password } });
}

export function signup({ name, email, password }) {
  return request('/auth/signup', { method: 'POST', body: { name, email, password } });
}

// Checks a saved token is still valid and returns the current { user }.
export function fetchMe() {
  return request('/auth/me');
}
