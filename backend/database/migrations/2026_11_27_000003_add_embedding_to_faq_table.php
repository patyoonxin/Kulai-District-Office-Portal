<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('faq', function (Blueprint $table) {
            if (!Schema::hasColumn('faq', 'embedding_vector')) {
                $table->longText('embedding_vector')->nullable()->after('prior_status');
            }
        });
    }

    public function down(): void
    {
        Schema::table('faq', function (Blueprint $table) {
            if (Schema::hasColumn('faq', 'embedding_vector')) {
                $table->dropColumn('embedding_vector');
            }
        });
    }
};
