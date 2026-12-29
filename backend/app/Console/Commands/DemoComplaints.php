<?php

namespace App\Console\Commands;

use App\Models\Complaint;
use App\Models\ComplaintCategory;
use App\Models\ComplaintResponse;
use App\Models\ComplaintResponsePhoto;
use App\Models\User;
use App\Notifications\ComplaintResponseAdded;
use App\Notifications\ComplaintStatusUpdated;
use Carbon\Carbon;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Seed (or remove) realistic demo data for the Complaint Management subsystem.
 *
 *   php artisan demo:complaints            add demo data
 *   php artisan demo:complaints --fresh    remove previous demo data, then add again
 *   php artisan demo:complaints --remove   remove demo data only
 *
 * Everything created is recorded in storage/app/demo-complaints.json so that
 * --remove deletes exactly the demo rows and never touches real data.
 */
class DemoComplaints extends Command
{
    protected $signature = 'demo:complaints {--fresh : Remove existing demo data first} {--remove : Remove demo data and exit}';

    protected $description = 'Add or remove demo complaints, responses, resolution photos and notifications';

    private const MANIFEST = 'demo-complaints.json';
    private const PROTECTED_DATABASES = ['portaldaerahkulai'];
    private const DEMO_PASSWORD = 'password123';

    public function handle(): int
    {
        $db = DB::connection()->getDatabaseName();
        if (in_array($db, self::PROTECTED_DATABASES, true) || app()->isProduction()) {
            $this->error("Refusing to run against database '{$db}'.");
            return self::FAILURE;
        }
        $this->info("Database: {$db}");

        if ($this->option('remove')) {
            $this->removeDemo();
            return self::SUCCESS;
        }

        if (Storage::disk('local')->exists(self::MANIFEST)) {
            if (! $this->option('fresh')) {
                $this->warn('Demo data already exists. Use --fresh to recreate it or --remove to delete it.');
                return self::FAILURE;
            }
            $this->removeDemo();
        }

        $this->seedDemo();
        return self::SUCCESS;
    }

    /* ── Seeding ─────────────────────────────────────────────────────── */

    private function seedDemo(): void
    {
        $admin = User::where('role', 'admin')->orderBy('id')->first();
        if (! $admin) {
            $this->error('No admin user found to author the responses.');
            return;
        }

        $categories = ComplaintCategory::where('is_active', true)->pluck('id', 'name');
        if ($categories->isEmpty()) {
            $this->error('No active complaint categories found.');
            return;
        }

        $manifest = ['seeded_at' => now()->toDateTimeString(), 'user_ids' => [], 'complaint_ids' => [], 'notification_ids' => []];

        DB::transaction(function () use ($admin, $categories, &$manifest) {
            // Demo residents
            $residents = [];
            foreach ([
                ['Nur Aisyah binti Rahman', 'Taman Kulai Utama'],
                ['Muhammad Hafiz bin Ismail', 'Bandar Putra'],
                ['Tan Wei Ming', 'Taman Indahpura'],
                ['Siti Khadijah binti Omar', 'Kampung Sri Pulai'],
                ['Rajesh a/l Kumar', 'Taman Muhibbah'],
            ] as $i => [$name, $area]) {
                $user = new User();
                $user->forceFill([
                    'name'           => $name,
                    'email'          => null,
                    'role'           => 'user',
                    'phone_number'   => sprintf('01900000%02d', $i + 1),
                    'password'       => Hash::make(self::DEMO_PASSWORD),
                    'phone_verified' => 1,
                    'address'        => "{$area}, 81000 Kulai, Johor",
                ])->save();
                $residents[] = $user;
                $manifest['user_ids'][] = $user->id;
            }

            // Ahmad (existing resident) also gets a few complaints, so the bell can be tested on a known account
            $ahmad = User::where('role', 'user')->where('name', 'Ahmad')->first();

            foreach ($this->complaintDefinitions() as $index => $def) {
                $owner = ($ahmad && in_array($index, [0, 4, 10, 15], true))
                    ? $ahmad
                    : $residents[$index % count($residents)];

                $categoryName = $categories->has($def['category']) ? $def['category'] : $categories->keys()->first();
                $complaint = $this->createComplaint($owner, $categoryName, $categories[$categoryName], $def, $admin);

                $manifest['complaint_ids'][] = $complaint->id;
                $manifest['notification_ids'] = array_merge(
                    $manifest['notification_ids'],
                    $this->buildThread($complaint, $owner, $admin, $def)
                );
            }
        });

        Storage::disk('local')->put(self::MANIFEST, json_encode($manifest, JSON_PRETTY_PRINT));

        $statusCounts = Complaint::whereIn('id', $manifest['complaint_ids'])
            ->selectRaw('status, count(*) as n')->groupBy('status')->pluck('n', 'status');

        $this->newLine();
        $this->info('Demo data added:');
        $this->line('  Residents     : ' . count($manifest['user_ids']) . ' (phone 0190000001 – 0190000005, password ' . self::DEMO_PASSWORD . ')');
        $this->line('  Complaints    : ' . count($manifest['complaint_ids']) . '  (' . $statusCounts->map(fn ($n, $s) => "{$s} {$n}")->implode(', ') . ')');
        $this->line('  Responses     : ' . ComplaintResponse::whereIn('complaint_id', $manifest['complaint_ids'])->count());
        $this->line('  Photos        : ' . ComplaintResponsePhoto::whereHas('response', fn ($q) => $q->whereIn('complaint_id', $manifest['complaint_ids']))->count());
        $this->line('  Notifications : ' . count($manifest['notification_ids']));
        $this->line('Remove later with: php artisan demo:complaints --remove');
    }

