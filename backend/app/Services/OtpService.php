<?php

namespace App\Services;

use App\Models\Otp;
use Illuminate\Support\Facades\Mail;

class OtpService
{
    // Generate OTP and send to email
    public function generateOtp($email)
    {
        $otp = random_int(100000, 999999);

        Otp::updateOrCreate(
            ['email' => $email],
            ['otp' => $otp, 'expires_at' => now()->addMinutes(5)]
        );

        $this->sendEmail($email, $otp);

        return $otp;
    }

    // Send OTP via SMTP
    public function sendEmail($email, $otp)
    {
        try {
            Mail::raw(
                "Your verification code is: $otp\n\nThis code expires in 5 minutes. Do not share it with anyone.",
                fn ($m) => $m->to($email)->subject('Your OTP Code - Portal Pejabat Daerah Kulai')
            );
            return true;
        } catch (\Exception $e) {
            logger('Mail Error: ' . $e->getMessage());
            return false;
        }
    }

    // Verify OTP
    public function verifyOtp($email, $otp)
    {
        $record = Otp::where('email', $email)->first();

        return $record
            && $record->otp == $otp
            && now()->lessThanOrEqualTo($record->expires_at);
    }

    // Format phone (still used for login)
    public function formatPhone($phone)
    {
        $phone = trim($phone);
        return str_starts_with($phone, '0') ? '+60' . substr($phone, 1) : $phone;
    }
}