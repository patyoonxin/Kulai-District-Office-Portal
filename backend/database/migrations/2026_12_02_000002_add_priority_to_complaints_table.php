<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * ADP2 V2 — Improvement 1 (AI Urgency Level).
     *
     * priority            : High | Medium | Low (internal, admin-only).
     * priority_source     : how the current value was set —
     *                       'ai' (Gemini), 'category' (category default fallback)
     *                       or 'admin' (manual override, never overwritten by AI).
     * priority_updated_by : admin who last overrode the priority manually.
     * priority_updated_at : when the priority was last set.
     *
     * Existing complaints are back-filled from their category's default
     * priority so no complaint is ever left without an urgency level.
     */
    public function up(): void
    {
        Schema::table('complaints', function (Blueprint $table) {
            $table->string('priority', 10)->default('Medium')->after('status');
            $table->string('priority_source', 10)->nullable()->after('priority');
            $table->foreignId('priority_updated_by')
                  ->nullable()
                  ->after('priority_source')
                  ->constrained('users')
                  ->nullOnDelete();
            $table->timestamp('priority_updated_at')->nullable()->after('priority_updated_by');

            $table->index('priority');
        });

        // Back-fill V1 records from their category's default priority.
        $defaults = DB::table('complaint_categories')->pluck('default_priority', 'id');

        DB::table('complaints')->orderBy('id')->select(['id', 'category_id'])
            ->chunkById(200, function ($rows) use ($defaults) {
                foreach ($rows as $row) {
                    DB::table('complaints')->where('id', $row->id)->update([
                        'priority'        => $defaults[$row->category_id] ?? 'Medium',
                        'priority_source' => 'category',
                    ]);
                }
            });
    }

    public function down(): void
    {
        Schema::table('complaints', function (Blueprint $table) {
            $table->dropConstrainedForeignId('priority_updated_by');
            $table->dropIndex(['priority']);
            $table->dropColumn(['priority', 'priority_source', 'priority_updated_at']);
        });
    }
};