    private function createComplaint(User $owner, string $categoryName, int $categoryId, array $def, User $admin): Complaint
    {
        $createdAt = now()->subDays($def['days_ago'])->setTime(rand(8, 17), rand(0, 59));
        if ($createdAt->isFuture()) {
            $createdAt = now()->subMinutes(rand(30, 120)); // "today" complaints never in the future
        }

        do {
            $recordId = 'CMP-' . $createdAt->format('Ymd') . '-' . strtoupper(Str::random(4));
        } while (Complaint::where('record_id', $recordId)->exists());

        $source = $def['source'] ?? Complaint::PRIORITY_SOURCE_AI;

        $complaint = new Complaint();
        $complaint->forceFill([
            'record_id'           => $recordId,
            'user_id'             => $owner->id,
            'title'               => $def['title'],
            'category'            => $categoryName,
            'category_id'         => $categoryId,
            'description'         => $def['description'],
            'location'            => $def['location'],
            'attachments'         => [],
            'status'              => 'Pending',
            'priority'            => $def['priority'],
            'priority_source'     => $source,
            'priority_updated_by' => $source === Complaint::PRIORITY_SOURCE_ADMIN ? $admin->id : null,
            'priority_updated_at' => $createdAt->copy()->addHours($source === Complaint::PRIORITY_SOURCE_ADMIN ? 20 : 0),
            'created_at'          => $createdAt,
            'updated_at'          => $createdAt,
        ])->save();

        return $complaint;
    }

