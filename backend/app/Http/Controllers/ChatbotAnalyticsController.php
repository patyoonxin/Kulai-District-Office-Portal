<?php

namespace App\Http\Controllers;

use App\Models\ChatConversation;
use App\Models\ChatMessage;
use App\Services\GeminiService;
use App\Services\QueryCategorizationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Carbon\Carbon;

class ChatbotAnalyticsController extends Controller
{
    public function __construct(
        private readonly QueryCategorizationService $categorizationService
    ) {
    }

    /**
     * UC022: Analyze Chatbot Interactions
     *
     * Reads persisted AI categorisation (ai_topic) from chat_messages so
     * analyze() and categorizeQueries() always show consistent categories.
     */
    public function analyze(): JsonResponse
    {
        $totalConversations = ChatConversation::count();
        $totalMessages = ChatMessage::count();

        if ($totalConversations === 0) {
            return response()->json([
                'no_data' => true,
                'message' => 'No chatbot data available.',
                'total_conversations' => 0,
                'total_messages' => 0,
                'user_messages' => 0,
                'admin_replies' => 0,
                'persisted_count' => 0,
                'unprocessed_count' => 0,
                'stats' => [],
                'common_questions' => [],
                'recent_conversations' => [],
                'daily_sessions' => [],
            ]);
        }

        $openConvs = ChatConversation::where('status', 'open')->count();
        $closedConvs = ChatConversation::where('status', 'closed')->count();
        $pendingConvs = ChatConversation::where('status', 'pending')->count();

        $userMsgQuery = ChatMessage::whereHas('sender', fn($q) => $q->where('role', 'user'));
        $userMessages = (clone $userMsgQuery)->count();
        $persistedCount = (clone $userMsgQuery)->whereNotNull('categorized_at')->count();
        $unprocessedCount = (clone $userMsgQuery)->whereNull('categorized_at')->count();
        $adminReplies = ChatMessage::whereHas('sender', fn($q) => $q->where('role', 'admin'))->count();

        $repeatedMessages = $this->categorizationService->getPersistedTopicBreakdown();

        $messages = ChatMessage::with('sender')
            ->whereHas('sender', fn($q) => $q->where('role', 'user'))
            ->get();

        $keywordMap = [];
        $stopWords = [
            'saya', 'nak', 'macam', 'mana', 'yang', 'dan', 'atau', 'dengan',
            'ini', 'itu', 'ada', 'tak', 'tidak', 'untuk', 'dalam', 'boleh',
            'how', 'can', 'the', 'and', 'for', 'are', 'was', 'what', 'is',
        ];
        foreach ($messages as $msg) {
            $words = preg_split('/\s+/', strtolower($msg->message));
            foreach ($words as $word) {
                $word = preg_replace('/[^a-z0-9]/', '', $word);
                if (strlen($word) > 3 && !in_array($word, $stopWords, true)) {
                    $keywordMap[$word] = ($keywordMap[$word] ?? 0) + 1;
                }
            }
        }
        arsort($keywordMap);

        $dailySessions = [];
        for ($i = 29; $i >= 0; $i--) {
            $date = Carbon::now()->subDays($i);
            $label = $date->format('d/m');
            $count = ChatConversation::whereDate('created_at', $date->toDateString())->count();
            $dailySessions[] = ['day' => $label, 'sessions' => $count];
        }

        $recentConversations = ChatConversation::with([
            'user',
            'messages' => function ($q) {
                $q->orderBy('created_at', 'asc');
            },
        ])
            ->orderBy('updated_at', 'desc')
            ->limit(10)
            ->get()
            ->map(function ($conv) {
                $firstMsg = $conv->messages->first();
                $lastMsg = $conv->messages->last();
                $msgCount = $conv->messages->count();
                $userName = $conv->user?->name ?? 'Unknown';
                $initials = strtoupper(substr($userName, 0, 1))
                    . strtoupper(substr(explode(' ', $userName)[1] ?? $userName, 0, 1));

                return [
                    'id' => $conv->id,
                    'initials' => $initials,
                    'name' => $userName,
                    'message' => $firstMsg?->message ?? '-',
                    'last_message' => $lastMsg?->message ?? '-',
                    'msg_count' => $msgCount,
                    'status' => $conv->status,
                    'time' => Carbon::parse($conv->updated_at)->diffForHumans(),
                ];
            });

        return response()->json([
            'no_data' => false,
            'total_conversations' => $totalConversations,
            'total_messages' => $totalMessages,
            'user_messages' => $userMessages,
            'admin_replies' => $adminReplies,
            'persisted_count' => $persistedCount,
            'unprocessed_count' => $unprocessedCount,
            'stats' => [
                'open' => $openConvs,
                'closed' => $closedConvs,
                'pending' => $pendingConvs,
            ],
            'common_questions' => $repeatedMessages,
            'top_keywords' => array_slice($keywordMap, 0, 10, true),
            'daily_sessions' => $dailySessions,
            'recent_conversations' => $recentConversations,
        ]);
    }
    /**
     * UC023: Interpret Queries and Generate Responses
     *
     * Retrieves recent user messages from the database, forwards them
     * to the Gemini API to interpret intent and generate automated responses.
     *
     * A1: Interpret user queries using AI
     * A2: Generate automated responses
     * A3: Gemini API unavailable — fallback to keyword-based response
     * A4: Query too vague — display default response
     *
     * @param  Request       $request
     * @param  GeminiService $gemini
     * @return JsonResponse
     */
    public function interpretQueries(Request $request, GeminiService $gemini): JsonResponse
    {
        // Fetch latest user messages from chat_messages table
        $userMessages = ChatMessage::with(['sender', 'conversation'])
            ->whereHas('sender', fn($q) => $q->where('role', 'user'))
            ->orderBy('id', 'desc')
            ->limit(20)
            ->get();

        if ($userMessages->isEmpty()) {
            return response()->json([
                'no_data' => true,
                'message' => 'No chatbot data available.',
                'results' => [],
            ]);
        }

        // ── Batch intent extraction (one Gemini API call) ─────────────────────
        $queries = $userMessages->pluck('message');
        $intents = [];

        $geminiError = null;
        try {
            $apiKey = config('services.gemini.key', env('GEMINI_API_KEY'));
            $msgList = $queries->implode("\n");

            $prompt = 'For each of these user messages, write ONE short intent description (max 8 words each).' . "\n"
                . 'Reply ONLY as a JSON array of strings in the same order, no extra text.' . "\n"
                . 'Example: ["User wants to submit a complaint", "User asking about office hours"]' . "\n\n"
                . $msgList;

            $model = trim((string) config('services.gemini.model', env('GEMINI_MODEL', 'gemini-3.8-flash')));
            $response = \Illuminate\Support\Facades\Http::timeout(60)->withoutVerifying()->post(
                "https://generativelanguage.googleapis.com/v1beta/models/{$model}:generateContent?key=" . trim((string) $apiKey),
                ["contents" => [["parts" => [["text" => $prompt]]]]]
            );

            if ($response->successful()) {
                $text = $response->json()['candidates'][0]['content']['parts'][0]['text'] ?? '[]';
                $clean = preg_replace('/```json|```/', '', $text);
                $decoded = json_decode(trim($clean), true);
                $intents = is_array($decoded) ? $decoded : [];
            } else {
                $geminiError = 'Gemini API error: ' . $response->status() . ' — ' . $response->body();
            }
        } catch (\Exception $e) {
            $geminiError = 'Exception: ' . $e->getMessage();
        }

        // ── Fetch complaint categories for source badge ──────────────────────
        $categories = \App\Models\ComplaintCategory::select('id', 'name')->get();

        // ── Build results ─────────────────────────────────────────────────────
        $results = $userMessages->values()->map(function ($msg, $i) use ($intents, $categories) {
            $query = $msg->message;
            $userName = $msg->sender?->name ?? 'Unknown';
            $time = Carbon::parse($msg->created_at)->diffForHumans();

            // Fetch admin reply AFTER this message (by id, same conversation)
            $adminReply = ChatMessage::where('conversation_id', $msg->conversation_id)
                ->where('id', '>', $msg->id)
                ->whereHas('sender', fn($q) => $q->where('role', 'admin'))
                ->orderBy('id', 'asc')
                ->first();

            $botResponse = $adminReply?->message ?? null;

            // Derive source from complaint_categories keywords
            $lower = strtolower($query);
            $source = 'General';
            foreach ($categories as $cat) {
                $catLower = strtolower($cat->name);
                $keywords = array_filter(explode(' ', $catLower));
                foreach ($keywords as $kw) {
                    if (strlen($kw) > 2 && str_contains($lower, $kw)) {
                        $source = $cat->name;
                        break 2;
                    }
                }
            }
            // Extra keyword hints
            if ($source === 'General') {
                $source = match (true) {
                    str_contains($lower, 'sampah') || str_contains($lower, 'sarap') || str_contains($lower, 'buang') => 'Kebersihan',
                    str_contains($lower, 'longkang') || str_contains($lower, 'banjir') || str_contains($lower, 'jalan') => 'Infrastruktur',
                    str_contains($lower, 'lesen') || str_contains($lower, 'license') || str_contains($lower, 'permit') => 'Lesen',
                    str_contains($lower, 'complaint') || str_contains($lower, 'aduan') => 'Complaint',
                    str_contains($lower, 'hello') || str_contains($lower, 'hi') || str_contains($lower, 'helo') => 'General',
                    default => 'General',
                };
            }

            return [
                'query' => $query,
                'user_name' => $userName,
                'bot_response' => $botResponse,
                'interpreted' => $botResponse,
                'intent' => $intents[$i] ?? '—',
                'source' => $source,
                'time' => $time,
            ];
        })->toArray();

        return response()->json([
            'no_data' => false,
            'results' => $results,
            'total' => count($results),
            'gemini_error' => $geminiError ?? null,
        ]);
    }

