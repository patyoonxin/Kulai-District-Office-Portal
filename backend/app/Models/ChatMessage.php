<?php

namespace App\Models;
use App\Models\User;
use App\Models\ChatConversation;
use Illuminate\Database\Eloquent\Model;

class ChatMessage extends Model
{
    protected $table = 'chat_messages';

    protected $fillable = [
        'conversation_id',
        'sender_id',
        'message',
        'is_read',
        'ai_topic',
        'ai_type',
        'ai_intent',
        'categorized_at',
    ];

    protected $casts = [
        'is_read' => 'boolean',
        'categorized_at' => 'datetime',
    ];

    // conversation relationship
    public function conversation()
    {
        return $this->belongsTo(ChatConversation::class);
    }

    // sender (user or admin)
    public function sender()
    {
        return $this->belongsTo(User::class, 'sender_id');
    }
}