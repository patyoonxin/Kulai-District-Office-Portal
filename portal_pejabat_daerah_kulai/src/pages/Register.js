import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { authAPI } from '../services/api';
import { StarIcon } from "@heroicons/react/24/solid";
import PasswordInput from '../components/Common/PasswordInput';
import PasswordStrength, { isStrongPassword } from '../components/Common/PasswordStrength';

function Register() {
  const [formData, setFormData] = useState({
    name: '',
    phoneNo: '',
    email: '',
    password: '',
    password_confirmation: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleSubmit = async (e) => {
  e.preventDefault();
  setLoading(true);
  setError('');

    if (!isStrongPassword(formData.password)) {
    setError('Password does not meet all the requirements');
    setLoading(false);
    return;
  }

  if (formData.password !== formData.password_confirmation) {
    setError('Passwords do not match');
    setLoading(false);
    return;
  }

  try {
    console.log("registering...");

    const res = await authAPI.register(
      formData.name,
      formData.phoneNo,
      formData.email,
      formData.password,
      formData.password_confirmation
    );

    console.log("success:", res.data);

    navigate('/verify-otp', {
      state: { email: formData.email }
    });

  } catch (err) {
    console.log("error:", err.response?.data || err.message);

    const errorMessage =
      err.response?.data?.message ||
      err.message ||
      'Registration failed. Please try again.';

    setError(errorMessage);
  } finally {
    setLoading(false);
  }
};

  return (
    <div className="flex items-center justify-center min-h-screen bg-gradient-to-br from-green-50 to-emerald-50 px-4">
      <div className="w-full max-w-md">
        {/* Header */}
        <div className="flex flex-col items-center text-center mb-8 slide-in-left pt-6">
          <div className="text-4xl mb-4">
            <StarIcon className="h-12 w-12 text-yellow-500" />
          </div>
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Create Account</h1>
          <p className="text-gray-600">Join us now</p>
        </div>

        {/* Form Card */}
        <div className="card fade-in">
          {error && (
            <div className="alert alert-error mb-6">
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Name */}
            <div className="form-group">
              <label className="form-label">Full Name</label>
              <input
                type="text"
                name="name"
                value={formData.name}
                onChange={handleChange}
                className="form-input"
                placeholder="John Doe"
                required
              />
            </div>

            {/* Phone Number */}
            <div className="form-group">
              <label className="form-label">Phone Number</label>
              <input
                type="text"
                name="phoneNo"
                value={formData.phoneNo}
                onChange={handleChange}
                className="form-input"
                placeholder="+60123456789"
                required
              />
            </div>

            {/* Email */}
            <div className="form-group">
              <label className="form-label">Email</label>
              <input
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                className="form-input"
                placeholder="you@example.com"
                required
              />
            </div>

            {/* Password */}
            <div className="form-group">
              <label className="form-label">Password</label>
              <PasswordInput
                name="password"
                value={formData.password}
                onChange={handleChange}
                className="form-input"
                placeholder="••••••••"
                required
              />
              <PasswordStrength password={formData.password} />
            </div>

            {/* Confirm Password */}
            <div className="form-group">
              <label className="form-label">Confirm Password</label>
              <PasswordInput
                name="password_confirmation"
                value={formData.password_confirmation}
                onChange={handleChange}
                className="form-input"
                placeholder="••••••••"
                required
              />
            </div>

            {/* Terms */}
            <div className="flex items-start space-x-2">
              <input
                type="checkbox"
                id="terms"
                className="mt-1 rounded border-gray-300"
                required
              />
              <label htmlFor="terms" className="text-sm text-gray-600">
                I agree with{' '}
                <a href="#" className="text-blue-600 hover:text-blue-700 font-medium">
                  Terms & Conditions
                </a>
              </label>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={loading}
              className="btn btn-success w-full btn-lg font-semibold"
            >
              {loading ? (
                <span className="flex items-center justify-center space-x-2">
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                  <span>Registering...</span>
                </span>
              ) : (
                'Register'
              )}
            </button>
          </form>

          {/* Divider */}
          <div className="divider"></div>

          {/* Login Link */}
          <p className="text-center text-gray-600">
            Already have an account?{' '}
            <Link to="/login" className="text-blue-600 font-semibold hover:text-blue-700">
              Sign in here
            </Link>
          </p>
        </div>

        {/* Footer */}
        <p className="text-center text-sm text-gray-600 mt-6">
          Have questions?{' '}
          <a href="mailto:support@kulai.gov.my" className="text-blue-600 hover:text-blue-700 font-medium">
            Contact us
          </a>
        </p>
      </div>
    </div>
  );
}

export default Register;
