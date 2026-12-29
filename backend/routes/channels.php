<?php

use App\Models\ChatConversation;
use Illuminate\Support\Facades\Broadcast;

/*
|--------------------------------------------------------------------------
| Broadcast Channels — Live Agent Chat (Real-Time WebSocket)
|--------------------------------------------------------------------------
| conversation.{id} : the user who owns the conversation and every admin.
| admin.chats       : admins only; receives every new chat message so the
|                     admin inbox can update without refreshing.
*/

Broadcast::channel('conversation.{conversationId}', function ($user, $conversationId) {
    if (in_array($user->role, ['admin', 'staff'], true)) {
        return ['id' => $user->id, 'name' => $user->name, 'role' => $user->role];
    }

    $ownsConversation = ChatConversation::where('id', $conversationId)
        ->where('user_id', $user->id)
        ->exists();

    return $ownsConversation
        ? ['id' => $user->id, 'name' => $user->name, 'role' => $user->role]
        : false;
});

Broadcast::channel('admin.chats', function ($user) {
    return in_array($user->role, ['admin', 'staff'], true);
});
