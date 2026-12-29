<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class FaqVersion extends Model
{
    protected $table = 'faq_versions';
    protected $primaryKey = 'version_id';
    public $incrementing = true;
    protected $keyType = 'int';
    public $timestamps = false;

    protected $fillable = [
        'faq_id',
        'version_number',
        'question_eng',
        'answer_eng',
        'question_malay',
        'answer_malay',
        'keywords',
        'category',
        'status',
        'expires_at',
        'change_summary',
        'diff_entries',
        'edited_by_name',
        'edited_by_role',
        'created_at',
    ];

    protected $casts = [
        'version_number' => 'integer',
        'expires_at'     => 'datetime',
        'diff_entries'   => 'array',
        'created_at'     => 'datetime',
    ];

    public function faq()
    {
        return $this->belongsTo(Faq::class, 'faq_id', 'faq_id')->withTrashed();
    }
}