    /**
     * UC024: Categorize User Queries Using AI (persisted in DB, 1x retry, no sentiment)
     */
    public function categorizeQueries(Request $request): JsonResponse
    {
        $readOnly = $request->query('mode') === 'persisted' && $request->isMethod('get');

        $payload = $readOnly
            ? $this->categorizationService->getPersistedState()
            : $this->categorizationService->categorizeUnprocessed();

        $status = !empty($payload['categorize_failed']) ? 502 : 200;

        return response()->json($payload, $status);
    }

    /**
     * Generate FAQ entries from chatbot conversations using Gemini AI
     * and save them directly to the database.
     */
    /**
     * STEP 1: Generate FAQ suggestions from chatbot conversations (no save yet)
     */
    public function generateFaqFromConversations(Request $request): JsonResponse
    {
        $userMessages = ChatMessage::with('sender')
            ->whereHas('sender', fn($q) => $q->where('role', 'user'))
            ->orderBy('id', 'desc')
            ->limit(30)
            ->get()
            ->pluck('message')
            ->unique()
            ->values();

        if ($userMessages->isEmpty()) {
            return response()->json([
                'success' => false,
                'message' => 'No chatbot conversations found to generate FAQ.',
            ], 404);
        }

        $apiKey = env('GEMINI_API_KEY');
        $msgList = $userMessages->implode("\n");

        $prompt = 'Based on these user messages from a Malaysian district office portal chatbot, generate FAQ entries.' . "\n"
            . 'Reply ONLY as a valid JSON array, no extra text, no markdown.' . "\n"
            . 'Each item must have these exact keys: question_eng, answer_eng, question_malay, answer_malay, keywords, category.' . "\n"
            . 'category must be one of: Infrastruktur, Kebersihan, Lesen, Keselamatan, Umum.' . "\n"
            . 'keywords: comma-separated relevant words (max 5).' . "\n"
            . 'answers should be helpful and professional.' . "\n"
            . 'Generate max 5 FAQ entries only for the most common/relevant topics.' . "\n\n"
            . 'User messages:' . "\n" . $msgList;

        try {
            $model = trim((string) config('services.gemini.model', env('GEMINI_MODEL', 'gemini-3.8-flash')));
            $response = \Illuminate\Support\Facades\Http::timeout(60)->withoutVerifying()->post(
                "https://generativelanguage.googleapis.com/v1beta/models/{$model}:generateContent?key=" . trim((string) $apiKey),
                ["contents" => [["parts" => [["text" => $prompt]]]]]
            );

            if (!$response->successful()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Gemini API error: ' . $response->status(),
                    'detail' => $response->body(),
                ], 500);
            }

