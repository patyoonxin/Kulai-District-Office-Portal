import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { authAPI } from '../services/api';
import { HomeIcon } from "@heroicons/react/24/solid";
import PasswordInput from '../components/Common/PasswordInput';

const DEMO_PASSWORD = 'Demo@1234';

const DEMO_ACCOUNTS = [
  { role: 'Admin', email: 'pejabatdaerahkulaiwebsite@gmail.com', badge: 'bg-green-100 text-green-700' },
  { role: 'Staff', email: 'demostaff@gmail.com',                 badge: 'bg-yellow-100 text-yellow-700' },
  { role: 'User',  email: 'demouser@gmail.com',                  badge: 'bg-gray-100 text-gray-700' },
];

function Login({ setUser }) {
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [error, setError]       = useState('');
  const [loading, setLoading]   = useState(false);
  const navigate = useNavigate();

  const fillDemo = (demoEmail) => {
    setEmail(demoEmail);
    setPassword(DEMO_PASSWORD);
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const response = await authAPI.login({ email, password });
      const user = response.data.user;

      localStorage.setItem('authToken', response.data.token);
      localStorage.setItem('userId', user.id);
      localStorage.setItem('user', JSON.stringify(user));
      setUser(user);

      const role = user.role?.toLowerCase();
      if (role === 'admin') {
        navigate('/admin/dashboard');
      } else if (role === 'staff') {
        navigate('/admin/real-agent');
      } else {
        navigate('/');
      }
    } catch (err) {
      if (err.response?.status === 403 && err.response.data?.email) {
        await authAPI.sendOtp(err.response.data.email);
        navigate('/verify-otp', { state: { email: err.response.data.email } });
        return;
      }
      setError(err.response?.data?.message || 'Login failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex items-center justify-center min-h-screen bg-gradient-to-br from-blue-50 to-indigo-50 px-4">
      <div className="w-full max-w-md">

        <div className="flex flex-col items-center text-center mb-8 slide-in-left pt-6">
          <div className="text-4xl mb-4">
            <HomeIcon className="h-12 w-12 text-blue-500" />
          </div>
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Sign In</h1>
          <p className="text-gray-600">Sign in to the Official Portal of Kulai District Office</p>
        </div>

        <div className="card fade-in">
          {error && (
            <div className="alert alert-error mb-6"><span>{error}</span></div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">

            {/* Email */}
            <div className="form-group">
              <label className="form-label">Email Address</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="form-input"
                placeholder="you@example.com"
                required
              />
            </div>

            {/* Password */}
            <div className="form-group">
              <label className="form-label">Password</label>
              <PasswordInput
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="form-input"
                placeholder="••••••••"
                required
              />
            </div>

            <div className="flex items-center justify-between">
              <label className="flex items-center text-sm text-gray-600 cursor-pointer">
                <input type="checkbox" className="rounded border-gray-300 mr-2" />
                Remember me
              </label>
              <button
                type="button"
                onClick={() => navigate("/forgot-password")}
                className="text-sm text-blue-600 hover:underline"
              >
                Forgot Password?
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary w-full btn-lg font-semibold"
            >
              {loading ? (
                <span className="flex items-center justify-center space-x-2">
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                  <span>Processing...</span>
                </span>
              ) : 'Sign In'}
            </button>
          </form>

          {/* Demo accounts */}
          <div className="mt-5 p-4 bg-blue-50 border border-blue-100 rounded-lg">
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm font-semibold text-blue-800">Demo accounts</p>
              <p className="text-xs text-blue-700">
                Password: <code className="font-mono font-semibold">{DEMO_PASSWORD}</code>
              </p>
            </div>
            <div className="space-y-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.role}
                  type="button"
                  onClick={() => fillDemo(acc.email)}
                  className="w-full flex items-center justify-between px-3 py-2 bg-white border border-blue-100 rounded-md text-left hover:border-blue-300 hover:bg-blue-50 transition-colors"
                >
                  <span className="text-sm text-gray-700 truncate">{acc.email}</span>
                  <span className={`ml-2 text-xs font-semibold px-2 py-0.5 rounded-full ${acc.badge}`}>
                    {acc.role}
                  </span>
                </button>
              ))}
            </div>
            <p className="text-xs text-blue-600 mt-2">Click an account to fill in the form.</p>
          </div>

          <div className="divider"></div>

          <p className="text-center text-gray-600">
            Don't have an account yet?{' '}
            <Link to="/register" className="text-blue-600 font-semibold hover:text-blue-700">
              Register Here
            </Link>
          </p>
        </div>

        <p className="text-center text-sm text-gray-600 mt-6">
          Need help?{' '}
          <a href="mailto:support@kulai.gov.my" className="text-blue-600 hover:text-blue-700 font-medium">
            Contact support
          </a>
        </p>
      </div>
    </div>
  );
}

export default Login;