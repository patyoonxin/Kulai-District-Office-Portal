<?php

namespace App\Events;

use App\Models\ChatMessage;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PresenceChannel;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

/**
 * Pushed over WebSocket (Laravel Reverb) whenever a live-agent chat
 * message is saved — by a user, an admin, or the FAQ auto-reply.
 *
 * ShouldBroadcastNow sends it immediately, so no queue worker is needed.
 */
class ChatMessageSent implements ShouldBroadcastNow
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    public function __construct(public ChatMessage $message)
    {
        $this->message->loadMissing('sender:id,name,role');
    }

    public function broadcastOn(): array
    {
        return [
            new PresenceChannel('conversation.'.$this->message->conversation_id),
            new PrivateChannel('admin.chats'),
        ];
    }

    public function broadcastAs(): string
    {
        return 'message.sent';
    }

    public function broadcastWith(): array
    {
        $sender = $this->message->sender;

        return [
            'id' => $this->message->id,
            'conversation_id' => $this->message->conversation_id,
            'sender_id' => $this->message->sender_id,
            'message' => $this->message->message,
            'is_read' => (bool) $this->message->is_read,
            'created_at' => $this->message->created_at?->toISOString(),
            'sender' => $sender ? [
                'id' => $sender->id,
                'name' => $sender->name,
                'role' => $sender->role,
            ] : null,
        ];
    }
}
