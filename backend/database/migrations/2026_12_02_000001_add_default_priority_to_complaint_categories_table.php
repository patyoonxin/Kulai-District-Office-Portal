<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * ADP2 V2 — Improvement 1 (AI Urgency Level), UC033 Manage Complaint Categories.
     *
     * Each category gets a configurable default priority. It is used as the
     * complaint's urgency whenever Gemini is unavailable or returns an
     * invalid answer. Existing categories default to 'Medium'.
     */
    public function up(): void
    {
        Schema::table('complaint_categories', function (Blueprint $table) {
            $table->string('default_priority', 10)->default('Medium')->after('synonyms');
        });
    }

    public function down(): void
    {
        Schema::table('complaint_categories', function (Blueprint $table) {
            $table->dropColumn('default_priority');
        });
    }
};
