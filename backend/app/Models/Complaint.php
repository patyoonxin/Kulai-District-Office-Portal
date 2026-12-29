<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Storage;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Complaint extends Model
{
    /** @use HasFactory<\Database\Factories\ComplaintFactory> */
    use HasFactory;

    /*
    |--------------------------------------------------------------------------
    | ADP2 V2 — Urgency Level (internal, admin-only)
    |--------------------------------------------------------------------------
    */
    public const PRIORITIES = ['High', 'Medium', 'Low'];
    public const DEFAULT_PRIORITY = 'Medium';

    public const PRIORITY_SOURCE_AI       = 'ai';
    public const PRIORITY_SOURCE_CATEGORY = 'category';
    public const PRIORITY_SOURCE_ADMIN    = 'admin';

    /**
     * Columns that must never be shown to ordinary users.
     */
    public const INTERNAL_FIELDS = [
        'priority',
        'priority_source',
        'priority_updated_by',
        'priority_updated_at',
        'priority_updater',
    ];

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'record_id',
        'user_id',
        'title',
        'category',
        'category_id',
        'description',
        'location',
        'attachments',
        'admin_response',
        'status',
        'priority',
        'priority_source',
        'priority_updated_by',
        'priority_updated_at',
    ];

    /**
     * The attributes that should be cast to native types.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            /*
            |--------------------------------------------------------------------------
            | Attachment Casting
            |--------------------------------------------------------------------------
            | Automatically encodes/decodes the JSON array of file paths
            | so it can be treated as a PHP array in the application.
            */
            'attachments' => 'array',

            /*
            |--------------------------------------------------------------------------
            | Timestamp Casting
            |--------------------------------------------------------------------------
            | Ensures created_at and updated_at are returned as Carbon instances.
            */
            'created_at' => 'datetime',
            'updated_at' => 'datetime',
            'priority_updated_at' => 'datetime',
        ];
    }

    /**
     * ADP2 V2 — notifications keep a snapshot of the complaint (reference,
     * title), so remove them when the complaint itself is deleted.
     */
    protected static function booted(): void
    {
        static::deleting(function (Complaint $complaint) {
            $complaint->user?->notifications()
                ->get()
                ->filter(fn ($n) => (int) ($n->data['complaint_id'] ?? 0) === $complaint->id)
                ->each->delete();
        });
    }

    /**
     * The admin who last manually overrode the urgency level.
     */
    public function priorityUpdater(): BelongsTo
    {
        return $this->belongsTo(User::class, 'priority_updated_by');
    }

    /**
     * Order complaints so High urgency comes first, then Medium, then Low.
     * CASE keeps it portable across MySQL and SQLite.
     */
    public function scopeOrderByUrgency(Builder $query): Builder
    {
        return $query->orderByRaw(
            "CASE priority WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 WHEN 'Low' THEN 3 ELSE 4 END"
        );
    }

    /**
     * Whether an administrator has attached at least one resolution photo
     * (that still exists on disk) to any response on this complaint.
     *
     * Only complaint_response_photos count — the resident's own submission
     * attachments are never treated as resolution evidence.
     */
    public function hasResolutionPhoto(): bool
    {
        $paths = ComplaintResponsePhoto::whereHas(
            'response',
            fn ($q) => $q->where('complaint_id', $this->id)
        )->pluck('path');

        return $paths->contains(fn ($path) => Storage::disk('public')->exists($path));
    }

    /**
     * Strip internal admin-only fields before returning a complaint to its owner.
     */
    public function hideInternalFields(): static
    {
        return $this->makeHidden(self::INTERNAL_FIELDS);
    }

    /**
     * Get the user who submitted this complaint.
     *
     * Defines an inverse one-to-many relationship with the User model.
     *
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * Get the dynamic category associated with this complaint.
     *
     * @return BelongsTo<ComplaintCategory, $this>
     */
    public function category(): BelongsTo
    {
        return $this->belongsTo(ComplaintCategory::class, 'category_id');
    }

    /**
     * The chronological thread of admin responses on this complaint.
     *
     * Ordered oldest-first so the UI can render them top-to-bottom
     * naturally. Each response includes the admin who wrote it.
     */
    public function responses(): HasMany
    {
        return $this->hasMany(ComplaintResponse::class)->orderBy('created_at', 'asc');
    }
}