    /**
     * Add admin responses (+ photos when resolved), status changes and the
     * matching notifications along a believable timeline.
     *
     * @return list<string> notification ids
     */
    private function buildThread(Complaint $complaint, User $owner, User $admin, array $def): array
    {
        $notificationIds = [];
        $at = $complaint->created_at->copy();
        $status = 'Pending';
        $ref = $complaint->record_id;

        $changeStatus = function (string $new, Carbon $when) use (&$status, $complaint, $owner, &$notificationIds) {
            $old = $status;
            $status = $new;
            $complaint->forceFill(['status' => $new, 'updated_at' => $when])->saveQuietly();
            $notificationIds[] = $this->notify($owner, new ComplaintStatusUpdated($complaint, $old, $new), $when);
        };

        $respond = function (string $message, Carbon $when, bool $withPhoto = false) use ($complaint, $owner, $admin, &$notificationIds) {
            $response = new ComplaintResponse();
            $response->forceFill([
                'complaint_id' => $complaint->id,
                'admin_id'     => $admin->id,
                'message'      => $message,
                'created_at'   => $when,
                'updated_at'   => $when,
            ])->save();

            if ($withPhoto) {
                $path = "complaint-resolutions/{$complaint->id}/demo-after-" . Str::lower(Str::random(8)) . '.jpg';
                Storage::disk('public')->put($path, $this->makeEvidencePhoto($complaint));
                ComplaintResponsePhoto::create([
                    'complaint_response_id' => $response->id,
                    'path'                  => $path,
                    'original_name'         => 'selepas-pembaikan.jpg',
                    'mime_type'             => 'image/jpeg',
                    'size'                  => Storage::disk('public')->size($path),
                ]);
            }

            $complaint->forceFill(['updated_at' => $when])->saveQuietly();
            $notificationIds[] = $this->notify($owner, new ComplaintResponseAdded($complaint, $response), $when);
        };

        switch ($def['status']) {
            case 'In Progress':
                $at->addDay()->setTime(9, 15);
                $respond("Terima kasih atas aduan anda ({$ref}). Aduan ini telah dirujuk kepada jabatan berkaitan untuk pemeriksaan tapak.", $at);
                $changeStatus('In Progress', $at->copy()->addMinutes(5));
                if ($def['days_ago'] > 6) {
                    $at->addDays(2)->setTime(14, 30);
                    $respond('Pemeriksaan tapak telah dijalankan. Kerja-kerja pembaikan sedang dijadualkan dan anda akan dimaklumkan apabila selesai.', $at);
                }
                break;

            case 'Resolved':
                $at->addDay()->setTime(10, 0);
                $respond("Terima kasih atas aduan anda ({$ref}). Pasukan kami akan menjalankan pemeriksaan di lokasi yang dinyatakan.", $at);
                $changeStatus('In Progress', $at->copy()->addMinutes(5));
                $at->addDays(rand(2, 5))->setTime(16, 20);
                $respond('Kerja-kerja pembaikan telah disiapkan. Sila rujuk gambar selepas pembaikan yang dilampirkan sebagai bukti tindakan. Terima kasih atas kerjasama anda.', $at, true);
                $changeStatus('Resolved', $at->copy()->addMinutes(10));
                break;

            case 'Rejected':
                $at->addDays(2)->setTime(11, 45);
                $respond("Untuk makluman, perkara ini berada di bawah bidang kuasa {$def['agency']}. Aduan anda telah dimaklumkan kepada pihak tersebut untuk tindakan lanjut. Terima kasih.", $at);
                $changeStatus('Rejected', $at->copy()->addMinutes(5));
                break;

            default: // Pending — some have an acknowledgement, some untouched
                if ($def['days_ago'] > 3 && $def['days_ago'] % 2 === 0) {
                    $at->addHours(20);
                    $respond("Aduan anda ({$ref}) telah diterima dan sedang disemak. Terima kasih.", $at);
                }
        }

        return $notificationIds;
    }

    /**
     * Store a database notification with a back-dated timestamp. Notifications
     * older than 7 days are marked as read; recent ones stay unread.
     */
    private function notify(User $owner, $notification, Carbon $when): string
    {
        $id = (string) Str::uuid();

        DB::table('notifications')->insert([
            'id'              => $id,
            'type'            => get_class($notification),
            'notifiable_type' => User::class,
            'notifiable_id'   => $owner->id,
            'data'            => json_encode($notification->toArray($owner)),
            'read_at'         => $when->lt(now()->subDays(7)) ? $when->copy()->addHours(3) : null,
            'created_at'      => $when,
            'updated_at'      => $when,
        ]);

        return $id;
    }

    /** A simple generated "after repair" photo (JPEG) so the Resolved rule has real evidence. */
    private function makeEvidencePhoto(Complaint $complaint): string
    {
        $w = 800; $h = 600;
        $img = imagecreatetruecolor($w, $h);

        // Sky / ground gradient
        for ($y = 0; $y < $h; $y++) {
            $t = $y / $h;
            $color = $y < $h * 0.55
                ? imagecolorallocate($img, (int) (135 + 60 * $t), (int) (190 + 40 * $t), 235)
                : imagecolorallocate($img, (int) (95 - 20 * $t), (int) (110 - 20 * $t), (int) (100 - 20 * $t));
            imageline($img, 0, $y, $w, $y, $color);
        }

        // Freshly repaired road surface with lane markings
        imagefilledpolygon($img, [180, 330, 620, 330, 800, 600, 0, 600], imagecolorallocate($img, 55, 58, 62));
        $white = imagecolorallocate($img, 245, 245, 245);
        for ($y = 350; $y < 600; $y += 60) {
            imagefilledrectangle($img, 395, $y, 405, $y + 30, $white);
        }

        // Caption bar
        imagefilledrectangle($img, 0, 0, $w, 70, imagecolorallocate($img, 26, 79, 160));
        imagestring($img, 5, 20, 14, 'PEJABAT DAERAH KULAI - SELEPAS PEMBAIKAN', $white);
        imagestring($img, 4, 20, 40, $complaint->record_id . '  |  ' . now()->format('d/m/Y'), $white);
        imagestring($img, 3, 20, $h - 24, 'Gambar demo (data ujian)', $white);

        ob_start();
        imagejpeg($img, null, 82);
        imagedestroy($img);

        return (string) ob_get_clean();
    }

