<?php

namespace App\Http\Controllers;

use App\Models\Complaint;
use App\Models\ComplaintResponse;
use App\Models\ComplaintResponsePhoto;
use App\Notifications\ComplaintResponseAdded;
use App\Notifications\ComplaintStatusUpdated;
use App\Services\GeminiService;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class AdminComplaintController extends Controller
{
    /** ADP2 V2 — resolution photo limits */
    private const MAX_PHOTOS = 5;
    private const MAX_PHOTO_KB = 5120; // 5 MB each

    /** Identical responses from the same admin inside this window are treated as a double-submit. */
    private const DUPLICATE_WINDOW_SECONDS = 15;

    /**
     * Display a paginated list of all submitted complaints.
     *
     * Admins can view complaints from all users across the system.
     * Results include the associated user data.
     *
     * ADP2 V2: optional `priority` filter (High|Medium|Low) and
     * `sort` = newest (default) | oldest | urgency (High first).
     *
     * @return JsonResponse
     */
    public function index(Request $request): JsonResponse
    {
        $request->validate([
            'start_date' => ['nullable', 'date'],
            'end_date'   => ['nullable', 'date', 'after_or_equal:start_date'],
            'priority'   => ['nullable', Rule::in(Complaint::PRIORITIES)],
            'sort'       => ['nullable', Rule::in(['newest', 'oldest', 'urgency'])],
            'status'     => ['nullable', 'string'],
        ]);

        $perPage = $request->input('per_page', 10);

        $baseQuery = Complaint::query();

        /*
         * Dates arrive as YYYY-MM-DD strings in the app timezone (Asia/Kuala_Lumpur).
         * The DB session is also set to +08:00, so no UTC conversion is needed.
         */
        $tz = config('app.timezone');

        if ($request->filled('start_date')) {
            $start = Carbon::createFromFormat('Y-m-d', $request->input('start_date'), $tz)->startOfDay();
            $baseQuery->where('created_at', '>=', $start);
        }

        if ($request->filled('end_date')) {
            $end = Carbon::createFromFormat('Y-m-d', $request->input('end_date'), $tz)->endOfDay();
            $baseQuery->where('created_at', '<=', $end);
        }

        $statusCounts = [
            'total'       => (clone $baseQuery)->count(),
            'pending'     => (clone $baseQuery)->where('status', 'Pending')->count(),
            'in_progress' => (clone $baseQuery)->where('status', 'In Progress')->count(),
            'resolved'    => (clone $baseQuery)->where('status', 'Resolved')->count(),
            'rejected'    => (clone $baseQuery)->where('status', 'Rejected')->count(),
        ];

        $query = (clone $baseQuery)
            ->with(['user', 'responses.admin']);

        if ($request->filled('status') && strtolower($request->input('status')) !== 'all') {
            $statusMap = [
                'pending'     => 'Pending',
                'in_progress' => 'In Progress',
                'resolved'    => 'Resolved',
                'rejected'    => 'Rejected',
            ];
            $rawStatus = $request->input('status');
            $mapped = $statusMap[strtolower($rawStatus)] ?? $rawStatus;
            $query->where('status', $mapped);
        }

        $this->applyPriorityFilterAndSort($query, $request);

        $complaints = $query->paginate((int) $perPage);

        return response()->json(array_merge(
            $complaints->toArray(),
            ['status_counts' => $statusCounts]
        ));
    }

    /**
     * Display the full details of a specific complaint.
     *
     * Admins can view any complaint in the system regardless of ownership.
     *
     * @param  int  $id
     * @return JsonResponse
     */
    public function show(int $id): JsonResponse
    {
        $complaint = Complaint::with([
            'user',
            'responses.admin',
            'responses.photos',
            'priorityUpdater:id,name',
        ])->findOrFail($id);

        $complaint->setAttribute('has_resolution_photo', $complaint->hasResolutionPhoto());

        return response()->json($complaint);
    }

    /**
     * Search across all complaints in the system.
     *
     * Supports filtering by record_id, description, location, status,
     * AI category, and the submitting user's name.
     *
     * @param  Request  $request
     * @return JsonResponse
     */
    public function search(Request $request): JsonResponse
    {
        $request->validate([
            'priority' => ['nullable', Rule::in(Complaint::PRIORITIES)],
            'sort'     => ['nullable', Rule::in(['newest', 'oldest', 'urgency'])],
        ]);

        $query = Complaint::with('user');

        /*
        |--------------------------------------------------------------------------
        | Apply Search Filters
        |--------------------------------------------------------------------------
        | q         : general text search across multiple fields.
        | status    : exact status filter.
        | category  : exact category filter.
        | user_name : filter by the name of the user who submitted.
        | priority  : exact urgency filter (ADP2 V2).
        */
        if ($request->filled('q')) {
            $searchTerm = $request->input('q');
            $query->where(function ($q) use ($searchTerm) {
                $q->where('record_id', 'like', "%{$searchTerm}%")
                  ->orWhere('description', 'like', "%{$searchTerm}%")
                  ->orWhere('location', 'like', "%{$searchTerm}%")
                  ->orWhere('category', 'like', "%{$searchTerm}%");
            });
        }

        if ($request->filled('status')) {
            $query->where('status', $request->input('status'));
        }

        if ($request->filled('category')) {
            $query->where('category', $request->input('category'));
        }

        if ($request->filled('user_name')) {
            $query->whereHas('user', function ($q) use ($request) {
                $q->where('name', 'like', '%' . $request->input('user_name') . '%');
            });
        }

        $this->applyPriorityFilterAndSort($query, $request);

        $perPage = $request->input('per_page', 10);
        $complaints = $query->paginate((int) $perPage);

        return response()->json($complaints);
    }

    /**
     * Respond to a specific complaint (UC020).
     *
     * Appends a response to the complaint thread. ADP2 V2 additions:
     *  - optional resolution photos (`photos[]`, images only);
     *  - the author is the authenticated admin (Sanctum token);
     *  - an identical re-submission within a few seconds is ignored;
     *  - the complaint owner gets an in-app notification once saved.
     *
     * @param  Request  $request
     * @param  int  $id
     * @return JsonResponse
     */
    public function respond(Request $request, int $id): JsonResponse
    {
        $validated = $request->validate([
            'admin_response' => ['required', 'string', 'min:5', 'max:5000'],
            'photos'         => ['nullable', 'array', 'max:' . self::MAX_PHOTOS],
            'photos.*'       => ['file', 'image', 'mimes:jpg,jpeg,png,webp', 'max:' . self::MAX_PHOTO_KB],
        ], [
            'photos.max'     => 'You can attach up to ' . self::MAX_PHOTOS . ' photos per response.',
            'photos.*.image' => 'Resolution evidence must be an image (JPG, PNG or WEBP).',
            'photos.*.mimes' => 'Resolution evidence must be an image (JPG, PNG or WEBP).',
            'photos.*.max'   => 'Each photo must be 5 MB or smaller.',
            // PHP rejected the file before Laravel saw it (usually upload_max_filesize in php.ini)
            'photos.*.uploaded' => 'A photo could not be uploaded. It may be larger than the server allows ('
                . ini_get('upload_max_filesize') . 'B). Please choose a smaller photo.',
        ]);

        $adminId = $request->user()->id;
        $message = trim($validated['admin_response']);
        $storedPaths = [];

        try {
            [$complaint, $response, $isDuplicate] = DB::transaction(function () use ($request, $id, $adminId, $message, &$storedPaths) {
                // Lock the complaint row so concurrent double-submits are serialised.
                $complaint = Complaint::whereKey($id)->lockForUpdate()->firstOrFail();

                $duplicate = ComplaintResponse::where('complaint_id', $complaint->id)
                    ->where('admin_id', $adminId)
                    ->where('message', $message)
                    ->where('created_at', '>=', now()->subSeconds(self::DUPLICATE_WINDOW_SECONDS))
                    ->latest('id')
                    ->first();

                if ($duplicate) {
                    return [$complaint, $duplicate, true];
                }

                $response = ComplaintResponse::create([
                    'complaint_id' => $complaint->id,
                    'admin_id'     => $adminId,
                    'message'      => $message,
                ]);

                foreach ($request->file('photos', []) as $photo) {
                    $path = $photo->store("complaint-resolutions/{$complaint->id}", 'public');

                    if (! $path) {
                        throw new \RuntimeException('Failed to store resolution photo.');
                    }

                    $storedPaths[] = $path;

                    ComplaintResponsePhoto::create([
                        'complaint_response_id' => $response->id,
                        'path'                  => $path,
                        'original_name'         => mb_substr($photo->getClientOriginalName(), 0, 255),
                        'mime_type'             => $photo->getMimeType(),
                        'size'                  => $photo->getSize(),
                    ]);
                }

                return [$complaint, $response, false];
            });
        } catch (\Throwable $e) {
            // Nothing was committed: remove any files already written to disk.
            if ($storedPaths) {
                Storage::disk('public')->delete($storedPaths);
            }

            if ($e instanceof \Illuminate\Database\Eloquent\ModelNotFoundException) {
                throw $e;
            }

            Log::error('Complaint response failed: ' . $e->getMessage());

            return response()->json([
                'message' => 'Failed to save the response and photos. Nothing was saved; please try again.',
            ], 500);
        }

        // Notify the owner only after the response has been committed.
        if (! $isDuplicate) {
            $this->notifyOwner($complaint, new ComplaintResponseAdded($complaint, $response));
        }

        return response()->json([
            'message'   => $isDuplicate ? 'Response already submitted.' : 'Response submitted successfully.',
            'duplicate' => $isDuplicate,
            'complaint' => $complaint->fresh(['user', 'responses.admin', 'responses.photos']),
        ]);
    }

    /**
     * Update the progress status of a complaint (UC021).
     *
     * Admins can transition a complaint to one of the four allowed states:
     * Pending, In Progress, Resolved, or Rejected.
     *
     * ADP2 V2: marking Resolved requires at least one admin-uploaded
     * resolution photo; the owner is notified only when the status
     * actually changes.
     *
     * @param  Request  $request
     * @param  int  $id
     * @return JsonResponse
     */
    public function updateStatus(Request $request, int $id): JsonResponse
    {
        $validated = $request->validate([
            'status' => ['required', 'string', Rule::in(['Pending', 'In Progress', 'Resolved', 'Rejected'])],
        ]);

        $newStatus = $validated['status'];

        [$complaint, $oldStatus] = DB::transaction(function () use ($id, $newStatus) {
            $complaint = Complaint::whereKey($id)->lockForUpdate()->firstOrFail();
            $oldStatus = $complaint->status;

            if ($oldStatus === $newStatus) {
                return [$complaint, null]; // no change → no notification
            }

            if ($newStatus === 'Resolved' && ! $complaint->hasResolutionPhoto()) {
                throw ValidationException::withMessages([
                    'status' => 'Please attach at least one resolution photo before marking this complaint as Resolved.',
                ]);
            }

            $complaint->update(['status' => $newStatus]);

            return [$complaint, $oldStatus];
        });

        if ($oldStatus !== null) {
            $this->notifyOwner($complaint, new ComplaintStatusUpdated($complaint, $oldStatus, $newStatus));
        }

        return response()->json([
            'message'   => $oldStatus === null ? 'Status unchanged.' : 'Status updated successfully.',
            'changed'   => $oldStatus !== null,
            'complaint' => $complaint->fresh('user'),
        ]);
    }

    /**
     * ADP2 V2 — manually override a complaint's urgency level.
     *
     * The override is recorded with source 'admin' so it is never replaced
     * by an AI suggestion afterwards.
     */
    public function updatePriority(Request $request, int $id): JsonResponse
    {
        $validated = $request->validate([
            'priority' => ['required', Rule::in(Complaint::PRIORITIES)],
        ]);

        $complaint = Complaint::findOrFail($id);

        $complaint->update([
            'priority'            => $validated['priority'],
            'priority_source'     => Complaint::PRIORITY_SOURCE_ADMIN,
            'priority_updated_by' => $request->user()->id,
            'priority_updated_at' => now(),
        ]);

        return response()->json([
            'message'   => 'Urgency level updated successfully.',
            'complaint' => $complaint->fresh(['user', 'priorityUpdater:id,name']),
        ]);
    }

    /**
     * ADP2 V2 — UC035 Generate Draft Response.
     *
     * Returns an AI draft for the admin to review. Nothing is saved or sent;
     * the admin must still submit the response through respond().
     */
    public function suggestReply(Request $request, int $id): JsonResponse
    {
        $validated = $request->validate([
            'lang' => ['nullable', Rule::in(['en', 'ms'])],
        ]);

        $complaint = Complaint::with('responses')->findOrFail($id);

        try {
            $draft = (new GeminiService())->draftComplaintReply([
                'record_id'          => $complaint->record_id,
                'title'              => $complaint->title,
                'category'           => $complaint->category,
                'location'           => $complaint->location,
                'description'        => $complaint->description,
                'status'             => $complaint->status,
                'created_at'         => optional($complaint->created_at)->format('d/m/Y'),
                'previous_responses' => $complaint->responses->pluck('message')->all(),
            ], $validated['lang'] ?? 'en');
        } catch (\Throwable $e) {
            Log::warning('Gemini suggestReply failed: ' . $e->getMessage());

            $rateLimited = str_contains(strtolower($e->getMessage()), 'rate limit');

            return response()->json([
                'message' => $rateLimited
                    ? 'The AI service is busy. Please wait a moment and try again, or type your response manually.'
                    : 'The AI draft service is unavailable right now. You can still type your response manually.',
            ], 503);
        }

        return response()->json(['draft' => $draft]);
    }

    /* ── Helpers ─────────────────────────────────────────────────────── */

    /**
     * Shared urgency filter + ordering for index() and search().
     */
    private function applyPriorityFilterAndSort(Builder $query, Request $request): void
    {
        if ($request->filled('priority')) {
            $query->where('priority', $request->input('priority'));
        }

        match ($request->input('sort', 'newest')) {
            'urgency' => $query->orderByUrgency()->orderBy('created_at', 'desc'),
            'oldest'  => $query->orderBy('created_at', 'asc'),
            default   => $query->orderBy('created_at', 'desc'),
        };
    }

    /**
     * Send an in-app notification to the complaint owner. A notification
     * failure must never undo or fail the admin's committed action.
     */
    private function notifyOwner(Complaint $complaint, $notification): void
    {
        try {
            $complaint->user?->notify($notification);
        } catch (\Throwable $e) {
            Log::error('Failed to create complaint notification: ' . $e->getMessage());
        }
    }
}
