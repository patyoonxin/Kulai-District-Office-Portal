<?php

namespace App\Services;

use App\Models\Complaint;
use App\Models\Faq;
use App\Models\User;

/**
 * The predefined backend functions ("tools") the AI agent may ask for.
 * ------------------------------------------------------------------
 * Gemini never touches the database. It only names a function and its
 * arguments; this class decides what actually runs.
 *
 * Every function is READ-ONLY, and complaint functions always filter by
 * the logged-in user passed in by Laravel. There is deliberately no
 * user_id parameter, so neither the AI nor the citizen can ask for
 * somebody else's records.
 */
class ChatbotToolService
{
    public const COMPLAINT_STATUSES = ['Pending', 'In Progress', 'Resolved', 'Rejected'];

    private const MAX_COMPLAINTS = 10;
    private const MAX_FAQS = 5;

    /** Function descriptions sent to Gemini. It picks a tool by reading these. */
    public function declarations(): array
    {
        return [
            [
                'name' => 'get_my_complaints',
                'description' => 'List the complaints submitted by the citizen in this chat, newest first, with their current status. '
                    .'Use for questions such as "what is my complaint status", "how many complaints do I have", '
                    .'or to find the reference number of a complaint the citizen only describes.',
                'parameters' => [
                    'type' => 'OBJECT',
                    'properties' => [
                        'status' => [
                            'type' => 'STRING',
                            'enum' => self::COMPLAINT_STATUSES,
                            'description' => 'Only return complaints with this status. Omit to return all.',
                        ],
                    ],
                ],
            ],
            [
                'name' => 'get_complaint_details',
                'description' => 'Get full details of ONE complaint of the citizen in this chat, including every reply from the administrators. '
                    .'Use when the citizen asks for progress, updates, replies or details of a specific complaint.',
                'parameters' => [
                    'type' => 'OBJECT',
                    'properties' => [
                        'record_id' => [
                            'type' => 'STRING',
                            'description' => 'Complaint reference number, e.g. CMP-20260630-E9A5. '
                                .'If unknown, call get_my_complaints first. Never guess it.',
                        ],
                    ],
                    'required' => ['record_id'],
                ],
            ],
            [
                'name' => 'search_faq',
                'description' => 'Search the official FAQ of Pejabat Daerah Kulai. '
                    .'Use for general questions about services, procedures or how to use the portal.',
                'parameters' => [
                    'type' => 'OBJECT',
                    'properties' => [
                        'query' => [
                            'type' => 'STRING',
                            'description' => 'Important keywords in BOTH English and Malay, separated by spaces, e.g. "complaint aduan".',
                        ],
                    ],
                    'required' => ['query'],
                ],
            ],
            [
                'name' => 'offer_live_agent',
                'description' => 'Show the citizen a button to chat with a human administrator. '
                    .'Use when the other functions cannot answer an office-related question, when the citizen asks for a human, '
                    .'or when they report a danger or emergency.',
            ],
        ];
    }

    /**
     * Run one function requested by Gemini.
     * Unknown names are refused, so the AI can only use what is listed above.
     */
    public function run(string $name, array $args, ?User $user): array
    {
        return match ($name) {
            'get_my_complaints' => $this->getMyComplaints($user, $args['status'] ?? null),
            'get_complaint_details' => $this->getComplaintDetails($user, $args['record_id'] ?? null),
            'search_faq' => $this->searchFaq($args['query'] ?? null),
            'offer_live_agent' => [
                'button_shown' => true,
                'note' => 'A "Contact Live Agent" button appears BELOW your message. The citizen is not connected until they click it.',
            ],
            default => ['error' => 'unknown_function'],
        };
    }

    private function getMyComplaints(?User $user, mixed $status): array
    {
        if (! $user) {
            return $this->loginRequired();
        }

        $status = in_array($status, self::COMPLAINT_STATUSES, true) ? $status : null;

        $query = Complaint::where('user_id', $user->id)
            ->when($status, fn ($q) => $q->where('status', $status));

        return [
            'status_filter' => $status ?? 'all',
            'total' => (clone $query)->count(),
            'complaints' => $query->with('responses')
                ->latest()
                ->limit(self::MAX_COMPLAINTS)
                ->get()
                ->map(fn (Complaint $c) => $this->summary($c))
                ->all(),
        ];
    }

    private function getComplaintDetails(?User $user, mixed $recordId): array
    {
        if (! $user) {
            return $this->loginRequired();
        }

        $complaint = is_string($recordId)
            ? Complaint::with('responses')
                ->where('user_id', $user->id)
                ->where('record_id', strtoupper(trim($recordId)))
                ->first()
            : null;

        if (! $complaint) {
            // Same answer whether it does not exist or belongs to someone else.
            return [
                'error' => 'not_found',
                'message' => 'This citizen has no complaint with that reference number.',
            ];
        }

        return [
            'complaint' => $this->summary($complaint) + [
                'description' => $complaint->description,
                'admin_replies' => $complaint->responses
                    ->map(fn ($r) => [
                        'message' => $r->message,
                        'date' => $r->created_at?->format('Y-m-d H:i'),
                    ])
                    ->all(),
            ],
        ];
    }

    /** Also used on its own as a fallback when Gemini is unavailable. */
    public function searchFaq(mixed $query): array
    {
        $words = is_string($query)
            ? array_unique(array_filter(
                preg_split('/[^\p{L}\p{N}]+/u', mb_strtolower($query)),
                fn ($w) => mb_strlen($w) > 2
            ))
            : [];

        $published = Faq::where('status', 'published')->get();

        // Keywords and questions say more about the topic than the answer text.
        $matches = $published
            ->map(function (Faq $faq) use ($words) {
                $strong = mb_strtolower("{$faq->keywords} {$faq->question_eng} {$faq->question_malay}");
                $weak = mb_strtolower("{$faq->answer_eng} {$faq->answer_malay}");
                $score = 0;
                foreach ($words as $word) {
                    $score += str_contains($strong, $word) ? 3 : (str_contains($weak, $word) ? 1 : 0);
                }

                return ['faq' => $faq, 'score' => $score];
            })
            ->filter(fn ($m) => $m['score'] > 0)
            ->sortByDesc('score')
            ->take(self::MAX_FAQS);

        if ($matches->isEmpty()) {
            return [
                'results' => [],
                'available_topics' => $published->take(20)->pluck('question_eng')->all(),
            ];
        }

        return [
            'results' => $matches->map(fn ($m) => [
                'question_eng' => $m['faq']->question_eng,
                'answer_eng' => $m['faq']->answer_eng,
                'question_malay' => $m['faq']->question_malay,
                'answer_malay' => $m['faq']->answer_malay,
            ])->values()->all(),
        ];
    }

    private function summary(Complaint $complaint): array
    {
        $latest = $complaint->responses->last();

        return [
            'record_id' => $complaint->record_id,
            'title' => $complaint->title,
            'status' => $complaint->status,
            'category' => $complaint->category,
            'location' => $complaint->location,
            'submitted_on' => $complaint->created_at?->format('Y-m-d'),
            'last_updated' => $complaint->updated_at?->format('Y-m-d'),
            'latest_admin_reply' => $latest?->message,
        ];
    }

    private function loginRequired(): array
    {
        return [
            'error' => 'login_required',
            'message' => 'The citizen is not logged in. Ask them to log in to see their complaints.',
        ];
    }
}