    /* ── Removal ─────────────────────────────────────────────────────── */

    private function removeDemo(): void
    {
        if (! Storage::disk('local')->exists(self::MANIFEST)) {
            $this->warn('No demo data found (manifest missing). Nothing removed.');
            return;
        }

        $m = json_decode(Storage::disk('local')->get(self::MANIFEST), true) ?: [];
        $complaintIds = $m['complaint_ids'] ?? [];
        $userIds = $m['user_ids'] ?? [];

        DB::transaction(function () use ($m, $complaintIds, $userIds) {
            DB::table('notifications')->whereIn('id', $m['notification_ids'] ?? [])->delete();
            // Responses and photo rows cascade from complaints
            Complaint::whereIn('id', $complaintIds)->delete();
            DB::table('personal_access_tokens')
                ->where('tokenable_type', User::class)->whereIn('tokenable_id', $userIds)->delete();
            User::whereIn('id', $userIds)->delete();
        });

        foreach ($complaintIds as $id) {
            Storage::disk('public')->deleteDirectory("complaint-resolutions/{$id}");
        }

        Storage::disk('local')->delete(self::MANIFEST);

        $this->info('Removed demo data: ' . count($complaintIds) . ' complaints, ' . count($userIds) . ' residents, '
            . count($m['notification_ids'] ?? []) . ' notifications.');
    }

    /* ── Content ─────────────────────────────────────────────────────── */

