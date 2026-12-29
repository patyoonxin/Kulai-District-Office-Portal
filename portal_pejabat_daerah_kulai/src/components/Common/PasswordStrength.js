import React from 'react';
import { CheckCircleIcon, XCircleIcon } from '@heroicons/react/24/solid';

export const passwordRules = [
  { label: 'At least 8 characters', test: (p) => p.length >= 8 },
  { label: 'One uppercase letter', test: (p) => /[A-Z]/.test(p) },
  { label: 'One lowercase letter', test: (p) => /[a-z]/.test(p) },
  { label: 'One number', test: (p) => /[0-9]/.test(p) },
  { label: 'One symbol (e.g. !@#$)', test: (p) => /[^A-Za-z0-9]/.test(p) },
];

export const isStrongPassword = (p = '') => passwordRules.every((r) => r.test(p));

export default function PasswordStrength({ password = '' }) {
  if (!password) return null;

  const passed = passwordRules.filter((r) => r.test(password)).length;

  const level =
    passed <= 2 ? { text: 'Weak', color: 'bg-red-500', textColor: 'text-red-600' }
    : passed <= 4 ? { text: 'Medium', color: 'bg-yellow-500', textColor: 'text-yellow-600' }
    : { text: 'Strong', color: 'bg-green-500', textColor: 'text-green-600' };

  return (
    <div className="mt-2">
      {/* Strength bar */}
      <div className="flex gap-1 mb-1">
        {[1, 2, 3, 4, 5].map((i) => (
          <div
            key={i}
            className={`h-1.5 flex-1 rounded-full ${i <= passed ? level.color : 'bg-gray-200'}`}
          />
        ))}
      </div>
      <p className={`text-xs font-semibold mb-2 ${level.textColor}`}>
        Password strength: {level.text}
      </p>

      {/* Checklist */}
      <ul className="space-y-1">
        {passwordRules.map((rule) => {
          const ok = rule.test(password);
          return (
            <li key={rule.label} className={`flex items-center text-xs ${ok ? 'text-green-600' : 'text-gray-500'}`}>
              {ok
                ? <CheckCircleIcon className="h-4 w-4 mr-1" />
                : <XCircleIcon className="h-4 w-4 mr-1 text-gray-400" />}
              {rule.label}
            </li>
          );
        })}
      </ul>
    </div>
  );
}