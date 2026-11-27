<?php
// ============================================================
// FILE: app/Http/Controllers/FaqController.php
// Module 7 — FAQ & Knowledge Base Subsystem (V2 Phase 1 + Phase 2)
// UC029-032, UC041-042 (Expiry), UC045-046 (Version History & Recycle Bin)
// ============================================================

namespace App\Http\Controllers;

use App\Models\Faq;
use App\Models\FaqSubmission;
use App\Models\FaqVersion;
use App\Services\FaqSemanticGuardService;
use Carbon\Carbon;
use Illuminate\Http\Request;

class FaqController extends Controller
{
    /**
     * Helper to resolve actor name and role from authenticated user (with safe fallback).
     */
    private function resolveActor(Request $request): array
    {
        $user = $request->user();
        if ($user) {
            $role = ucfirst(strtolower($user->role ?? 'Admin'));
            return [
                'name' => $user->name ?? 'Admin Kulai',
                'role' => $role,
            ];
        }

        return [
            'name' => 'Admin Kulai',
            'role' => 'Admin',
        ];
    }

    /**
     * Compute field-level diffs between an FAQ snapshot before and after an update.
     */
    private function computeDiffs(array $before, array $after): array
    {
        $labels = [
            'question_eng'   => 'Question (EN)',
            'answer_eng'     => 'Answer (EN)',
            'question_malay' => 'Question (BM)',
            'answer_malay'   => 'Answer (BM)',
            'keywords'       => 'Keywords',
            'category'       => 'Category',
            'status'         => 'Status',
            'expires_at'     => 'Expiry Date',
        ];

        $diffs = [];
        foreach ($labels as $key => $label) {
            $oldVal = $before[$key] ?? null;
            $newVal = $after[$key] ?? null;

            if ($key === 'expires_at') {
                $oldVal = $oldVal ? Carbon::parse($oldVal)->format('d M Y') : 'No expiry';
                $newVal = $newVal ? Carbon::parse($newVal)->format('d M Y') : 'No expiry';
            } else {
                $oldVal = trim((string) ($oldVal ?? ''));
                $newVal = trim((string) ($newVal ?? ''));
            }

            if ($oldVal !== $newVal) {
                $diffs[] = [
                    'field'  => $label,
                    'before' => $oldVal !== '' ? $oldVal : '(empty)',
                    'after'  => $newVal !== '' ? $newVal : '(empty)',
                ];
            }
        }

        return $diffs;
    }

    /**
     * Record a snapshot in faq_versions for audit trail & restore.
     */
    private function recordVersion(
        Faq $faq,
        array $actor,
        string $summary,
        array $diffEntries = []
    ): FaqVersion {
        return FaqVersion::create([
            'faq_id'         => $faq->faq_id,
            'version_number' => $faq->version ?? 1,
            'question_eng'   => $faq->question_eng,
            'answer_eng'     => $faq->answer_eng,
            'question_malay' => $faq->question_malay,
            'answer_malay'   => $faq->answer_malay,
            'keywords'       => $faq->keywords,
            'category'       => $faq->category,
            'status'         => $faq->status,
            'expires_at'     => $faq->expires_at,
            'change_summary' => $summary,
            'diff_entries'   => !empty($diffEntries) ? $diffEntries : null,
            'edited_by_name' => $actor['name'],
            'edited_by_role' => $actor['role'],
            'created_at'     => now(),
        ]);
    }

