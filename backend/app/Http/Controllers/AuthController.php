<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use App\Services\OtpService;
use App\Models\User;
use App\Models\Otp;
use Illuminate\Validation\Rules\Password;

class AuthController extends Controller
{
    protected $otpService;

    public function __construct(OtpService $otpService)
    {
        $this->otpService = $otpService;
    }

    // LOGIN
    public function login(Request $request)
    {
        $isAdmin = $request->has('email'); // admin sends email, user sends phone_number

        if ($isAdmin) {
            $request->validate([
                'email' => 'required|email',
                'password' => 'required'
            ]);
            $user = User::where('email', $request->email)
                        ->whereIn('role', ['admin', 'staff'])
                        ->first();
        } else {
            $request->validate([
                'phone_number' => 'required',
                'password' => 'required'
            ]);
            $user = User::where('phone_number', $request->phone_number)->first();
        }

        if (!$user) {
            return response()->json(['message' => 'User not found'], 404);
        }

        if (!Hash::check($request->password, $user->password)) {
            return response()->json(['message' => 'Invalid password'], 401);
        }

        // Skip email verification check for admin
        if (!$isAdmin && !$user->email_verified_at) {
            return response()->json([
                'message' => 'Please verify your email first',
                'email' => $user->email
            ], 403);
        }

        $token = $user->createToken('auth_token')->plainTextToken;

        return response()->json([
            'message' => 'Login successful',
            'user' => $user,
            'token' => $token
        ]);
    }

    // REGISTER
    public function register(Request $request)
    {
        $request->validate([
            'name' => 'required',
            'phone_number' => 'required|unique:users',
            'email' => 'required|email|unique:users',
            'password' => ['required', 'confirmed', Password::min(8)->letters()->numbers()->symbols()]
        ]);

        $user = User::create([
            'name' => $request->name,
            'phone_number' => $request->phone_number,
            'email' => $request->email,
            'password' => bcrypt($request->password),
        ]);

        $this->otpService->generateOtp($user->email);

        return response()->json([
            'message' => 'Registered. Please check your email for the OTP',
            'email' => $user->email
        ]);
    }

    // SEND / RESEND OTP
    public function sendOtp(Request $request)
    {
        $request->validate([
            'email' => 'required|email|exists:users,email'
        ]);

        $this->otpService->generateOtp($request->email);

        return response()->json(['message' => 'OTP sent to your email']);
    }

    // VERIFY OTP
    public function verifyOtp(Request $request)
    {
        $request->validate([
            'email' => 'required|email',
            'otp' => 'required'
        ]);

        if (!$this->otpService->verifyOtp($request->email, $request->otp)) {
            return response()->json(['message' => 'Invalid or expired OTP'], 401);
        }

        $user = User::where('email', $request->email)->first();

        if (!$user) {
            return response()->json(['message' => 'User not found'], 404);
        }

        $user->update(['email_verified_at' => now()]);
        Otp::where('email', $request->email)->delete();

        return response()->json(['message' => 'Account verified. You can now login']);
    }
}