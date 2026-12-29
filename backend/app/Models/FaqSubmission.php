<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class FaqSubmission extends Model
{
    protected $table = 'faq_submissions';
    protected $primaryKey = 'submission_id';
    public $incrementing = true;
    protected $keyType = 'int';

    protected $fillable = [
        'faq_id',
        'submission_type',
        'question_eng',
        'answer_eng',
        'question_malay',
        'answer_malay',
        'keywords',
        'category',
        'expires_at',
        'status',
        'semantic_status',
        'submitted_by_name',
        'submitted_by_role',
        'reviewed_by_name',
        'rejection_reason',
        'reviewed_at',
    ];

    protected $casts = [
        'expires_at'  => 'datetime',
        'reviewed_at' => 'datetime',
    ];

    public function faq()
    {
        return $this->belongsTo(Faq::class, 'faq_id', 'faq_id')->withTrashed();
    }
}