            $text = $response->json()['candidates'][0]['content']['parts'][0]['text'] ?? '[]';
            $clean = preg_replace('/```json|```/', '', $text);
            $decoded = json_decode(trim($clean), true);

            if (!is_array($decoded) || empty($decoded)) {
                return response()->json([
                    'success' => false,
                    'message' => 'AI returned invalid response. Please try again.',
                ], 500);
            }

            // Mark suggestions that already exist in DB (keyword-based check)
            $existingFaqs = \App\Models\Faq::select('question_eng', 'question_malay', 'keywords', 'category')->get();

            $suggestions = array_map(function ($item) use ($existingFaqs) {
                $newKeywords = array_map('trim', explode(',', strtolower($item['keywords'] ?? '')));
                $newCategory = strtolower(trim($item['category'] ?? ''));

                $exists = $existingFaqs->contains(function ($faq) use ($newKeywords, $newCategory) {
                    $faqCategory = strtolower(trim($faq->category ?? ''));

                    // Same category check
                    if ($faqCategory !== $newCategory)
                        return false;

                    // Check keyword overlap (>= 2 common keywords = duplicate)
                    $faqKeywords = array_map('trim', explode(',', strtolower($faq->keywords ?? '')));
                    $common = array_intersect($newKeywords, $faqKeywords);
                    return count($common) >= 2;
                });

                $item['already_exists'] = $exists;
                return $item;
            }, $decoded);

