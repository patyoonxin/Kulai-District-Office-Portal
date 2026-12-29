<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Storage;

/**
 * ADP2 V2 — Resolution Proof.
 *
 * A photo an administrator attached to a complaint response as evidence
 * of the action taken. Stored on the 'public' disk under a random file name.
 */
class ComplaintResponsePhoto extends Model
{
    protected $fillable = [
        'complaint_response_id',
        'path',
        'original_name',
        'mime_type',
        'size',
    ];

    /** Expose a browser-ready URL instead of the raw disk path. */
    protected $appends = ['url'];

    protected $hidden = ['path'];

    public function response(): BelongsTo
    {
        return $this->belongsTo(ComplaintResponse::class, 'complaint_response_id');
    }

    /**
     * Relative URL, matching the convention used for complaint attachments
     * ("/storage/..."); the React app prefixes the backend origin.
     */
    public function getUrlAttribute(): string
    {
        return '/storage/' . ltrim($this->path, '/');
    }
}
