<?php

namespace App\Http\Controllers;

use App\Models\Faq;
use App\Services\ChatbotAgentService;
use App\Services\ChatbotToolService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class ChatbotController extends Controller
{
    /**
     * Send a message to the AI agent.
     *
     * Login is optional: guests can ask general questions, but complaint
     * functions only work for the user identified by the Sanctum token.
     */
    public function chat(Request $request, ChatbotAgentService $agent, ChatbotToolService $tools): JsonResponse
    {
        $validated = $request->validate([
            'message' => 'required|string|max:2000',
            'history' => 'sometimes|array|max:50',
            'history.*.sender' => 'required|string|in:user,bot',
            'history.*.text' => 'required|string|max:5000',
        ]);

        // Ensure overdue FAQs are auto-unpublished before the AI agent reads the knowledge base
        Faq::expireOverdue();

        // The agent may call Gemini several times; PHP's default limit is 30 s.
        set_time_limit(150);

        // Identity comes ONLY from the token, never from the message or the AI.
        $user = Auth::guard('sanctum')->user();

        try {
            return response()->json(
                ['source' => 'agent'] + $agent->answer($validated['message'], $validated['history'] ?? [], $user)
            );
        } catch (\Throwable $e) {
            report($e);

            return response()->json($this->fallback($validated['message'], $tools));
        }
    }

    /** Gemini unavailable: answer from the FAQ if possible, and offer a human. */
    private function fallback(string $message, ChatbotToolService $tools): array
    {
        $faq = $tools->searchFaq($message)['results'][0] ?? null;

        $reply = 'Sorry, the AI assistant is temporarily unavailable. Please try again later or contact a live agent.';
        if ($faq) {
            $reply .= "\n\nThis FAQ may help:\n{$faq['question_eng']}\n{$faq['answer_eng']}";
        }

        return [
            'source' => 'fallback',
            'reply' => $reply,
            'complaints' => [],
            'needs_agent' => true,
            'login_required' => false,
            'tools_used' => [],
        ];
    }
}
