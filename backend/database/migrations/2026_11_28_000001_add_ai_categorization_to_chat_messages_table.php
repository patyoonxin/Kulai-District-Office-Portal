<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('chat_messages', function (Blueprint $table) {
            if (!Schema::hasColumn('chat_messages', 'ai_topic')) {
                $table->string('ai_topic', 100)->nullable()->after('is_read');
            }
            if (!Schema::hasColumn('chat_messages', 'ai_type')) {
                $table->string('ai_type', 50)->nullable()->after('ai_topic');
            }
            if (!Schema::hasColumn('chat_messages', 'ai_intent')) {
                $table->string('ai_intent', 255)->nullable()->after('ai_type');
            }
            if (!Schema::hasColumn('chat_messages', 'categorized_at')) {
                $table->timestamp('categorized_at')->nullable()->after('ai_intent');
            }
        });
    }

    public function down(): void
    {
        Schema::table('chat_messages', function (Blueprint $table) {
            $columns = array_filter(
                ['ai_topic', 'ai_type', 'ai_intent', 'categorized_at'],
                fn($col) => Schema::hasColumn('chat_messages', $col)
            );
            if (!empty($columns)) {
                $table->dropColumn($columns);
            }
        });
    }
};
