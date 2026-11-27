<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('faq', function (Blueprint $table) {
            if (!Schema::hasColumn('faq', 'expires_at')) {
                $table->timestamp('expires_at')->nullable()->after('views');
            }
            if (!Schema::hasColumn('faq', 'auto_expired')) {
                $table->boolean('auto_expired')->default(false)->after('expires_at');
            }
            if (!Schema::hasColumn('faq', 'version')) {
                $table->unsignedInteger('version')->default(1)->after('auto_expired');
            }
            if (!Schema::hasColumn('faq', 'updated_by_name')) {
                $table->string('updated_by_name')->nullable()->after('version');
            }
            if (!Schema::hasColumn('faq', 'updated_by_role')) {
                $table->string('updated_by_role')->nullable()->after('updated_by_name');
            }
            if (!Schema::hasColumn('faq', 'deleted_at')) {
                $table->softDeletes();
            }
        });
    }

    public function down(): void
    {
        Schema::table('faq', function (Blueprint $table) {
            $columns = array_filter([
                'expires_at',
                'auto_expired',
                'version',
                'updated_by_name',
                'updated_by_role',
                'deleted_at',
            ], fn ($col) => Schema::hasColumn('faq', $col));

            if (!empty($columns)) {
                $table->dropColumn($columns);
            }
        });
    }
};
