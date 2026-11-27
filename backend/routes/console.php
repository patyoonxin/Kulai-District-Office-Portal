<?php

use App\Models\Faq;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('faq:expire-overdue', function () {
    $count = Faq::expireOverdue();
    $this->info("Auto-expired {$count} overdue FAQ(s) to Draft.");
})->purpose('Automatically unpublish expired FAQs and move them back to Draft');

Schedule::command('faq:expire-overdue')->hourly();
