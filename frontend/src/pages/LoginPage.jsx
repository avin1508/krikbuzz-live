import useDocumentTitle from '../hooks/useDocumentTitle.js';
import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import TextField from '../components/ui/TextField.jsx';
import { loginUser, clearAuthError } from '../store/authSlice.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const DEMO_LOGINS = [
  { label: 'Fan', email: 'fan@krikbuzz.dev', password: 'fan12345' },
  { label: 'Admin', email: 'admin@krikbuzz.dev', password: 'admin12345' },
];

function validate({ email, password }) {
  const errors = {};
  if (!EMAIL_RE.test(email)) errors.email = 'Enter a valid email address.';
  if (!password) errors.password = 'Enter your password.';
  return errors;
}

export default function LoginPage() {
  useDocumentTitle('Log in');
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const { status, error } = useSelector((state) => state.auth);
  const loading = status === 'loading';

  const [form, setForm] = useState({ email: '', password: '' });
  const [fieldErrors, setFieldErrors] = useState({});

  // Don't show an old error when the page opens.
  useEffect(() => {
    dispatch(clearAuthError());
  }, [dispatch]);

  const onChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  async function onSubmit(e) {
    e.preventDefault();
    const errors = validate(form);
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;

    const result = await dispatch(loginUser(form));
    if (loginUser.fulfilled.match(result)) {
      // Go back to the page the user came from, or home.
      navigate(location.state?.from || '/', { replace: true });
    }
  }

  return (
    <section aria-labelledby="login-title" className="mx-auto w-full max-w-sm py-6">
      <h1 id="login-title" className="text-2xl font-bold">Log in</h1>
      <p className="mt-1 text-sm text-slate-400">Predict overs, chat with fans and climb the leaderboard.</p>

      <form onSubmit={onSubmit} noValidate className="mt-6 flex flex-col gap-4">
        {error && (
          <p role="alert" className="rounded-lg border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-300">
            {error}
          </p>
        )}

        <TextField
          id="email"
          name="email"
          type="email"
          label="Email"
          autoComplete="email"
          value={form.email}
          onChange={onChange}
          error={fieldErrors.email}
        />
        <TextField
          id="password"
          name="password"
          type="password"
          label="Password"
          autoComplete="current-password"
          value={form.password}
          onChange={onChange}
          error={fieldErrors.password}
        />

        <button
          type="submit"
          disabled={loading}
          className="rounded-lg bg-emerald-500 py-2.5 font-semibold text-slate-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? 'Logging in…' : 'Log in'}
        </button>
      </form>

      <div className="mt-6 rounded-lg border border-slate-800 p-3">
        <p className="text-xs font-semibold uppercase text-slate-400">Demo accounts</p>
        <div className="mt-2 flex gap-2">
          {DEMO_LOGINS.map((demo) => (
            <button
              key={demo.label}
              type="button"
              onClick={() => setForm({ email: demo.email, password: demo.password })}
              className="flex-1 rounded-md border border-slate-700 px-3 py-1.5 text-sm hover:bg-slate-800"
            >
              Use {demo.label}
            </button>
          ))}
        </div>
      </div>

      <p className="mt-6 text-center text-sm text-slate-400">
        New here?{' '}
        <Link to="/signup" className="font-medium text-emerald-400 hover:underline">
          Create an account
        </Link>
      </p>
    </section>
  );
}