    /** @return list<array<string,mixed>> */
    private function complaintDefinitions(): array
    {
        return [
            // Infrastruktur
            ['category' => 'Infrastruktur', 'priority' => 'High', 'status' => 'In Progress', 'days_ago' => 9,
             'title' => 'Lubang besar di Jalan Kulai - Kota Tinggi',
             'description' => 'Terdapat lubang besar di lorong kiri berhampiran simpang ke Taman Kulai Besar. Beberapa penunggang motosikal hampir terjatuh terutamanya pada waktu malam.',
             'location' => 'Jalan Kulai - Kota Tinggi, berhampiran simpang Taman Kulai Besar'],
            ['category' => 'Infrastruktur', 'priority' => 'Medium', 'status' => 'Resolved', 'days_ago' => 30,
             'title' => 'Lampu jalan padam sepanjang Jalan Bukit Batu',
             'description' => 'Kira-kira 6 batang lampu jalan tidak menyala sejak dua minggu lepas. Kawasan menjadi sangat gelap dan tidak selamat untuk pejalan kaki.',
             'location' => 'Jalan Bukit Batu, Kulai'],
            ['category' => 'Infrastruktur', 'priority' => 'High', 'status' => 'Pending', 'days_ago' => 1,
             'title' => 'Longkang tersumbat menyebabkan banjir kilat',
             'description' => 'Setiap kali hujan lebat, air longkang melimpah ke jalan dan masuk ke kawasan rumah kerana longkang tersumbat dengan sampah dan lumpur.',
             'location' => 'Jalan Indah 3, Taman Indahpura'],
            ['category' => 'Infrastruktur', 'priority' => 'High', 'status' => 'Resolved', 'days_ago' => 45,
             'title' => 'Traffic light not working at Jalan Ibrahim junction',
             'description' => 'The traffic light at the Jalan Ibrahim junction has been blinking yellow for three days. Traffic is chaotic during peak hours and there was almost an accident this morning.',
             'location' => 'Simpang Jalan Ibrahim, Kulai'],
            ['category' => 'Infrastruktur', 'priority' => 'High', 'status' => 'Pending', 'days_ago' => 4,
             'title' => 'Jalan berlubang di hadapan SK Seri Kulai',
             'description' => 'Jalan di hadapan pintu pagar sekolah berlubang dan bertakung air. Membahayakan murid dan kenderaan ibu bapa yang menghantar anak.',
             'location' => 'Hadapan SK Seri Kulai, Jalan Sekolah'],
            ['category' => 'Infrastruktur', 'priority' => 'Low', 'status' => 'Pending', 'days_ago' => 12, 'source' => 'category',
             'title' => 'Papan tanda jalan pudar di Jalan Sengkang',
             'description' => 'Papan tanda nama jalan sudah pudar dan sukar dibaca oleh pemandu yang tidak biasa dengan kawasan ini.',
             'location' => 'Jalan Sengkang, Kulai'],

            // Kebersihan
            ['category' => 'Kebersihan', 'priority' => 'Medium', 'status' => 'In Progress', 'days_ago' => 6,
             'title' => 'Sampah tidak dikutip selama seminggu',
             'description' => 'Tong sampah di lorong belakang rumah tidak dikutip sejak seminggu. Bau busuk dan banyak lalat serta tikus.',
             'location' => 'Lorong 5, Taman Muhibbah'],
            ['category' => 'Kebersihan', 'priority' => 'Medium', 'status' => 'Resolved', 'days_ago' => 25,
             'title' => 'Pembuangan sampah haram di tepi Sungai Kulai',
             'description' => 'Ada pihak tidak bertanggungjawab membuang sampah pukal dan perabot lama di tepi sungai. Dikhuatiri mencemarkan air sungai.',
             'location' => 'Tebing Sungai Kulai, berhampiran Jambatan Kulai'],
            ['category' => 'Kebersihan', 'priority' => 'Medium', 'status' => 'Pending', 'days_ago' => 2,
             'title' => 'Bau busuk dari longkang di pasar awam',
             'description' => 'Longkang di belakang gerai ikan mengeluarkan bau busuk yang kuat. Pengunjung pasar merungut.',
             'location' => 'Pasar Awam Kulai'],
            ['category' => 'Kebersihan', 'priority' => 'Low', 'status' => 'Rejected', 'days_ago' => 20, 'agency' => 'Majlis Perbandaran Kulai (MPKu)',
             'title' => 'Rumput tidak dipotong di kawasan perumahan',
             'description' => 'Rumput di kawasan lapang perumahan sudah tinggi dan semak. Mohon tindakan pemotongan rumput.',
             'location' => 'Jalan Putra 7, Bandar Putra'],
            ['category' => 'Kebersihan', 'priority' => 'Medium', 'status' => 'In Progress', 'days_ago' => 3,
             'title' => 'Bangkai haiwan di tepi jalan',
             'description' => 'Terdapat bangkai anjing di bahu jalan sejak semalam dan mula berbau.',
             'location' => 'Jalan Senai - Kulai, KM 4'],

            // Kerosakan
            ['category' => 'Kerosakan', 'priority' => 'High', 'status' => 'Resolved', 'days_ago' => 15,
             'title' => 'Pokok tumbang menghalang jalan',
             'description' => 'Sebatang pokok besar tumbang selepas ribut petang tadi dan menghalang sebahagian jalan masuk ke kampung.',
             'location' => 'Jalan Utama, Kampung Sri Pulai'],
            ['category' => 'Kerosakan', 'priority' => 'High', 'status' => 'In Progress', 'days_ago' => 8,
             'title' => 'Tembok penahan runtuh selepas hujan lebat',
             'description' => 'Tembok penahan tanah di cerun belakang rumah runtuh sebahagian. Penduduk risau tanah runtuh berlaku lagi jika hujan berterusan.',
             'location' => 'Jalan Bukit 2, Taman Kulai Utama'],
            ['category' => 'Kerosakan', 'priority' => 'High', 'status' => 'Rejected', 'days_ago' => 18, 'agency' => 'Ranhill SAJ',
             'title' => 'Paip air pecah di Jalan Gunung Pulai',
             'description' => 'Paip air utama pecah dan air memancut ke jalan. Bekalan air ke beberapa rumah terputus.',
             'location' => 'Jalan Gunung Pulai, Kulai'],
            ['category' => 'Kerosakan', 'priority' => 'High', 'status' => 'Pending', 'days_ago' => 0,
             'title' => 'Wayar elektrik terdedah di tiang lampu',
             'description' => 'Penutup tiang lampu jalan tercabut dan wayar elektrik terdedah. Sangat berbahaya kerana kanak-kanak selalu bermain berhampiran.',
             'location' => 'Taman permainan, Jalan Kenari, Taman Kulai Besar'],
            ['category' => 'Kerosakan', 'priority' => 'Low', 'status' => 'Resolved', 'days_ago' => 40,
             'title' => 'Pagar dewan orang ramai rosak',
             'description' => 'Sebahagian pagar dewan orang ramai senget dan engsel pintu pagar patah.',
             'location' => 'Dewan Orang Ramai Taman Muhibbah'],
            ['category' => 'Kerosakan', 'priority' => 'Medium', 'status' => 'Pending', 'days_ago' => 5, 'source' => 'admin',
             'title' => 'Bumbung wakaf bocor',
             'description' => 'Bumbung wakaf di taman rekreasi bocor dan air bertakung di lantai, licin untuk warga emas.',
             'location' => 'Taman Rekreasi Kulai Besar'],
            ['category' => 'Kerosakan', 'priority' => 'High', 'status' => 'In Progress', 'days_ago' => 11, 'source' => 'admin',
             'title' => 'Damaged railing on pedestrian bridge near Kulai station',
             'description' => 'Part of the railing on the pedestrian bridge is loose and bent outwards. Someone could fall onto the road below.',
             'location' => 'Jejantas berhampiran Stesen Keretapi Kulai'],

            // Fasiliti
            ['category' => 'Fasiliti', 'priority' => 'Medium', 'status' => 'In Progress', 'days_ago' => 14,
             'title' => 'Taman permainan rosak di Taman Kulai Utama',
             'description' => 'Buaian dan gelongsor di taman permainan rosak dan ada bahagian besi yang tajam. Kanak-kanak masih bermain di situ.',
             'location' => 'Taman Permainan Taman Kulai Utama'],
            ['category' => 'Fasiliti', 'priority' => 'Low', 'status' => 'Pending', 'days_ago' => 7, 'source' => 'category',
             'title' => 'Lampu tandas awam tidak berfungsi',
             'description' => 'Lampu di dalam tandas awam lelaki tidak berfungsi. Gelap pada waktu petang dan malam.',
             'location' => 'Tandas Awam Taman Rekreasi Saleng'],
            ['category' => 'Fasiliti', 'priority' => 'Low', 'status' => 'Resolved', 'days_ago' => 50,
             'title' => 'Bangku taman patah',
             'description' => 'Dua buah bangku di laluan pejalan kaki taman rekreasi patah dan tidak boleh digunakan.',
             'location' => 'Taman Rekreasi Saleng'],
            ['category' => 'Fasiliti', 'priority' => 'Medium', 'status' => 'Pending', 'days_ago' => 2,
             'title' => 'Public toilet at Kulai bus terminal is broken',
             'description' => 'Two of the toilet cubicles cannot be flushed and the sink tap is broken. Many travellers use this toilet every day.',
             'location' => 'Terminal Bas Kulai'],
            ['category' => 'Fasiliti', 'priority' => 'Low', 'status' => 'Rejected', 'days_ago' => 33, 'agency' => 'Tenaga Nasional Berhad (TNB)',
             'title' => 'Gangguan bekalan elektrik di dewan komuniti',
             'description' => 'Bekalan elektrik di dewan komuniti kerap terputus sejak minggu lepas.',
             'location' => 'Dewan Komuniti Bandar Putra'],
            ['category' => 'Fasiliti', 'priority' => 'Medium', 'status' => 'In Progress', 'days_ago' => 21, 'source' => 'admin',
             'title' => 'Gelanggang badminton awam bocor',
             'description' => 'Bumbung gelanggang badminton awam bocor di beberapa tempat dan lantai gelanggang menjadi licin apabila hujan.',
             'location' => 'Kompleks Sukan Kulai'],
        ];
    }
}
