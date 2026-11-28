<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>{{ $title ?? 'Official Analytics Report - Kulai District Office' }}</title>
    <style>
        @page {
            margin: 18mm 16mm 20mm 16mm;
        }
        body {
            font-family: DejaVu Sans, Arial, sans-serif;
            font-size: 10px;
            color: #1f2937;
            line-height: 1.45;
            margin: 0;
            padding: 0;
        }
        .page-footer {
            position: fixed;
            bottom: -12mm;
            left: 0;
            right: 0;
            border-top: 1px solid #cbd5e1;
            padding-top: 5px;
            font-size: 8px;
            color: #64748b;
        }
        .page-footer table {
            width: 100%;
            border-collapse: collapse;
        }
        .letterhead {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 8px;
        }
        .letterhead td {
            vertical-align: middle;
        }
        .logo-cell {
            width: 76px;
            padding-right: 12px;
        }
        .logo-img {
            width: 66px;
            height: auto;
        }
        .gov-state {
            font-size: 9px;
            font-weight: bold;
            letter-spacing: 0.08em;
            color: #12356b;
            text-transform: uppercase;
        }
        .gov-office {
            font-size: 15px;
            font-weight: bold;
            color: #0f172a;
            letter-spacing: 0.03em;
            margin: 2px 0;
        }
        .gov-address {
            font-size: 8.5px;
            color: #475569;
            line-height: 1.35;
        }
        .classification-cell {
            width: 145px;
            text-align: right;
            vertical-align: top;
        }
        .classification-badge {
            display: inline-block;
            border: 1.5px solid #991b1b;
            color: #991b1b;
            font-size: 7.5px;
            font-weight: bold;
            letter-spacing: 0.06em;
            padding: 4px 8px;
            text-transform: uppercase;
            white-space: nowrap;
        }
        .rule-navy {
            height: 3px;
            background: #12356b;
            margin-top: 6px;
        }
        .rule-gold {
            height: 1.5px;
            background: #c49a2c;
            margin-top: 2px;
            margin-bottom: 12px;
        }
        .report-title-block {
            background: #f8fafc;
            border: 1px solid #cbd5e1;
            border-left: 4px solid #12356b;
            padding: 10px 14px;
            margin-bottom: 14px;
        }
        .report-title {
            font-size: 13.5px;
            font-weight: bold;
            color: #0f172a;
            margin: 0 0 6px 0;
            text-transform: uppercase;
            letter-spacing: 0.02em;
        }
        .meta-table {
            width: 100%;
            border-collapse: collapse;
            font-size: 9px;
        }
        .meta-table td {
            padding: 2px 0;
            color: #334155;
        }
        .meta-label {
            font-weight: bold;
            color: #12356b;
            width: 98px;
        }
        .section-title {
            font-size: 10.5px;
            font-weight: bold;
            color: #12356b;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            border-bottom: 1.5px solid #12356b;
            padding-bottom: 3px;
            margin: 16px 0 8px 0;
            page-break-after: avoid;
        }
        .summary-box {
            background: #f8fafc;
            border: 1px solid #e2e8f0;
            padding: 10px 12px;
            margin-bottom: 10px;
            font-size: 9.5px;
            color: #1e293b;
        }
        .kpi-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 12px;
        }
        .kpi-table td {
            width: 20%;
            border: 1px solid #cbd5e1;
            background: #ffffff;
            padding: 8px 6px;
            text-align: center;
        }
        .kpi-val {
            font-size: 15px;
            font-weight: bold;
            color: #12356b;
        }
        .kpi-val-green { color: #166534; }
        .kpi-val-amber { color: #b45309; }
        .kpi-lbl {
            font-size: 7.5px;
            font-weight: bold;
            color: #64748b;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            margin-top: 2px;
        }
        table.data {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 10px;
            font-size: 9px;
        }
        table.data th {
            background: #12356b;
            color: #ffffff;
            text-align: left;
            padding: 6px 8px;
            font-weight: bold;
            font-size: 8.5px;
            text-transform: uppercase;
            letter-spacing: 0.03em;
        }
        table.data td {
            padding: 6px 8px;
            border-bottom: 1px solid #e2e8f0;
            vertical-align: middle;
        }
        table.data tr:nth-child(even) td {
            background: #f8fafc;
        }
        .bar-track {
            width: 100%;
            height: 7px;
            background: #e2e8f0;
            border-radius: 3px;
            overflow: hidden;
        }
        .bar-fill-navy { height: 7px; background: #12356b; }
        .bar-fill-blue { height: 7px; background: #2563eb; }
        .bar-fill-red { height: 7px; background: #dc2626; }
        .bar-fill-green { height: 7px; background: #15803d; }
        .badge {
            display: inline-block;
            padding: 2px 6px;
            font-size: 8px;
            font-weight: bold;
            border-radius: 3px;
            text-transform: uppercase;
        }
        .badge-high { background: #fee2e2; color: #991b1b; }
        .badge-medium { background: #fef3c7; color: #92400e; }
        .badge-low { background: #dcfce7; color: #166534; }
        .badge-pending { background: #fef3c7; color: #92400e; }
        .badge-progress { background: #dbeafe; color: #1e40af; }
        .badge-resolved { background: #dcfce7; color: #166534; }
        .two-col {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 10px;
        }
        .two-col td {
            width: 50%;
            vertical-align: top;
            padding: 10px 12px;
            border: 1px solid #cbd5e1;
            background: #f8fafc;
        }
        .box-heading {
            font-size: 9px;
            font-weight: bold;
            color: #12356b;
            text-transform: uppercase;
            margin-bottom: 6px;
            border-bottom: 1px solid #cbd5e1;
            padding-bottom: 3px;
        }
        ul.clean-list {
            margin: 4px 0 0 14px;
            padding: 0;
        }
        ul.clean-list li {
            margin-bottom: 5px;
            font-size: 9px;
            color: #1e293b;
        }
        .tool-pill {
            display: inline-block;
            background: #eff6ff;
            border: 1px solid #bfdbfe;
            color: #1e40af;
            font-size: 8px;
            font-weight: bold;
            padding: 2px 6px;
            margin-right: 4px;
            margin-bottom: 3px;
            border-radius: 3px;
        }
        .signoff-table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 22px;
            page-break-inside: avoid;
        }
        .signoff-table td {
            width: 50%;
            vertical-align: top;
            padding-right: 24px;
            font-size: 9px;
        }
        .sig-line {
            border-bottom: 1px solid #475569;
            height: 34px;
            margin-bottom: 5px;
            width: 85%;
        }
        .sig-note {
            margin-top: 12px;
            font-size: 8px;
            color: #64748b;
            font-style: italic;
        }
    </style>
</head>
<body>
    <div class="page-footer">
        <table>
            <tr>
                <td>KULAI DISTRICT OFFICE, JOHOR DARUL TA'ZIM · OFFICIAL ANALYTICS REPORT</td>
                <td style="text-align: right;">Ref: {{ $doc_ref ?? 'PDK/ANL' }} | Generated: {{ $generated_at ?? now()->format('d M Y') }}</td>
            </tr>
        </table>
    </div>

    <!-- Official State Government Letterhead -->
    <table class="letterhead">
        <tr>
            @if(!empty($logo_base64))
                <td class="logo-cell">
                    <img src="{{ $logo_base64 }}" alt="Johor State Coat of Arms" class="logo-img">
                </td>
            @endif
            <td>
                <div class="gov-state">State Government of Johor Darul Ta'zim</div>
                <div class="gov-office">KULAI DISTRICT OFFICE (PEJABAT DAERAH KULAI)</div>
                <div class="gov-address">
                    Level 1, Bangunan Sultan Ismail, 81000 Kulai, Johor Darul Ta'zim<br>
                    Official Public Complaint Management &amp; District Analytics Portal
                </div>
            </td>
            <td class="classification-cell">
                <span class="classification-badge">OFFICIAL / INTERNAL</span>
            </td>
        </tr>
    </table>
    <div class="rule-navy"></div>
    <div class="rule-gold"></div>

    <!-- Document Title & Official Metadata -->
    <div class="report-title-block">
        <div class="report-title">{{ $title ?? 'Official District Analytics Report' }}</div>
        <table class="meta-table">
            <tr>
                <td class="meta-label">Reference No.</td>
                <td>: {{ $doc_ref ?? 'PDK/ANL/' . now()->format('Y/md') }}</td>
                <td class="meta-label">Generated On</td>
                <td>: {{ $generated_at ?? now()->format('d M Y, h:i A') }}</td>
            </tr>
            <tr>
                <td class="meta-label">Prepared By</td>
                <td>: {{ $prepared_by ?? 'Portal Administrator' }}</td>
                <td class="meta-label">Report Scope</td>
                <td>: {{ $report_scope ?? 'District Analytics' }}</td>
            </tr>
            @if(!empty($prompt))
                <tr>
                    <td class="meta-label">Report Request</td>
                    <td colspan="3">: "{{ $prompt }}"</td>
                </tr>
            @endif
        </table>
    </div>

    @php $sec = 1; @endphp

    @if(!empty($executive_summary))
        <div class="section-title">{{ $sec++ }}.0 Executive Summary</div>
        <div class="summary-box">{{ $executive_summary }}</div>
    @endif

    @if(!empty($complaint_metrics))
        <div class="section-title">{{ $sec++ }}.0 Complaint Key Performance Indicators</div>
        <table class="kpi-table">
            <tr>
                <td>
                    <div class="kpi-val">{{ $complaint_metrics['total'] ?? 0 }}</div>
                    <div class="kpi-lbl">Total Complaints</div>
                </td>
                <td>
                    <div class="kpi-val kpi-val-green">{{ $complaint_metrics['resolved'] ?? 0 }}</div>
                    <div class="kpi-lbl">Resolved</div>
                </td>
                <td>
                    <div class="kpi-val">{{ $complaint_metrics['in_progress'] ?? 0 }}</div>
                    <div class="kpi-lbl">In Progress</div>
                </td>
                <td>
                    <div class="kpi-val kpi-val-amber">{{ $complaint_metrics['pending'] ?? 0 }}</div>
                    <div class="kpi-lbl">Pending Review</div>
                </td>
                <td>
                    <div class="kpi-val kpi-val-green">{{ $complaint_metrics['resolution_rate'] ?? 0 }}%</div>
                    <div class="kpi-lbl">Resolution Rate</div>
                </td>
            </tr>
        </table>
    @endif

    @if(!empty($resolution_by_category))
        <div class="section-title">{{ $sec++ }}.0 Resolution Performance by Official Category</div>
        <table class="data">
            <thead>
                <tr>
                    <th style="width: 28%;">Official Category</th>
                    <th style="width: 14%;">Total</th>
                    <th style="width: 14%;">Resolved</th>
                    <th style="width: 32%;">Resolution Progress</th>
                    <th style="width: 12%; text-align: right;">Rate</th>
                </tr>
            </thead>
            <tbody>
                @foreach($resolution_by_category as $catName => $stats)
                    @php
                        $rate = $stats['rate'] ?? 0;
                        $fillClass = $rate >= 70 ? 'bar-fill-navy' : ($rate >= 50 ? 'bar-fill-blue' : 'bar-fill-red');
                    @endphp
                    <tr>
                        <td><strong>{{ $catName }}</strong></td>
                        <td>{{ $stats['total'] ?? 0 }}</td>
                        <td>{{ $stats['resolved'] ?? 0 }}</td>
                        <td>
                            <div class="bar-track">
                                <div class="{{ $fillClass }}" style="width: {{ min(100, max(0, $rate)) }}%;"></div>
                            </div>
                        </td>
                        <td style="text-align: right; font-weight: bold;">{{ $rate }}%</td>
                    </tr>
                @endforeach
            </tbody>
        </table>
    @endif

    @if(!empty($monthly_breakdown))
        @php
            $maxMonth = max(1, max(array_map(fn($m) => $m['received'] ?? $m['count'] ?? 0, $monthly_breakdown)));
            $nonZeroMonths = array_filter($monthly_breakdown, fn($m) => ($m['received'] ?? $m['count'] ?? 0) > 0);
            $monthsToShow = count($nonZeroMonths) > 0 ? $monthly_breakdown : array_slice($monthly_breakdown, -6);
        @endphp
        <div class="section-title">{{ $sec++ }}.0 Monthly Complaint Volume &amp; Resolution Trend</div>
        <table class="data">
            <thead>
                <tr>
                    <th style="width: 18%;">Month</th>
                    <th style="width: 14%;">Received</th>
                    <th style="width: 14%;">Resolved</th>
                    <th style="width: 40%;">Volume Distribution</th>
                    <th style="width: 14%; text-align: right;">Monthly Rate</th>
                </tr>
            </thead>
            <tbody>
                @foreach($monthsToShow as $m)
                    @php
                        $rec = $m['received'] ?? $m['count'] ?? 0;
                        $res = $m['resolved'] ?? 0;
                        $mRate = $rec > 0 ? round(($res / $rec) * 100, 1) : 0;
                        $volPct = round(($rec / $maxMonth) * 100);
                    @endphp
                    <tr>
                        <td><strong>{{ $m['month'] ?? '-' }}</strong></td>
                        <td>{{ $rec }}</td>
                        <td>{{ $res }}</td>
                        <td>
                            <div class="bar-track">
                                <div class="bar-fill-blue" style="width: {{ $volPct }}%;"></div>
                            </div>
                        </td>
                        <td style="text-align: right;">{{ $mRate }}%</td>
                    </tr>
                @endforeach
            </tbody>
        </table>
    @endif

    @if(!empty($hotspot_zones['zones']))
        <div class="section-title">{{ $sec++ }}.0 Kulai District Hotspot Analysis by Zone</div>
        <table class="data">
            <thead>
                <tr>
                    <th style="width: 8%;">Rank</th>
                    <th style="width: 20%;">Kulai Zone</th>
                    <th style="width: 12%;">Complaints</th>
                    <th style="width: 12%;">Share</th>
                    <th style="width: 22%;">Dominant Category</th>
                    <th style="width: 13%;">Density</th>
                    <th style="width: 13%; text-align: right;">Resolved %</th>
                </tr>
            </thead>
            <tbody>
                @foreach($hotspot_zones['zones'] as $z)
                    @php
                        $d = $z['density'] ?? 'Low';
                        $dClass = $d === 'High' ? 'badge-high' : ($d === 'Medium' ? 'badge-medium' : 'badge-low');
                    @endphp
                    <tr>
                        <td><strong>#{{ $z['rank'] }}</strong></td>
                        <td><strong>{{ $z['zone'] }}</strong></td>
                        <td>{{ $z['count'] }}</td>
                        <td>{{ $z['share_pct'] }}%</td>
                        <td>{{ $z['dominant_category'] }}</td>
                        <td><span class="badge {{ $dClass }}">{{ $d }}</span></td>
                        <td style="text-align: right;">{{ $z['resolution_rate'] ?? 0 }}%</td>
                    </tr>
                @endforeach
            </tbody>
        </table>
    @endif

    @if(!empty($chatbot_topics))
        <div class="section-title">{{ $sec++ }}.0 Chatbot Interaction &amp; Persisted AI Topic Analysis</div>
        @if(isset($chatbot_topics['total_conversations']))
            <table class="kpi-table">
                <tr>
                    <td style="width: 33.3%;">
                        <div class="kpi-val">{{ $chatbot_topics['total_conversations'] ?? 0 }}</div>
                        <div class="kpi-lbl">Total Conversations</div>
                    </td>
                    <td style="width: 33.3%;">
                        <div class="kpi-val">{{ $chatbot_topics['total_messages'] ?? 0 }}</div>
                        <div class="kpi-lbl">Total Messages</div>
                    </td>
                    <td style="width: 33.3%;">
                        <div class="kpi-val">{{ $chatbot_topics['user_messages'] ?? 0 }}</div>
                        <div class="kpi-lbl">Citizen Queries</div>
                    </td>
                </tr>
            </table>
        @endif
        @if(!empty($chatbot_topics['topics']))
            <table class="data">
                <thead>
                    <tr>
                        <th style="width: 35%;">Persisted AI Topic</th>
                        <th style="width: 15%;">Queries</th>
                        <th style="width: 15%;">Share</th>
                        <th style="width: 35%;">Distribution</th>
                    </tr>
                </thead>
                <tbody>
                    @foreach($chatbot_topics['topics'] as $t)
                        @php $pctNum = floatval(str_replace('%', '', (string) ($t['pct'] ?? '0'))); @endphp
                        <tr>
                            <td><strong>{{ $t['topic'] }}</strong></td>
                            <td>{{ $t['count'] }}</td>
                            <td>{{ $t['pct'] }}</td>
                            <td>
                                <div class="bar-track">
                                    <div class="bar-fill-green" style="width: {{ min(100, max(0, $pctNum)) }}%;"></div>
                                </div>
                            </td>
                        </tr>
                    @endforeach
                </tbody>
            </table>
        @endif
    @endif

    @if(!empty($priority_queue))
        <div class="section-title">{{ $sec++ }}.0 Unresolved Complaints Priority Queue</div>
        <table class="data">
            <thead>
                <tr>
                    <th style="width: 17%;">Record ID</th>
                    <th style="width: 33%;">Complaint Title</th>
                    <th style="width: 15%;">Zone</th>
                    <th style="width: 15%;">Category</th>
                    <th style="width: 11%;">Status</th>
                    <th style="width: 9%;">Date</th>
                </tr>
            </thead>
            <tbody>
                @foreach($priority_queue as $pq)
                    @php $pClass = ($pq['status'] ?? '') === 'Pending' ? 'badge-pending' : 'badge-progress'; @endphp
                    <tr>
                        <td>{{ $pq['record_id'] ?? '-' }}</td>
                        <td>{{ $pq['title'] ?? '-' }}</td>
                        <td>{{ $pq['zone'] ?? ($pq['location'] ?? '-') }}</td>
                        <td>{{ $pq['category'] ?? '-' }}</td>
                        <td><span class="badge {{ $pClass }}">{{ $pq['status'] ?? '-' }}</span></td>
                        <td>{{ $pq['created_at'] ?? '-' }}</td>
                    </tr>
                @endforeach
            </tbody>
        </table>
    @endif

    @if(!empty($key_findings) || !empty($recommended_actions))
        <div class="section-title">{{ $sec++ }}.0 Key Findings &amp; Administrative Recommendations</div>
        <table class="two-col">
            <tr>
                <td>
                    <div class="box-heading">Key Findings</div>
                    <ul class="clean-list">
                        @foreach($key_findings ?? [] as $finding)
                            <li>{{ $finding }}</li>
                        @endforeach
                    </ul>
                </td>
                <td>
                    <div class="box-heading">Recommended Actions</div>
                    <ul class="clean-list">
                        @foreach($recommended_actions ?? [] as $action)
                            <li>{{ $action }}</li>
                        @endforeach
                    </ul>
                </td>
            </tr>
        </table>
    @endif

    @if(!empty($action_plan))
        <div class="section-title">{{ $sec++ }}.0 Implementation Action Plan Matrix</div>
        <table class="data">
            <thead>
                <tr>
                    <th style="width: 10%;">Priority</th>
                    <th style="width: 34%;">Action Item</th>
                    <th style="width: 21%;">Responsible Unit</th>
                    <th style="width: 13%;">Timeline</th>
                    <th style="width: 22%;">Expected Outcome</th>
                </tr>
            </thead>
            <tbody>
                @foreach($action_plan as $step)
                    @php
                        $prio = $step['priority'] ?? 'Medium';
                        $prioClass = $prio === 'High' ? 'badge-high' : ($prio === 'Low' ? 'badge-low' : 'badge-medium');
                    @endphp
                    <tr>
                        <td><span class="badge {{ $prioClass }}">{{ $prio }}</span></td>
                        <td>{{ $step['action'] ?? '-' }}</td>
                        <td><strong>{{ $step['unit'] ?? 'District Operations Unit' }}</strong></td>
                        <td>{{ $step['timeline'] ?? '-' }}</td>
                        <td>{{ $step['outcome'] ?? '-' }}</td>
                    </tr>
                @endforeach
            </tbody>
        </table>
    @endif

    @if(!empty($rows))
        <div class="section-title">{{ $sec++ }}.0 Appendix: Recent Complaint Records</div>
        <table class="data">
            <thead>
                <tr>
                    <th style="width: 16%;">Record ID</th>
                    <th style="width: 32%;">Title</th>
                    <th style="width: 15%;">Category</th>
                    <th style="width: 15%;">Zone</th>
                    <th style="width: 12%;">Status</th>
                    <th style="width: 10%;">Date</th>
                </tr>
            </thead>
            <tbody>
                @foreach($rows as $row)
                    @php
                        $st = $row['status'] ?? '';
                        $stClass = $st === 'Resolved' ? 'badge-resolved' : ($st === 'Pending' ? 'badge-pending' : 'badge-progress');
                    @endphp
                    <tr>
                        <td>{{ $row['record_id'] ?? '-' }}</td>
                        <td>{{ $row['title'] ?? '-' }}</td>
                        <td>{{ $row['category'] ?? '-' }}</td>
                        <td>{{ $row['zone'] ?? ($row['location'] ?? '-') }}</td>
                        <td><span class="badge {{ $stClass }}">{{ $st }}</span></td>
                        <td>{{ $row['created_at'] ?? '-' }}</td>
                    </tr>
                @endforeach
            </tbody>
        </table>
    @endif

    <!-- Official Government Sign-Off Block -->
    <table class="signoff-table">
        <tr>
            <td>
                <strong>Prepared By:</strong>
                <div class="sig-line"></div>
                <strong>{{ $prepared_by ?? 'Portal Administrator' }}</strong><br>
                Complaint Management &amp; Analytics Unit<br>
                Kulai District Office, Johor Darul Ta'zim
            </td>
            <td>
                <strong>Verified &amp; Endorsed By:</strong>
                <div class="sig-line"></div>
                <strong>District Officer of Kulai</strong><br>
                Kulai District Office (Pejabat Daerah Kulai)<br>
                State Government of Johor Darul Ta'zim
            </td>
        </tr>
    </table>
    <div class="sig-note">
        This document is system-generated through the Official Kulai District Office Portal. All figures reflect live database records at the time of generation.
    </div>
</body>
</html>
