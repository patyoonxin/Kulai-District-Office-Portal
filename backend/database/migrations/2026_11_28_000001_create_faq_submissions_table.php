<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('faq_submissions')) {
            Schema::create('faq_submissions', function (Blueprint $table) {
                $table->id('submission_id');
                $table->unsignedBigInteger('faq_id')->nullable()->index();
                $table->string('submission_type', 20)->default('new'); // new | edit

                $table->string('question_eng');
                $table->text('answer_eng');
                $table->string('question_malay')->nullable();
                $table->text('answer_malay')->nullable();
                $table->string('keywords')->nullable();
                $table->string('category')->nullable();
                $table->timestamp('expires_at')->nullable();

                $table->string('status', 32)->default('pending_review'); // pending_review | approved | rejected
                $table->string('semantic_status', 64)->default('Clear');
                $table->string('submitted_by_name')->default('Siti Aishah');
                $table->string('submitted_by_role')->default('Staff');
                $table->string('reviewed_by_name')->nullable();
                $table->text('rejection_reason')->nullable();
                $table->timestamp('reviewed_at')->nullable();

                $table->timestamps();

                $table->foreign('faq_id')
                    ->references('faq_id')
                    ->on('faq')
                    ->onDelete('set null');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('faq_submissions');
    }
};
