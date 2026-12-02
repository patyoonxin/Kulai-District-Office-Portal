<?php

namespace App\Events;

use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;

/**
 * Pushes a fresh AI escalation analysis (category, urgency, extracted
 * details, summary) to every admin's inbox over WebSocket.
 * Admin-only channel: citizens never receive the internal assessment.
 */
class EscalationInsightUpdated implements ShouldBroadcastNow
{
    use Dispatchable, InteractsWithSockets;

    public function __construct(
        public int $conversationId,
        public array $insight,
    ) {}

    public function broadcastOn(): array
    {
        return [new PrivateChannel('admin.chats')];
    }

    public function broadcastAs(): string
    {
        return 'escalation.updated';
    }

    public function broadcastWith(): array
    {
        $insight = $this->insight;
        unset($insight['fingerprint']);

        return [
            'conversation_id' => $this->conversationId,
            'insight' => $insight,
        ];
    }
}