            // Return suggestions only — NOT saved yet
            return response()->json([
                'success' => true,
                'message' => count($suggestions) . ' FAQ suggestions generated. Please select which to save.',
                'suggestions' => $suggestions,
                'total' => count($suggestions),
            ]);

        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Error: ' . $e->getMessage(),
            ], 500);
        }
    }

    /**
     * STEP 2: Save selected FAQ entries chosen by admin
     */
    public function saveSelectedFaq(Request $request): JsonResponse
    {
        $selected = $request->input('selected', []);

        if (empty($selected)) {
            return response()->json([
                'success' => false,
                'message' => 'No FAQ entries selected.',
            ], 422);
        }

        $saved = [];
        $skipped = [];

        foreach ($selected as $item) {
            $questionEng = trim($item['question_eng'] ?? '');
            $questionMalay = trim($item['question_malay'] ?? '');

            // Check duplicate by keyword overlap (same category + >=2 common keywords)
            $newKeywords = array_map('trim', explode(',', strtolower($item['keywords'] ?? '')));
            $newCategory = strtolower(trim($item['category'] ?? ''));

            $exists = \App\Models\Faq::where('category', $item['category'] ?? '')
                ->get()
                ->contains(function ($faq) use ($newKeywords) {
                    $faqKeywords = array_map('trim', explode(',', strtolower($faq->keywords ?? '')));
                    return count(array_intersect($newKeywords, $faqKeywords)) >= 2;
                });

            if ($exists) {
                $skipped[] = $questionEng;
                continue;
            }

            $faq = \App\Models\Faq::create([
                'question_eng' => $questionEng,
                'answer_eng' => $item['answer_eng'] ?? '',
                'question_malay' => $questionMalay,
                'answer_malay' => $item['answer_malay'] ?? '',
                'keywords' => $item['keywords'] ?? '',
                'category' => $item['category'] ?? 'Umum',
            ]);
            $saved[] = $faq;
        }

        $msg = count($saved) . ' FAQ saved.';
        if (count($skipped) > 0) {
            $msg .= ' ' . count($skipped) . ' skipped (already exist in database).';
        }

        return response()->json([
            'success' => true,
            'message' => $msg,
            'saved' => $saved,
            'skipped' => $skipped,
            'total' => count($saved),
        ]);
    }

}