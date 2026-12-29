<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Faq extends Model
{
    use SoftDeletes;

    protected $table = 'faq';
    protected $primaryKey = 'faq_id';
    public $incrementing = true;
    protected $keyType = 'int';

    protected $fillable = [
        'question_eng',
        'answer_eng',
        'question_malay',
        'answer_malay',
        'keywords',
        'category',
        'status',
        'views',
        'expires_at',
        'auto_expired',
        'version',
        'updated_by_name',
        'updated_by_role',
        'deleted_by_name',
        'prior_status',
        'embedding_vector',
    ];

    protected $hidden = [
        'embedding_vector',
    ];

    protected $casts = [
        'expires_at'   => 'datetime',
        'auto_expired' => 'boolean',
        'version'      => 'integer',
        'views'        => 'integer',
    ];

    public function versions()
    {
        return $this->hasMany(FaqVersion::class, 'faq_id', 'faq_id')
            ->orderByDesc('version_number');
    }

    /**
     * Automatically unpublish any published FAQ whose expiry date has passed.
     * Moves it back to Draft and marks it as auto_expired so administrators can
     * identify, update, and republish it later.
     */
    public static function expireOverdue(): int
    {
        return static::where('status', 'published')
            ->whereNotNull('expires_at')
            ->where('expires_at', '<=', now())
            ->update([
                'status'          => 'draft',
                'auto_expired'    => true,
                'updated_by_name' => 'System Scheduler',
                'updated_by_role' => 'System',
            ]);
    }
}
