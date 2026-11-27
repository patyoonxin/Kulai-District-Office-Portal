<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('faq_versions')) {
            Schema::create('faq_versions', function (Blueprint $table) {
                $table->id('version_id');
                $table->unsignedBigInteger('faq_id')->index();
                $table->unsignedInteger('version_number')->default(1);

                $table->string('question_eng');
                $table->text('answer_eng');
                $table->string('question_malay')->nullable();
                $table->text('answer_malay')->nullable();
                $table->string('keywords')->nullable();
                $table->string('category')->nullable();
                $table->string('status', 32)->default('published');
                $table->timestamp('expires_at')->nullable();

                $table->string('change_summary')->nullable();
                $table->json('diff_entries')->nullable();
                $table->string('edited_by_name')->nullable();
                $table->string('edited_by_role')->nullable();
                $table->timestamp('created_at')->useCurrent();

                $table->foreign('faq_id')
                    ->references('faq_id')
                    ->on('faq')
                    ->onDelete('cascade');
            });
        }

        Schema::table('faq', function (Blueprint $table) {
            if (!Schema::hasColumn('faq', 'deleted_by_name')) {
                $table->string('deleted_by_name')->nullable()->after('updated_by_role');
            }
            if (!Schema::hasColumn('faq', 'prior_status')) {
                $table->string('prior_status', 32)->nullable()->after('deleted_by_name');
            }
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('faq_versions');

        Schema::table('faq', function (Blueprint $table) {
            $cols = array_filter(
                ['deleted_by_name', 'prior_status'],
                fn ($c) => Schema::hasColumn('faq', $c)
            );
            if (!empty($cols)) {
                $table->dropColumn($cols);
            }
        });
    }
};
