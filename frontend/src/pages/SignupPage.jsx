import useDocumentTitle from '../hooks/useDocumentTitle.js';
import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import TextField from '../components/ui/TextField.jsx';
import { signupUser, clearAuthError } from '../store/authSlice.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate({ name, email, password }) {
  const errors = {};
  if (name.trim().length < 2) errors.name = 'Name must be at least 2 characters.';
  if (!EMAIL_RE.test(email)) errors.email = 'Enter a valid email address.';
  if (password.length < 8) errors.password = 'Password must be at least 8 characters.';
  return errors;
}

export default function SignupPage() {
  useDocumentTitle('Sign up');
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { status, error } = useSelector((state) => state.auth);
  const loading = status === 'loading';

  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    dispatch(clearAuthError());
  }, [dispatch]);

  const onChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  async function onSubmit(e) {
    e.preventDefault();
    const errors = validate(form);
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;

    const result = await dispatch(signupUser({ ...form, name: form.name.trim() }));
    if (signupUser.fulfilled.match(result)) navigate('/', { replace: true });
  }

  return (
    <section aria-labelledby="signup-title" className="mx-auto w-full max-w-sm py-6">
      <h1 id="signup-title" className="text-2xl font-bold">Create account</h1>
      <p className="mt-1 text-sm text-slate-400">Join as a fan in a few seconds.</p>

      <form onSubmit={onSubmit} noValidate className="mt-6 flex flex-col gap-4">
        {error && (
          <p role="alert" className="rounded-lg border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-300">
            {error}
          </p>
        )}

        <TextField
          id="name"
          name="name"
          label="Name"
          autoComplete="name"
          value={form.name}
          onChange={onChange}
          error={fieldErrors.name}
        />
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
          autoComplete="new-password"
          placeholder="At least 8 characters"
          value={form.password}
          onChange={onChange}
          error={fieldErrors.password}
        />

        <button
          type="submit"
          disabled={loading}
          className="rounded-lg bg-emerald-500 py-2.5 font-semibold text-slate-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? 'Creating account…' : 'Sign up'}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-slate-400">
        Already have an account?{' '}
        <Link to="/login" className="font-medium text-emerald-400 hover:underline">
          Log in
        </Link>
      </p>
    </section>
  );
}
