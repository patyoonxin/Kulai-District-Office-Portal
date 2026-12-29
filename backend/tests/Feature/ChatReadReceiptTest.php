<?php

namespace Tests\Feature;

use App\Events\ChatMessagesRead;
use App\Models\ChatConversation;
use App\Models\ChatMessage;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Tests\TestCase;

/**
 * "Seen" must mean the citizen read an agent's message (or an agent read the
 * citizen's), never that one agent opened another agent's chat.
 */
class ChatReadReceiptTest extends TestCase
{
    use RefreshDatabase;

    private User $citizen;

    private User $admin;

    private User $staff;

    private ChatConversation $conversation;

    protected function setUp(): void
    {
        parent::setUp();
        Event::fake([ChatMessagesRead::class]);

        $this->citizen = $this->makeUser('citizen', 'user');
        $this->admin = $this->makeUser('boss', 'admin');
        $this->staff = $this->makeUser('officer', 'staff');
        $this->conversation = ChatConversation::create(['user_id' => $this->citizen->id, 'status' => 'open']);
    }

    private function makeUser(string $name, string $role): User
    {
        $user = new User;
        $user->forceFill([
            'name' => $name, 'email' => "$name@example.test", 'password' => 'x', 'role' => $role,
        ])->save();

        return $user;
    }

    private function messageFrom(User $sender): ChatMessage
    {
        return ChatMessage::create([
            'conversation_id' => $this->conversation->id,
            'sender_id' => $sender->id, 'message' => 'hello', 'is_read' => false,
        ]);
    }

    private function readAs(User $reader): void
    {
        $this->patchJson("/api/messages/{$this->conversation->id}/read", ['reader_id' => $reader->id])->assertOk();
    }

    public function test_agent_reading_marks_only_the_citizens_messages(): void
    {
        $fromCitizen = $this->messageFrom($this->citizen);
        $fromAdmin = $this->messageFrom($this->admin);

        $this->readAs($this->staff);

        $this->assertTrue($fromCitizen->fresh()->is_read);
        $this->assertFalse($fromAdmin->fresh()->is_read);
        Event::assertDispatched(ChatMessagesRead::class, 1);
    }

    public function test_agent_opening_a_chat_with_only_agent_messages_sends_no_receipt(): void
    {
        $fromStaff = $this->messageFrom($this->staff);

        $this->readAs($this->admin);

        $this->assertFalse($fromStaff->fresh()->is_read);
        Event::assertNotDispatched(ChatMessagesRead::class);
    }

    public function test_citizen_reading_marks_admin_and_staff_messages(): void
    {
        $fromCitizen = $this->messageFrom($this->citizen);
        $fromAdmin = $this->messageFrom($this->admin);
        $fromStaff = $this->messageFrom($this->staff);

        $this->readAs($this->citizen);

        $this->assertTrue($fromAdmin->fresh()->is_read);
        $this->assertTrue($fromStaff->fresh()->is_read);
        $this->assertFalse($fromCitizen->fresh()->is_read);
        Event::assertDispatched(ChatMessagesRead::class, 1);
    }
}