    // ──────────────────────────────────────────────────────────
    // UC029: View FAQ List (Public — Published & Non-Expired)
    // GET /api/faq
    // ──────────────────────────────────────────────────────────
    public function index()
    {
        try {
            Faq::expireOverdue();

            $faqs = Faq::where('status', 'published')
                ->orderBy('category')
                ->orderBy('question_eng')
                ->get();

            if ($faqs->isEmpty()) {
                return response()->json([
                    'message'  => 'No FAQ information available',
                    'has_data' => false,
                    'data'     => [],
                ], 200);
            }

            return response()->json([
                'has_data' => true,
                'data'     => $faqs,
            ]);

        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Unable to retrieve FAQ list',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    // ──────────────────────────────────────────────────────────
    // Admin: Get ALL FAQs + Governance Metrics & 7-Day Expiry Alerts
    // GET /api/admin/faq
    // ──────────────────────────────────────────────────────────
    public function adminIndex()
    {
        try {
            Faq::expireOverdue();

            $faqs = Faq::orderByDesc('updated_at')
                ->orderBy('category')
                ->get();

            $now = Carbon::now();
            $sevenDaysLater = $now->copy()->addDays(7)->endOfDay();

            $expiringSoon = $faqs->filter(function ($faq) use ($now, $sevenDaysLater) {
                return $faq->status === 'published'
                    && $faq->expires_at !== null
                    && $faq->expires_at->gt($now)
                    && $faq->expires_at->lte($sevenDaysLater);
            })->sortBy('expires_at')->values();

            $binCount = Faq::onlyTrashed()->count();
            $pendingSubmissions = FaqSubmission::with('faq')
                ->where('status', 'pending_review')
                ->orderByDesc('updated_at')
                ->get();

            return response()->json([
                'has_data'            => $faqs->isNotEmpty(),
                'total'               => $faqs->count(),
                'published'           => $faqs->where('status', 'published')->count(),
                'draft'               => $faqs->where('status', 'draft')->count(),
                'pending'             => $pendingSubmissions->count(),
                'expiring'            => $expiringSoon->count(),
                'bin'                 => $binCount,
                'expiring_soon'       => $expiringSoon,
                'pending_submissions' => $pendingSubmissions,
                'data'                => $faqs,
            ]);

        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Unable to retrieve FAQ list',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    // ──────────────────────────────────────────────────────────
    // UC045: View FAQ Version History Timeline
    // GET /api/admin/faq/{id}/versions
    // ──────────────────────────────────────────────────────────
    public function versions($id)
    {
        try {
            $faq = Faq::withTrashed()->where('faq_id', $id)->first();

            if (!$faq) {
                return response()->json([
                    'message' => 'FAQ not found',
                ], 404);
            }

            $versions = $faq->versions()->get();

            // Bootstrap initial v1 snapshot for legacy V1 FAQs that have no version rows yet
            if ($versions->isEmpty()) {
                $initial = FaqVersion::create([
                    'faq_id'         => $faq->faq_id,
                    'version_number' => $faq->version ?? 1,
                    'question_eng'   => $faq->question_eng,
                    'answer_eng'     => $faq->answer_eng,
                    'question_malay' => $faq->question_malay,
                    'answer_malay'   => $faq->answer_malay,
                    'keywords'       => $faq->keywords,
                    'category'       => $faq->category,
                    'status'         => $faq->status,
                    'expires_at'     => $faq->expires_at,
                    'change_summary' => 'Initial FAQ entry recorded from Knowledge Base.',
                    'diff_entries'   => null,
                    'edited_by_name' => $faq->updated_by_name ?? 'Admin Kulai',
                    'edited_by_role' => $faq->updated_by_role ?? 'Admin',
                    'created_at'     => $faq->created_at ?? now(),
                ]);
                $versions = collect([$initial]);
            }

            return response()->json([
                'faq'      => $faq,
                'count'    => $versions->count(),
                'versions' => $versions,
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Unable to retrieve version history',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    // ──────────────────────────────────────────────────────────
    // UC045: Restore an Earlier FAQ Version
    // POST /api/admin/faq/{id}/versions/{versionId}/restore
    // ──────────────────────────────────────────────────────────
    public function restoreVersion(Request $request, $id, $versionId)
    {
        try {
            $faq = Faq::find($id);
            if (!$faq) {
                return response()->json([
                    'message' => 'FAQ not found',
                ], 404);
            }

            $target = FaqVersion::where('faq_id', $faq->faq_id)
                ->where('version_id', $versionId)
                ->first();

            if (!$target) {
                return response()->json([
                    'message' => 'Version snapshot not found',
                ], 404);
            }

            $actor = $this->resolveActor($request);
            $before = $faq->toArray();

            $newVersionNumber = ($faq->version ?? 1) + 1;
            $faq->update([
                'question_eng'    => $target->question_eng,
                'answer_eng'      => $target->answer_eng,
                'question_malay'  => $target->question_malay,
                'answer_malay'    => $target->answer_malay,
                'keywords'        => $target->keywords,
                'category'        => $target->category,
                'status'          => $target->status === 'published' ? 'published' : 'draft',
                'expires_at'      => $target->expires_at,
                'auto_expired'    => false,
                'version'         => $newVersionNumber,
                'updated_by_name' => $actor['name'],
                'updated_by_role' => $actor['role'],
            ]);

            $fresh = $faq->fresh();
            $diffs = $this->computeDiffs($before, $fresh->toArray());

            $this->recordVersion(
                $fresh,
                $actor,
                "Restored content from v{$target->version_number}.",
                $diffs
            );

            return response()->json([
                'message'  => "FAQ restored to v{$target->version_number} (saved as v{$newVersionNumber})",
                'data'     => $fresh,
                'versions' => $fresh->versions()->get(),
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Unable to restore FAQ version',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    // ──────────────────────────────────────────────────────────
    // UC046: List Soft-Deleted FAQs (Recycle Bin)
    // GET /api/admin/faq/bin
    // ──────────────────────────────────────────────────────────
    public function binIndex()
    {
        try {
            $trashed = Faq::onlyTrashed()
                ->orderByDesc('deleted_at')
                ->get();

            return response()->json([
                'has_data' => $trashed->isNotEmpty(),
                'count'    => $trashed->count(),
                'data'     => $trashed,
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Unable to retrieve recycle bin',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    // ──────────────────────────────────────────────────────────
    // UC046: Restore Soft-Deleted FAQ from Recycle Bin
    // POST /api/admin/faq/{id}/restore
    // ──────────────────────────────────────────────────────────
    public function restore(Request $request, $id)
    {
        try {
            $faq = Faq::onlyTrashed()->where('faq_id', $id)->first();

            if (!$faq) {
                return response()->json([
                    'message' => 'Deleted FAQ not found',
                ], 404);
            }

            $actor = $this->resolveActor($request);
            $faq->restore();
            $faq->update([
                'updated_by_name' => $actor['name'],
                'updated_by_role' => $actor['role'],
                'deleted_by_name' => null,
            ]);

            return response()->json([
                'message' => 'FAQ restored successfully',
                'data'    => $faq->fresh(),
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Unable to restore FAQ',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    // ──────────────────────────────────────────────────────────
    // UC046: Permanently Delete FAQ from Recycle Bin
    // DELETE /api/admin/faq/{id}/force
    // ──────────────────────────────────────────────────────────
    public function forceDestroy($id)
    {
        try {
            $faq = Faq::onlyTrashed()->where('faq_id', $id)->first();

            if (!$faq) {
                return response()->json([
                    'message' => 'Deleted FAQ not found in Recycle Bin',
                ], 404);
            }

            $faq->forceDelete();

            return response()->json([
                'message' => 'FAQ permanently deleted',
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Unable to permanently delete FAQ',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    // ──────────────────────────────────────────────────────────
    // UC030: View FAQ Details
    // GET /api/faq/{id}
    // ──────────────────────────────────────────────────────────
    public function show($id)
    {
        try {
            $faq = Faq::find($id);

            if (!$faq) {
                return response()->json([
                    'message' => 'FAQ information not found',
                ], 404);
            }

            $faq->increment('views');

            return response()->json([
                'has_data' => true,
                'data'     => $faq,
            ]);

        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Unable to retrieve FAQ details',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    // ──────────────────────────────────────────────────────────
    // UC031: Search FAQ Information
    // GET /api/faq/search?q=keyword
    // ──────────────────────────────────────────────────────────
    public function search(Request $request)
    {
        $keyword = trim($request->get('q', ''));

        if (empty($keyword)) {
            return response()->json([
                'message' => 'Search field cannot be empty',
            ], 422);
        }

        try {
            Faq::expireOverdue();

            $faqs = Faq::where('status', 'published')
                ->where(function ($query) use ($keyword) {
                    $query->where('question_eng',   'LIKE', "%{$keyword}%")
                          ->orWhere('answer_eng',   'LIKE', "%{$keyword}%")
                          ->orWhere('question_malay','LIKE', "%{$keyword}%")
                          ->orWhere('answer_malay',  'LIKE', "%{$keyword}%")
                          ->orWhere('keywords',       'LIKE', "%{$keyword}%")
                          ->orWhere('category',       'LIKE', "%{$keyword}%");
                })
                ->get();

            if ($faqs->isEmpty()) {
                return response()->json([
                    'message'  => 'No matching FAQ found',
                    'has_data' => false,
                    'data'     => [],
                ], 200);
            }

            return response()->json([
                'has_data' => true,
                'keyword'  => $keyword,
                'count'    => $faqs->count(),
                'data'     => $faqs,
            ]);

        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Unable to process search request',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    // ──────────────────────────────────────────────────────────
    // UC043: Live Semantic Duplicate, Conflict & Safety Check
    // POST /api/admin/faq/semantic-check
    // ──────────────────────────────────────────────────────────
    public function semanticCheck(Request $request, FaqSemanticGuardService $guard)
    {
        $request->validate([
            'question_eng'   => 'nullable|string',
            'answer_eng'     => 'nullable|string',
            'question_malay' => 'nullable|string',
            'answer_malay'   => 'nullable|string',
            'keywords'       => 'nullable|string',
            'exclude_faq_id' => 'nullable|integer',
        ]);

        try {
            $result = $guard->analyze(
                $request->only(['question_eng', 'answer_eng', 'question_malay', 'answer_malay', 'keywords']),
                $request->filled('exclude_faq_id') ? (int) $request->exclude_faq_id : null
            );

            return response()->json($result);
        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Unable to run semantic check',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    // ──────────────────────────────────────────────────────────
    // UC043: Merge Suggested Keywords into an Existing FAQ
    // POST /api/admin/faq/{id}/merge-keywords
    // ──────────────────────────────────────────────────────────
    public function mergeKeywords(Request $request, $id, FaqSemanticGuardService $guard)
    {
        $request->validate([
            'keywords' => 'required|array|min:1',
            'keywords.*' => 'string',
        ]);

        try {
            $faq = Faq::find($id);
            if (!$faq) {
                return response()->json(['message' => 'Target FAQ not found'], 404);
            }

            if ($faq->versions()->count() === 0) {
                $this->recordVersion(
                    $faq,
                    [
                        'name' => $faq->updated_by_name ?? 'Admin Kulai',
                        'role' => $faq->updated_by_role ?? 'Admin',
                    ],
                    'Initial FAQ entry recorded prior to keyword merge.'
                );
            }

            $before = $faq->toArray();
            $existingList = array_values(array_filter(array_map('trim', explode(',', (string) $faq->keywords))));
            $existingLower = array_map('strtolower', $existingList);

            $added = [];
            foreach ($request->keywords as $kw) {
                $clean = trim($kw);
                if ($clean !== '' && !in_array(strtolower($clean), $existingLower, true)) {
                    $existingList[] = $clean;
                    $existingLower[] = strtolower($clean);
                    $added[] = $clean;
                }
            }

            if (empty($added)) {
                return response()->json([
                    'message' => 'All proposed keywords already exist on this FAQ.',
                    'data'    => $faq,
                ]);
            }

            $actor = $this->resolveActor($request);
            $newKeywords = implode(', ', $existingList);
            $newVec = $guard->generateEmbedding($guard->buildComparableText(array_merge(
                $faq->toArray(),
                ['keywords' => $newKeywords]
            )));

            $faq->update([
                'keywords'         => $newKeywords,
                'version'          => ($faq->version ?? 1) + 1,
                'updated_by_name'  => $actor['name'],
                'updated_by_role'  => $actor['role'],
                'embedding_vector' => $newVec ? json_encode($newVec) : $faq->embedding_vector,
            ]);

            $fresh = $faq->fresh();
            $diffs = $this->computeDiffs($before, $fresh->toArray());
            $this->recordVersion(
                $fresh,
                $actor,
                'Merged keywords from similar FAQ draft: ' . implode(', ', $added) . '.',
                $diffs
            );

            return response()->json([
                'message' => 'Keywords merged into FAQ #' . $faq->faq_id . ' successfully.',
                'added'   => $added,
                'data'    => $fresh,
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Unable to merge keywords',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    // ──────────────────────────────────────────────────────────
    // UC032 + UC041 + UC045: Add FAQ (records v1 snapshot)
    // POST /api/admin/faq
    // ──────────────────────────────────────────────────────────
    public function store(Request $request, FaqSemanticGuardService $guard)
    {
        $request->validate([
            'question_eng'   => 'required|string',
            'answer_eng'     => 'required|string',
            'question_malay' => 'nullable|string',
            'answer_malay'   => 'nullable|string',
            'keywords'       => 'nullable|string',
            'category'       => 'nullable|string',
            'status'         => 'nullable|in:published,draft',
            'expires_at'     => 'nullable|date',
        ]);

        try {
            // Enforce >85% duplicate block & prompt injection safety guard
            $analysis = $guard->analyze(
                $request->only(['question_eng', 'answer_eng', 'question_malay', 'answer_malay', 'keywords'])
            );
            if ($analysis['is_blocked']) {
                $reason = !empty($analysis['security_warnings'])
                    ? $analysis['security_warnings'][0]
                    : 'Blocked: This FAQ closely duplicates an existing entry (>85% semantic match).';

                return response()->json([
                    'message'  => $reason,
                    'analysis' => $analysis,
                ], 409);
            }

            $actor = $this->resolveActor($request);
            $expiresAt = $request->filled('expires_at')
                ? Carbon::parse($request->expires_at)->endOfDay()
                : null;

            $status = $request->status ?? 'published';
            $autoExpired = false;

            if ($status === 'published' && $expiresAt && $expiresAt->lte(now())) {
                $status = 'draft';
                $autoExpired = true;
            }

            $embedding = $guard->generateEmbedding($guard->buildComparableText($request->all()));

            $faq = Faq::create([
                'question_eng'     => $request->question_eng,
                'answer_eng'       => $request->answer_eng,
                'question_malay'   => $request->question_malay,
                'answer_malay'     => $request->answer_malay,
                'keywords'         => $request->keywords,
                'category'         => $request->category ?? 'General',
                'status'           => $status,
                'views'            => 0,
                'expires_at'       => $expiresAt,
                'auto_expired'     => $autoExpired,
                'version'          => 1,
                'updated_by_name'  => $actor['name'],
                'updated_by_role'  => $actor['role'],
                'embedding_vector' => $embedding ? json_encode($embedding) : null,
            ]);

            $summary = $status === 'published'
                ? 'Initial FAQ creation and published to Public Portal & AI Chatbot.'
                : 'Initial FAQ creation saved as Draft.';
            $this->recordVersion($faq, $actor, $summary);

            return response()->json([
                'message' => 'FAQ created successfully',
                'data'    => $faq,
            ], 201);

        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Unable to process FAQ request',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    // ──────────────────────────────────────────────────────────
    // UC032 + UC041 + UC045: Update FAQ (auto-records version + diff + safety guard)
    // PUT /api/admin/faq/{id}
    // ──────────────────────────────────────────────────────────
    public function update(Request $request, $id, FaqSemanticGuardService $guard)
    {
        $request->validate([
            'question_eng'   => 'sometimes|required|string',
            'answer_eng'     => 'sometimes|required|string',
            'question_malay' => 'nullable|string',
            'answer_malay'   => 'nullable|string',
            'keywords'       => 'nullable|string',
            'category'       => 'nullable|string',
            'status'         => 'nullable|in:published,draft',
            'expires_at'     => 'nullable|date',
            'change_summary' => 'nullable|string|max:255',
        ]);

        try {
            $faq = Faq::find($id);

            if (!$faq) {
                return response()->json([
                    'message' => 'FAQ not found',
                ], 404);
            }

            // Prompt-injection / harmful content guard on updates
            $safetyAnalysis = $guard->analyze(
                array_merge($faq->toArray(), $request->only([
                    'question_eng',
                    'answer_eng',
                    'question_malay',
                    'answer_malay',
                    'keywords',
                ])),
                (int) $faq->faq_id
            );
            if (!empty($safetyAnalysis['security_warnings'])) {
                return response()->json([
                    'message'  => $safetyAnalysis['security_warnings'][0],
                    'analysis' => $safetyAnalysis,
                ], 409);
            }

            // Ensure legacy FAQs have a baseline v1 before recording v2+
            if ($faq->versions()->count() === 0) {
                $this->recordVersion(
                    $faq,
                    [
                        'name' => $faq->updated_by_name ?? 'Admin Kulai',
                        'role' => $faq->updated_by_role ?? 'Admin',
                    ],
                    'Initial FAQ entry recorded prior to edit.'
                );
            }

            $before = $faq->toArray();
            $actor = $this->resolveActor($request);
            $payload = $request->only([
                'question_eng',
                'answer_eng',
                'question_malay',
                'answer_malay',
                'keywords',
                'category',
                'status',
            ]);

            if ($request->has('expires_at')) {
                $payload['expires_at'] = $request->filled('expires_at')
                    ? Carbon::parse($request->expires_at)->endOfDay()
                    : null;
            }

            $nextStatus = $payload['status'] ?? $faq->status;
            $nextExpiry = array_key_exists('expires_at', $payload)
                ? $payload['expires_at']
                : $faq->expires_at;

            if ($nextStatus === 'published' && $nextExpiry && $nextExpiry->lte(now())) {
                $payload['status'] = 'draft';
                $payload['auto_expired'] = true;
            } elseif ($nextStatus === 'published' || ($nextExpiry && $nextExpiry->gt(now()))) {
                $payload['auto_expired'] = false;
            }

            $payload['version'] = ($faq->version ?? 1) + 1;
            $payload['updated_by_name'] = $actor['name'];
            $payload['updated_by_role'] = $actor['role'];

            $newVec = $guard->generateEmbedding(
                $guard->buildComparableText(array_merge($faq->toArray(), $payload))
            );
            if ($newVec) {
                $payload['embedding_vector'] = json_encode($newVec);
            }

            $faq->update($payload);
            $fresh = $faq->fresh();

            $diffs = $this->computeDiffs($before, $fresh->toArray());
            $changedFields = array_map(fn ($d) => $d['field'], $diffs);
            $summary = $request->filled('change_summary')
                ? $request->change_summary
                : (!empty($changedFields)
                    ? 'Updated ' . implode(', ', $changedFields) . '.'
                    : 'Saved FAQ revision.');

            $this->recordVersion($fresh, $actor, $summary, $diffs);

            return response()->json([
                'message' => 'FAQ updated successfully',
                'data'    => $fresh,
            ]);

        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Unable to process FAQ request',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    // ──────────────────────────────────────────────────────────
    // UC041 + UC045: Quick Extend Expiry Date (records version)
    // PATCH /api/admin/faq/{id}/extend-expiry
    // ──────────────────────────────────────────────────────────
    public function extendExpiry(Request $request, $id)
    {
        $request->validate([
            'expires_at' => 'nullable|date',
            'republish'  => 'nullable|boolean',
        ]);

        try {
            $faq = Faq::find($id);

            if (!$faq) {
                return response()->json([
                    'message' => 'FAQ not found',
                ], 404);
            }

            if ($faq->versions()->count() === 0) {
                $this->recordVersion(
                    $faq,
                    [
                        'name' => $faq->updated_by_name ?? 'Admin Kulai',
                        'role' => $faq->updated_by_role ?? 'Admin',
                    ],
                    'Initial FAQ entry recorded prior to expiry update.'
                );
            }

            $before = $faq->toArray();
            $actor = $this->resolveActor($request);
            $expiresAt = $request->filled('expires_at')
                ? Carbon::parse($request->expires_at)->endOfDay()
                : null;

            $updates = [
                'expires_at'      => $expiresAt,
                'auto_expired'    => false,
                'version'         => ($faq->version ?? 1) + 1,
                'updated_by_name' => $actor['name'],
                'updated_by_role' => $actor['role'],
            ];

            if ($request->boolean('republish') && (!$expiresAt || $expiresAt->gt(now()))) {
                $updates['status'] = 'published';
            }

            $faq->update($updates);
            $fresh = $faq->fresh();

            $diffs = $this->computeDiffs($before, $fresh->toArray());
            $summary = $expiresAt
                ? 'Extended expiry date to ' . $expiresAt->format('d M Y') . '.'
                : 'Removed expiry date (set to permanent).';
            $this->recordVersion($fresh, $actor, $summary, $diffs);

            return response()->json([
                'message' => 'FAQ expiry date updated successfully',
                'data'    => $fresh,
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Unable to update expiry date',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    // ──────────────────────────────────────────────────────────
    // UC032 + UC046: Soft Delete FAQ (moves to Recycle Bin)
    // DELETE /api/admin/faq/{id}
    // ──────────────────────────────────────────────────────────
    public function destroy(Request $request, $id)
    {
        try {
            $faq = Faq::find($id);

            if (!$faq) {
                return response()->json([
                    'message' => 'FAQ not found',
                ], 404);
            }

            $actor = $this->resolveActor($request);
            $priorStatus = $faq->auto_expired
                ? 'Expired'
                : ucfirst(str_replace('_', ' ', $faq->status ?? 'Published'));

            $faq->update([
                'deleted_by_name' => $actor['name'],
                'prior_status'    => $priorStatus,
            ]);

            $faq->delete();

            return response()->json([
                'message' => 'FAQ moved to recycle bin',
            ]);

        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Unable to process FAQ request',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    // Get FAQ categories list
    // GET /api/faq-categories
    public function categories()
    {
        Faq::expireOverdue();

        $categories = Faq::where('status', 'published')
            ->select('category')
            ->distinct()
            ->pluck('category');

        return response()->json($categories);
    }

    // ──────────────────────────────────────────────────────────
    // UC044: Staff FAQ Submissions & Admin Review Desk (Phase 4)
    // GET /api/admin/faq/submissions
    // ──────────────────────────────────────────────────────────
    public function submissionsIndex()
    {
        try {
            $submissions = FaqSubmission::with('faq')
                ->orderByRaw("CASE WHEN status = 'pending_review' THEN 0 WHEN status = 'rejected' THEN 1 ELSE 2 END")
                ->orderByDesc('updated_at')
                ->get();

            return response()->json([
                'has_data'      => $submissions->isNotEmpty(),
                'pending_count' => $submissions->where('status', 'pending_review')->count(),
                'data'          => $submissions,
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Unable to retrieve FAQ submissions',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    // ──────────────────────────────────────────────────────────
    // UC048: Staff Submit New FAQ or Propose Edit to Live FAQ
    // POST /api/admin/faq/submissions
    // ──────────────────────────────────────────────────────────
    public function storeSubmission(Request $request, FaqSemanticGuardService $guard)
    {
        $request->validate([
            'faq_id'            => 'nullable|integer|exists:faq,faq_id',
            'question_eng'      => 'required|string',
            'answer_eng'        => 'required|string',
            'question_malay'    => 'nullable|string',
            'answer_malay'      => 'nullable|string',
            'keywords'          => 'nullable|string',
            'category'          => 'nullable|string',
            'expires_at'        => 'nullable|date',
            'submitted_by_name' => 'nullable|string|max:120',
        ]);

        try {
            $excludeId = $request->filled('faq_id') ? (int) $request->faq_id : null;
            $analysis = $guard->analyze(
                $request->only(['question_eng', 'answer_eng', 'question_malay', 'answer_malay', 'keywords']),
                $excludeId
            );

            if (!empty($analysis['security_warnings'])) {
                return response()->json([
                    'message'  => $analysis['security_warnings'][0],
                    'analysis' => $analysis,
                ], 409);
            }

            if (!$excludeId && !empty($analysis['blocked_matches'])) {
                return response()->json([
                    'message'  => 'Blocked: This submission closely duplicates an existing FAQ (>85% semantic match).',
                    'analysis' => $analysis,
                ], 409);
            }

            $semanticStatus = 'Clear';
            if (!empty($analysis['conflicts'])) {
                $semanticStatus = 'Conflict Flagged';
            } elseif (!empty($analysis['similar_matches'])) {
                $topSim = $analysis['similar_matches'][0]['similarity'] ?? 75;
                $semanticStatus = "Similar ({$topSim}%)";
            }

            $user = $request->user();
            $staffName = $request->filled('submitted_by_name')
                ? trim($request->submitted_by_name)
                : (($user && strtolower($user->role ?? '') === 'staff') ? $user->name : 'Siti Aishah');

            $expiresAt = $request->filled('expires_at')
                ? Carbon::parse($request->expires_at)->endOfDay()
                : null;

            $submission = FaqSubmission::create([
                'faq_id'            => $excludeId,
                'submission_type'   => $excludeId ? 'edit' : 'new',
                'question_eng'      => $request->question_eng,
                'answer_eng'        => $request->answer_eng,
                'question_malay'    => $request->question_malay,
                'answer_malay'      => $request->answer_malay,
                'keywords'          => $request->keywords,
                'category'          => $request->category ?? 'General',
                'expires_at'        => $expiresAt,
                'status'            => 'pending_review',
                'semantic_status'   => $semanticStatus,
                'submitted_by_name' => $staffName,
                'submitted_by_role' => 'Staff',
            ]);

            return response()->json([
                'message' => $excludeId
                    ? 'Staff edit submitted for Admin review. Current published version remains visible until approved.'
                    : 'New FAQ submitted for Admin review.',
                'data'    => $submission->load('faq'),
            ], 201);
        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Unable to submit FAQ for review',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    // ──────────────────────────────────────────────────────────
    // UC048: Staff Edit & Resubmit a Rejected Submission
    // PUT /api/admin/faq/submissions/{submissionId}
    // ──────────────────────────────────────────────────────────
    public function resubmitSubmission(Request $request, $submissionId, FaqSemanticGuardService $guard)
    {
        $request->validate([
            'question_eng'   => 'required|string',
            'answer_eng'     => 'required|string',
            'question_malay' => 'nullable|string',
            'answer_malay'   => 'nullable|string',
            'keywords'       => 'nullable|string',
            'category'       => 'nullable|string',
            'expires_at'     => 'nullable|date',
        ]);

        try {
            $submission = FaqSubmission::find($submissionId);
            if (!$submission) {
                return response()->json(['message' => 'Submission not found'], 404);
            }

            $analysis = $guard->analyze(
                $request->only(['question_eng', 'answer_eng', 'question_malay', 'answer_malay', 'keywords']),
                $submission->faq_id
            );

            if (!empty($analysis['security_warnings'])) {
                return response()->json(['message' => $analysis['security_warnings'][0]], 409);
            }

            $semanticStatus = 'Clear';
            if (!empty($analysis['conflicts'])) {
                $semanticStatus = 'Conflict Flagged';
            } elseif (!empty($analysis['similar_matches'])) {
                $topSim = $analysis['similar_matches'][0]['similarity'] ?? 75;
                $semanticStatus = "Similar ({$topSim}%)";
            }

            $submission->update([
                'question_eng'     => $request->question_eng,
                'answer_eng'       => $request->answer_eng,
                'question_malay'   => $request->question_malay,
                'answer_malay'     => $request->answer_malay,
                'keywords'         => $request->keywords,
                'category'         => $request->category ?? $submission->category,
                'expires_at'       => $request->filled('expires_at')
                    ? Carbon::parse($request->expires_at)->endOfDay()
                    : null,
                'status'           => 'pending_review',
                'semantic_status'  => $semanticStatus,
                'rejection_reason' => null,
                'reviewed_by_name' => null,
                'reviewed_at'      => null,
            ]);

            return response()->json([
                'message' => 'Submission revised and sent back for Admin review.',
                'data'    => $submission->fresh()->load('faq'),
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Unable to resubmit FAQ',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    // ──────────────────────────────────────────────────────────
    // UC044: Admin Approve & Publish Staff Submission
    // POST /api/admin/faq/submissions/{submissionId}/approve
    // ──────────────────────────────────────────────────────────
    public function approveSubmission(Request $request, $submissionId, FaqSemanticGuardService $guard)
    {
        try {
            $submission = FaqSubmission::with('faq')->find($submissionId);
            if (!$submission) {
                return response()->json(['message' => 'Submission not found'], 404);
            }

            if ($submission->status !== 'pending_review') {
                return response()->json(['message' => 'This submission has already been reviewed.'], 422);
            }

            $admin = $this->resolveActor($request);
            $embedding = $guard->generateEmbedding($guard->buildComparableText($submission->toArray()));

            if ($submission->submission_type === 'edit' && $submission->faq) {
                $faq = $submission->faq;
                if ($faq->versions()->count() === 0) {
                    $this->recordVersion(
                        $faq,
                        [
                            'name' => $faq->updated_by_name ?? 'Admin Kulai',
                            'role' => $faq->updated_by_role ?? 'Admin',
                        ],
                        'Initial FAQ entry recorded prior to staff revision.'
                    );
                }

                $before = $faq->toArray();
                $nextVersion = ($faq->version ?? 1) + 1;

                $faq->update([
                    'question_eng'     => $submission->question_eng,
                    'answer_eng'       => $submission->answer_eng,
                    'question_malay'   => $submission->question_malay,
                    'answer_malay'     => $submission->answer_malay,
                    'keywords'         => $submission->keywords,
                    'category'         => $submission->category ?? $faq->category,
                    'status'           => 'published',
                    'expires_at'       => $submission->expires_at,
                    'auto_expired'     => false,
                    'version'          => $nextVersion,
                    'updated_by_name'  => $submission->submitted_by_name,
                    'updated_by_role'  => 'Staff',
                    'embedding_vector' => $embedding ? json_encode($embedding) : $faq->embedding_vector,
                ]);

                $fresh = $faq->fresh();
                $diffs = $this->computeDiffs($before, $fresh->toArray());
                $this->recordVersion(
                    $fresh,
                    ['name' => $submission->submitted_by_name, 'role' => 'Staff'],
                    "Approved by {$admin['name']}: Staff revision published as v{$nextVersion}.",
                    $diffs
                );
            } else {
                $faq = Faq::create([
                    'question_eng'     => $submission->question_eng,
                    'answer_eng'       => $submission->answer_eng,
                    'question_malay'   => $submission->question_malay,
                    'answer_malay'     => $submission->answer_malay,
                    'keywords'         => $submission->keywords,
                    'category'         => $submission->category ?? 'General',
                    'status'           => 'published',
                    'views'            => 0,
                    'expires_at'       => $submission->expires_at,
                    'auto_expired'     => false,
                    'version'          => 1,
                    'updated_by_name'  => $submission->submitted_by_name,
                    'updated_by_role'  => 'Staff',
                    'embedding_vector' => $embedding ? json_encode($embedding) : null,
                ]);

                $this->recordVersion(
                    $faq,
                    ['name' => $submission->submitted_by_name, 'role' => 'Staff'],
                    "New staff FAQ approved and published by {$admin['name']}."
                );

                $submission->faq_id = $faq->faq_id;
            }

            $submission->update([
                'faq_id'           => $submission->faq_id,
                'status'           => 'approved',
                'reviewed_by_name' => $admin['name'],
                'reviewed_at'      => now(),
                'rejection_reason' => null,
            ]);

            return response()->json([
                'message' => 'Submission approved and published to Public Portal & AI Chatbot.',
                'data'    => $submission->fresh()->load('faq'),
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Unable to approve submission',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    // ──────────────────────────────────────────────────────────
    // UC044: Admin Reject Staff Submission with Reason
    // POST /api/admin/faq/submissions/{submissionId}/reject
    // ──────────────────────────────────────────────────────────
    public function rejectSubmission(Request $request, $submissionId)
    {
        $request->validate([
            'rejection_reason' => 'required|string|min:5',
        ]);

        try {
            $submission = FaqSubmission::find($submissionId);
            if (!$submission) {
                return response()->json(['message' => 'Submission not found'], 404);
            }

            if ($submission->status !== 'pending_review') {
                return response()->json(['message' => 'This submission has already been reviewed.'], 422);
            }

            $admin = $this->resolveActor($request);
            $submission->update([
                'status'           => 'rejected',
                'rejection_reason' => trim($request->rejection_reason),
                'reviewed_by_name' => $admin['name'],
                'reviewed_at'      => now(),
            ]);

            return response()->json([
                'message' => 'Submission rejected and feedback sent back to staff.',
                'data'    => $submission->fresh()->load('faq'),
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Unable to reject submission',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }
}
