// One place for every call to our backend: adds the Bearer token, sends/reads JSON,
// and turns error responses into a normal Error with the server's message.

let authToken = null;

// The store calls this whenever the logged-in user changes (see store/index.js).
// Keeping the token here avoids importing the store into the API layer.
export function setAuthToken(token) {
  authToken = token;
}

export async function request(path, { method = 'GET', body } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (authToken) headers.Authorization = `Bearer ${authToken}`;

  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw Object.assign(new Error("Can't reach the server. Check your connection."), { status: 0 });
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // status lets callers react (401 → log out, 429 → cooldown); data keeps extras like retryAfter.
    throw Object.assign(new Error(data.error || 'Something went wrong. Please try again.'), {
      status: res.status,
      data,
    });
  }
  return data;
}
