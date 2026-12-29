<?php

namespace Tests\Feature;

use App\Models\Complaint;
use App\Models\Faq;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/**
 * Tests the agent loop and its access rules. Gemini is faked, so these
 * also cover what happens if the AI asks for something it should not.
 */
class ChatbotAgentTest extends TestCase
{
    use RefreshDatabase;

    private User $citizen;

    private User $other;

    protected function setUp(): void
    {
        parent::setUp();
        config(['services.gemini.key' => 'test-key']);
        Http::preventStrayRequests();

        $this->citizen = $this->makeUser('citizen');
        $this->other = $this->makeUser('other');
        $this->makeComplaint($this->citizen, 'CMP-20260101-AAAA', 'Broken lamp', 'In Progress');
        $this->makeComplaint($this->other, 'CMP-20260101-BBBB', 'Secret title', 'Pending');
    }

    private function makeUser(string $name, string $role = 'user'): User
    {
        $user = new User;
        $user->forceFill([
            'name' => $name, 'email' => "$name@example.test", 'password' => 'x', 'role' => $role,
        ])->save();

        return $user;
    }

    private function makeComplaint(User $user, string $ref, string $title, string $status): void
    {
        Complaint::create([
            'record_id' => $ref, 'user_id' => $user->id, 'title' => $title, 'category' => 'Fasiliti',
            'description' => 'desc', 'location' => 'Kulai', 'status' => $status,
        ]);
    }

    private function callPart(string $name, array $args = []): array
    {
        return ['functionCall' => ['name' => $name, 'args' => (object) $args]];
    }

    private function fakeGemini(array ...$turns): void
    {
        $sequence = Http::sequence();
        foreach ($turns as $parts) {
            $sequence->push(['candidates' => [['content' => ['role' => 'model', 'parts' => $parts]]]]);
        }
        Http::fake(['generativelanguage.googleapis.com/*' => $sequence]);
    }

    /** What Laravel sent back to Gemini as the function result. */
    private function lastFunctionResult(): array
    {
        $contents = Http::recorded()->last()[0]->data()['contents'];

        return end($contents)['parts'][0]['functionResponse']['response'];
    }

    public function test_agent_lists_only_the_logged_in_users_complaints(): void
    {
        // user_id is not a real parameter: a manipulated AI must gain nothing from it.
        $this->fakeGemini(
            [$this->callPart('get_my_complaints', ['user_id' => $this->other->id])],
            [['text' => 'Your complaint is in progress.']]
        );

        $this->actingAs($this->citizen, 'sanctum')
            ->postJson('/api/chat', ['message' => 'my complaint status?'])
            ->assertOk()
            ->assertJsonPath('source', 'agent')
            ->assertJsonPath('complaints.0.record_id', 'CMP-20260101-AAAA')
            ->assertJsonCount(1, 'complaints');

        $this->assertSame(1, $this->lastFunctionResult()['total']);
        $this->assertStringNotContainsString('Secret title', Http::recorded()->last()[0]->body());
    }

    public function test_another_users_reference_number_is_not_found(): void
    {
        $this->fakeGemini(
            [$this->callPart('get_complaint_details', ['record_id' => 'CMP-20260101-BBBB'])],
            [['text' => 'I cannot find it.']]
        );

        $this->actingAs($this->citizen, 'sanctum')
            ->postJson('/api/chat', ['message' => 'show CMP-20260101-BBBB'])
            ->assertOk()
            ->assertJsonCount(0, 'complaints');

        $this->assertSame('not_found', $this->lastFunctionResult()['error']);
    }

    public function test_guest_is_asked_to_log_in(): void
    {
        $this->fakeGemini([$this->callPart('get_my_complaints')], [['text' => 'Please log in.']]);

        $this->postJson('/api/chat', ['message' => 'my complaints'])
            ->assertOk()
            ->assertJsonPath('login_required', true)
            ->assertJsonCount(0, 'complaints');
    }

    public function test_empty_function_arguments_are_sent_back_as_a_json_object(): void
    {
        $this->fakeGemini([$this->callPart('get_my_complaints')], [['text' => 'ok']]);

        $this->actingAs($this->citizen, 'sanctum')->postJson('/api/chat', ['message' => 'hi'])->assertOk();

        $this->assertStringContainsString('"args":{}', Http::recorded()->last()[0]->body());
    }

    public function test_loop_stops_when_the_ai_never_answers(): void
    {
        $this->fakeGemini(...array_fill(0, 8, [$this->callPart('get_my_complaints')]));

        $this->actingAs($this->citizen, 'sanctum')
            ->postJson('/api/chat', ['message' => 'loop'])
            ->assertOk()
            ->assertJsonPath('source', 'fallback');

        Http::assertSentCount(5);
    }

    public function test_gemini_failure_falls_back_to_faq_and_live_agent(): void
    {
        Faq::create([
            'question_eng' => 'How to lodge a complaint?', 'answer_eng' => 'Use the form.',
            'keywords' => 'complaint,aduan', 'status' => 'published',
        ]);
        Http::fake(['generativelanguage.googleapis.com/*' => Http::response([], 500)]);

        $response = $this->postJson('/api/chat', ['message' => 'lodge complaint'])
            ->assertOk()
            ->assertJsonPath('source', 'fallback')
            ->assertJsonPath('needs_agent', true);

        $this->assertStringContainsString('Use the form.', $response->json('reply'));
    }

    public function test_draft_faqs_are_not_exposed(): void
    {
        Faq::create([
            'question_eng' => 'Draft parking question', 'answer_eng' => 'Unapproved answer',
            'keywords' => 'parking', 'status' => 'draft',
        ]);
        $this->fakeGemini([$this->callPart('search_faq', ['query' => 'parking'])], [['text' => 'No info.']]);

        $this->postJson('/api/chat', ['message' => 'parking?'])->assertOk();

        $this->assertSame([], $this->lastFunctionResult()['results']);
        $this->assertSame([], $this->lastFunctionResult()['available_topics']);
    }

    public function test_conversation_list_is_for_admin_and_staff_only(): void
    {
        $this->getJson('/api/conversations')->assertUnauthorized();
        $this->actingAs($this->citizen, 'sanctum')->getJson('/api/conversations')->assertForbidden();
        $this->actingAs($this->makeUser('boss', 'admin'), 'sanctum')->getJson('/api/conversations')->assertOk();
        $this->actingAs($this->makeUser('officer', 'staff'), 'sanctum')->getJson('/api/conversations')->assertOk();
    }
}
