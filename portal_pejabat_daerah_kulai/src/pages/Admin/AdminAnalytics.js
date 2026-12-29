import React, { useState, useEffect, useCallback } from "react";
import ExcelJS from "exceljs";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { Card, SectionHeader, Btn, StatusBadge } from "../../components/Admin/AdminUI";
import jataLogo from "../../image/logo.png";

const API_BASE = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000/api";

const KULAI_ZONES = [
  "Senai",
  "Kulai Town",
  "Saleng",
  "Indahpura",
  "Bukit Batu",
  "Sedenak",
];

const QUERY_TYPES = [
  "Question",
  "Request",
  "Complaint",
  "Feedback",
  "Greeting",
  "Other",
];

const STANDARD_REPORTS = [
  {
    id: "monthly",
    title: "Monthly Summary",
    desc: "Filtered complaint metrics, resolution trends, and category breakdown",
    tag: "Complaints",
  },
  {
    id: "chatbot",
    title: "Chatbot Analytics",
    desc: "Conversation volume, daily sessions, and common chatbot topics",
    tag: "Chatbot",
  },
  {
    id: "full",
    title: "Full Portal Report",
    desc: "Combined complaint analytics and chatbot insights in one export",
    tag: "Combined",
  },
];

const AI_PRESET_POOL = [
  {
    label: "Cleanliness · 3 Months",
    prompt: "Cleanliness complaints and hotspots for the last 3 months in PDF",
  },
  {
    label: "Infrastructure · 6 Months",
    prompt:
      "Summarize road damage, drainage, and street lighting complaints over the last 6 months",
  },
  {
    label: "Business Licensing Review",
    prompt:
      "Analyze business licensing and permit complaints across Kulai for the last 6 months",
  },
  {
    label: "Chatbot Topics & Intents",
    prompt:
      "Summarize the most common citizen inquiries asked in the chatbot over the last 6 months",
  },
  {
    label: "Kulai Zone Hotspots",
    prompt:
      "Analyze complaint hotspot zones across Kulai district for the last 6 months",
  },
  {
    label: "Public Facilities Status",
    prompt:
      "Prepare a report on public facilities maintenance complaints and resolution rates for the last 6 months",
  },
  {
    label: "Public Safety Overview",
    prompt:
      "Review public safety complaints and affected Kulai zones over the last 6 months",
  },
  {
    label: "12-Month Executive Summary",
    prompt:
      "Prepare a comprehensive executive report covering complaint metrics, Kulai hotspot zones, and chatbot topics for the last 12 months",
  },
  {
    label: "Senai & Kulai Town Focus",
    prompt:
      "Compare complaint volume and dominant categories across top hotspot zones for the last 3 months",
  },
];

function pickRandomPresets(pool, count = 3) {
  const copy = [...pool];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

const DENSITY_CARD_STYLES = {
  High: {
    bg: "#fff5f5",
    border: "#fecaca",
    labelColor: "#b91c1c",
    badgeBg: "#fee2e2",
    barColor: "#dc2626",
  },
  Medium: {
    bg: "#fffbeb",
    border: "#fde68a",
    labelColor: "#b45309",
    badgeBg: "#fef3c7",
    barColor: "#d97706",
  },
  Low: {
    bg: "#f8fafc",
    border: "#e2e8f0",
    labelColor: "#15803d",
    badgeBg: "#dcfce7",
    barColor: "#16a34a",
  },
};

const TYPE_STYLES = {
  Question: { bg: "#dbeafe", color: "#1e40af" },
  Request: { bg: "#dcfce7", color: "#166534" },
  Complaint: { bg: "#fee2e2", color: "#991b1b" },
  Feedback: { bg: "#ede9fe", color: "#5b21b6" },
  Greeting: { bg: "#e0f2fe", color: "#075985" },
  Other: { bg: "#f3f4f6", color: "#374151" },
};

function getAuthHeaders(extra = {}) {
  const token =
    localStorage.getItem("authToken") || localStorage.getItem("token");
  return {
    Accept: "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

function normalizeZoneName(location) {
  const raw = String(location || "").trim();
  if (!raw) return "Unspecified";
  const lower = raw.toLowerCase();
  if (lower.includes("senai")) return "Senai";
  if (
    lower.includes("kulai town") ||
    lower.includes("bandar kulai") ||
    lower.includes("pekan kulai") ||
    lower.includes("kulaijaya")
  ) {
    return "Kulai Town";
  }
  if (lower.includes("saleng")) return "Saleng";
  if (lower.includes("indahpura") || lower.includes("indah pura")) {
    return "Indahpura";
  }
  if (lower.includes("bukit batu")) return "Bukit Batu";
  if (lower.includes("sedenak")) return "Sedenak";
  if (lower.includes("kulai")) return "Kulai Town";
  return raw;
}

function computeHotspotsFromRows(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const total = list.length;

  const grouped = {};
  KULAI_ZONES.forEach((zone) => {
    grouped[zone] = { zone, count: 0, resolved: 0, categories: {} };
  });

  list.forEach((row) => {
    const zone = normalizeZoneName(row.location);
    if (!grouped[zone]) {
      grouped[zone] = { zone, count: 0, resolved: 0, categories: {} };
    }
    grouped[zone].count += 1;
    if (row.status === "Resolved") grouped[zone].resolved += 1;
    const cat = row.category || "Uncategorized";
    grouped[zone].categories[cat] = (grouped[zone].categories[cat] || 0) + 1;
  });

  const sorted = Object.values(grouped).sort((a, b) => b.count - a.count);
  const maxCount = sorted[0]?.count || 0;

  return sorted.map((g, idx) => {
    const dominantEntry = Object.entries(g.categories).sort(
      (a, b) => b[1] - a[1],
    )[0];
    const ratio = maxCount > 0 ? g.count / maxCount : 0;
    const density =
      g.count === 0
        ? "Low"
        : ratio >= 0.67
          ? "High"
          : ratio >= 0.34
            ? "Medium"
            : "Low";
    return {
      rank: idx + 1,
      zone: g.zone,
      count: g.count,
      share_pct: total > 0 ? Number(((g.count / total) * 100).toFixed(1)) : 0,
      dominant_category: dominantEntry ? dominantEntry[0] : "None",
      density,
      resolved: g.resolved,
      resolution_rate:
        g.count > 0 ? Number(((g.resolved / g.count) * 100).toFixed(1)) : 0,
    };
  });
}

async function loadJataLogoBase64() {
  try {
    const res = await fetch(jataLogo);
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

async function generateOfficialXlsxBuffer(meta, payload, periodLabel) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Kulai District Office Portal";
  workbook.created = new Date();

  const logoDataUrl = await loadJataLogoBase64();
  const logoImageId = logoDataUrl
    ? workbook.addImage({ base64: logoDataUrl, extension: "png" })
    : null;

  const now = new Date();
  const dateStamp = now.toISOString().slice(0, 10);
  const formattedDate = now.toLocaleString("en-MY", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const refNo = `PDK/XLS/${now.getFullYear()}/${dateStamp.replace(/-/g, "").slice(4)}`;

  const NAVY = "FF12356B";
  const GOLD = "FFC49A2C";
  const SLATE_BG = "FFF8FAFC";
  const BORDER_GRAY = { style: "thin", color: { argb: "FFCBD5E1" } };
  const CELL_BORDER = {
    top: BORDER_GRAY,
    left: BORDER_GRAY,
    bottom: BORDER_GRAY,
    right: BORDER_GRAY,
  };

  const addCenteredGovHeader = (sheet, colCount, colWidths) => {
    sheet.views = [{ state: "frozen", ySplit: 10, showGridLines: true }];
    sheet.columns = colWidths.map((w) => ({ width: w }));

    // Reserve centered rows 1-4 for Jata Negeri Johor crest
    for (let r = 1; r <= 4; r++) {
      sheet.getRow(r).height = 18;
    }

    if (logoImageId !== null) {
      const colPx = colWidths.map((w) => w * 7.5 + 5);
      const totalPx = colPx.reduce((a, b) => a + b, 0);
      const imgWidth = 84;
      const targetLeftPx = Math.max(0, (totalPx - imgWidth) / 2);
      let accPx = 0;
      let centerCol = 0;
      for (let i = 0; i < colPx.length; i++) {
        if (accPx + colPx[i] > targetLeftPx) {
          centerCol = i + (targetLeftPx - accPx) / colPx[i];
          break;
        }
        accPx += colPx[i];
      }
      sheet.addImage(logoImageId, {
        tl: { col: centerCol, row: 0.2 },
        ext: { width: imgWidth, height: 64 },
        editAs: "absolute",
      });
    }

    const lastColLetter = sheet.getColumn(colCount).letter;
    const mergeCenter = (rowNum, text, font, height = 18, fill = null) => {
      sheet.mergeCells(`A${rowNum}:${lastColLetter}${rowNum}`);
      const cell = sheet.getCell(`A${rowNum}`);
      cell.value = text;
      cell.font = font;
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      if (fill) cell.fill = fill;
      sheet.getRow(rowNum).height = height;
    };

    mergeCenter(
      5,
      "STATE GOVERNMENT OF JOHOR DARUL TA'ZIM",
      { name: "Calibri", size: 10, bold: true, color: { argb: NAVY } },
      18,
    );
    mergeCenter(
      6,
      "KULAI DISTRICT OFFICE (PEJABAT DAERAH KULAI)",
      { name: "Calibri", size: 15, bold: true, color: { argb: "FF0F172A" } },
      24,
    );
    mergeCenter(
      7,
      "Level 1, Bangunan Sultan Ismail, 81000 Kulai, Johor Darul Ta'zim",
      { name: "Calibri", size: 9, color: { argb: "FF475569" } },
      16,
    );
    mergeCenter(
      8,
      "Official Public Complaint Management & District Analytics Portal  |  OFFICIAL / INTERNAL",
      { name: "Calibri", size: 9, italic: true, color: { argb: "FF991B1B" } },
      16,
    );

    // Navy + Gold double divider (matching PDF)
    sheet.mergeCells(`A9:${lastColLetter}9`);
    sheet.getCell("A9").fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: NAVY },
    };
    sheet.getRow(9).height = 4;

    sheet.mergeCells(`A10:${lastColLetter}10`);
    sheet.getCell("A10").fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: GOLD },
    };
    sheet.getRow(10).height = 2.5;

    sheet.getRow(11).height = 10;
    return 12;
  };

  const addSectionTitle = (sheet, rowNum, colCount, text) => {
    const lastColLetter = sheet.getColumn(colCount).letter;
    sheet.mergeCells(`A${rowNum}:${lastColLetter}${rowNum}`);
    const cell = sheet.getCell(`A${rowNum}`);
    cell.value = text;
    cell.font = { name: "Calibri", size: 11, bold: true, color: { argb: NAVY } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
    cell.alignment = { horizontal: "left", vertical: "middle", indent: 1 };
    cell.border = { bottom: { style: "medium", color: { argb: NAVY } } };
    sheet.getRow(rowNum).height = 22;
    return rowNum + 1;
  };

  const addTableHeader = (sheet, rowNum, headers, centerIndices = []) => {
    const row = sheet.getRow(rowNum);
    row.height = 22;
    headers.forEach((h, i) => {
      const cell = row.getCell(i + 1);
      cell.value = h;
      cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
      cell.alignment = {
        horizontal: centerIndices.includes(i) ? "center" : "left",
        vertical: "middle",
        wrapText: true,
      };
      cell.border = CELL_BORDER;
    });
    return rowNum + 1;
  };

  const styleBadgeCell = (cell, level) => {
    const styles = {
      High: { bg: "FFFEE2E2", fg: "FF991B1B" },
      Medium: { bg: "FFFEF3C7", fg: "FF92400E" },
      Low: { bg: "FFDCFCE7", fg: "FF166534" },
      Resolved: { bg: "FFDCFCE7", fg: "FF166534" },
      Pending: { bg: "FFFEF3C7", fg: "FF92400E" },
      "In Progress": { bg: "FFDBEAFE", fg: "FF1E40AF" },
      Rejected: { bg: "FFFEE2E2", fg: "FF991B1B" },
    };
    const s = styles[level] || { bg: "FFF1F5F9", fg: "FF334155" };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: s.bg } };
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: s.fg } };
    cell.alignment = { horizontal: "center", vertical: "middle" };
  };

  // ── SHEET 1: EXECUTIVE SUMMARY ────────────────────────────────────────────
  const s1 = workbook.addWorksheet("Executive Summary");
  let r = addCenteredGovHeader(s1, 4, [28, 22, 22, 24]);

  // Report Title Block (matches PDF)
  s1.mergeCells(`A${r}:D${r}`);
  const titleCell = s1.getCell(`A${r}`);
  titleCell.value = meta.title.toUpperCase();
  titleCell.font = { name: "Calibri", size: 12, bold: true, color: { argb: "FF0F172A" } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SLATE_BG } };
  titleCell.alignment = { horizontal: "center", vertical: "middle" };
  titleCell.border = CELL_BORDER;
  s1.getRow(r).height = 24;
  r++;

  const metaPairs = [
    ["Reference No.", refNo, "Generated On", formattedDate],
    ["Report Scope", periodLabel, "Classification", "OFFICIAL / INTERNAL"],
  ];
  metaPairs.forEach((vals) => {
    const row = s1.getRow(r);
    row.height = 20;
    vals.forEach((v, idx) => {
      const c = row.getCell(idx + 1);
      c.value = v;
      const isLabel = idx === 0 || idx === 2;
      c.font = {
        name: "Calibri",
        size: 10,
        bold: isLabel,
        color: { argb: isLabel ? NAVY : "FF0F172A" },
      };
      c.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: isLabel ? "FFF1F5F9" : "FFFFFFFF" },
      };
      c.alignment = { horizontal: "left", vertical: "middle" };
      c.border = CELL_BORDER;
    });
    r++;
  });
  r++;

  let secNum = 1;
  if (payload.summary) {
    r = addSectionTitle(
      s1,
      r,
      4,
      `${secNum++}.0 COMPLAINT KEY PERFORMANCE INDICATORS`,
    );
    r = addTableHeader(s1, r, ["Indicator", "Recorded Value", "Status / Notes", "Scope"], [1]);
    const kpiRows = [
      ["Total Complaints", payload.summary.total ?? 0, "All matched records", periodLabel],
      ["Resolved Complaints", payload.summary.resolved ?? 0, "Completed by district units", periodLabel],
      ["In Progress", payload.summary.in_progress ?? 0, "Currently under field action", periodLabel],
      ["Pending Review", payload.summary.pending ?? 0, "Awaiting officer assignment", periodLabel],
      ["Rejected", payload.summary.rejected ?? 0, "Outside district jurisdiction", periodLabel],
      ["Overall Resolution Rate", (Number(payload.summary.resolution_rate) || 0) / 100, "Resolved / Total Complaints", periodLabel],
    ];
    kpiRows.forEach((vals, idx) => {
      const row = s1.getRow(r);
      row.height = 20;
      vals.forEach((v, ci) => {
        const c = row.getCell(ci + 1);
        c.value = v;
        if (idx === 5 && ci === 1) c.numFmt = "0.0%";
        c.font = { name: "Calibri", size: 10, bold: ci === 1 };
        c.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: idx % 2 === 0 ? "FFFFFFFF" : SLATE_BG },
        };
        c.alignment = { horizontal: ci === 1 ? "center" : "left", vertical: "middle" };
        c.border = CELL_BORDER;
      });
      r++;
    });
    r++;
  }

  if (payload.resolution_by_category) {
    const entries = Object.entries(payload.resolution_by_category);
    if (entries.length > 0) {
      r = addSectionTitle(
        s1,
        r,
        4,
        `${secNum++}.0 RESOLUTION PERFORMANCE BY OFFICIAL CATEGORY`,
      );
      r = addTableHeader(
        s1,
        r,
        ["Official Category", "Total Complaints", "Resolved", "Resolution Rate"],
        [1, 2, 3],
      );
      entries.forEach(([cat, stats], idx) => {
        const row = s1.getRow(r);
        row.height = 20;
        const bg = idx % 2 === 0 ? "FFFFFFFF" : SLATE_BG;
        const vals = [cat, stats.total ?? 0, stats.resolved ?? 0, (Number(stats.rate) || 0) / 100];
        vals.forEach((v, ci) => {
          const c = row.getCell(ci + 1);
          c.value = v;
          if (ci === 3) c.numFmt = "0.0%";
          c.font = { name: "Calibri", size: 10, bold: ci === 0 || ci === 3 };
          c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bg } };
          c.alignment = { horizontal: ci === 0 ? "left" : "center", vertical: "middle" };
          c.border = CELL_BORDER;
        });
        const rateLevel =
          (stats.rate ?? 0) >= 70 ? "Low" : (stats.rate ?? 0) >= 50 ? "Medium" : "High";
        styleBadgeCell(row.getCell(4), rateLevel);
        r++;
      });
      r++;
    }
  }

  if (payload.chatbot && !payload.summary) {
    r = addSectionTitle(s1, r, 4, `${secNum++}.0 CHATBOT INTERACTION SUMMARY`);
    r = addTableHeader(s1, r, ["Chatbot Indicator", "Recorded Value", "Description", "Scope"], [1]);
    const cbRows = [
      ["Total Conversations", payload.chatbot.total_conversations ?? 0, "Total citizen chat sessions", periodLabel],
      ["Total Messages", payload.chatbot.total_messages ?? 0, "Combined user & admin messages", periodLabel],
      ["Citizen Queries", payload.chatbot.user_messages ?? 0, "Inbound citizen inquiries", periodLabel],
      ["Open Sessions", payload.chatbot.stats?.open ?? 0, "Currently active conversations", periodLabel],
      ["Closed Sessions", payload.chatbot.stats?.closed ?? 0, "Completed conversations", periodLabel],
      ["Pending Sessions", payload.chatbot.stats?.pending ?? 0, "Awaiting officer response", periodLabel],
    ];
    cbRows.forEach((vals, idx) => {
      const row = s1.getRow(r);
      row.height = 20;
      vals.forEach((v, ci) => {
        const c = row.getCell(ci + 1);
        c.value = v;
        c.font = { name: "Calibri", size: 10, bold: ci === 1 };
        c.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: idx % 2 === 0 ? "FFFFFFFF" : SLATE_BG },
        };
        c.alignment = { horizontal: ci === 1 ? "center" : "left", vertical: "middle" };
        c.border = CELL_BORDER;
      });
      r++;
    });
    r++;
  }

  // Official Sign-Off Block on Sheet 1 (matches PDF)
  r++;
  s1.mergeCells(`A${r}:B${r}`);
  s1.mergeCells(`C${r}:D${r}`);
  s1.getCell(`A${r}`).value = "Prepared By:";
  s1.getCell(`A${r}`).font = { name: "Calibri", size: 10, bold: true, color: { argb: NAVY } };
  s1.getCell(`C${r}`).value = "Verified & Endorsed By:";
  s1.getCell(`C${r}`).font = { name: "Calibri", size: 10, bold: true, color: { argb: NAVY } };
  r += 3;
  s1.mergeCells(`A${r}:B${r}`);
  s1.mergeCells(`C${r}:D${r}`);
  s1.getCell(`A${r}`).value = "Portal Administrator · Complaint Management & Analytics Unit";
  s1.getCell(`A${r}`).font = { name: "Calibri", size: 9, italic: true, color: { argb: "FF475569" } };
  s1.getCell(`C${r}`).value = "District Officer of Kulai · State Government of Johor Darul Ta'zim";
  s1.getCell(`C${r}`).font = { name: "Calibri", size: 9, italic: true, color: { argb: "FF475569" } };

  // ── SHEET 2: KULAI HOTSPOTS ───────────────────────────────────────────────
  if (Array.isArray(payload.hotspots) && payload.hotspots.length > 0) {
    const s2 = workbook.addWorksheet("Kulai Hotspots");
    let r2 = addCenteredGovHeader(s2, 7, [10, 18, 14, 13, 22, 15, 16]);
    r2 = addSectionTitle(s2, r2, 7, "KULAI DISTRICT HOTSPOT ANALYSIS BY ZONE");
    r2 = addTableHeader(
      s2,
      r2,
      ["Rank", "Kulai Zone", "Complaints", "Share (%)", "Dominant Category", "Density Level", "Resolution Rate"],
      [0, 2, 3, 5, 6],
    );
    payload.hotspots.forEach((z, idx) => {
      const row = s2.getRow(r2);
      row.height = 21;
      const bg = idx % 2 === 0 ? "FFFFFFFF" : SLATE_BG;
      const vals = [
        `#${z.rank}`,
        z.zone,
        z.count,
        (Number(z.share_pct) || 0) / 100,
        z.dominant_category,
        z.density,
        (Number(z.resolution_rate) || 0) / 100,
      ];
      vals.forEach((v, ci) => {
        const c = row.getCell(ci + 1);
        c.value = v;
        if (ci === 3 || ci === 6) c.numFmt = "0.0%";
        c.font = { name: "Calibri", size: 10, bold: ci === 0 || ci === 1 };
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bg } };
        c.alignment = {
          horizontal: [0, 2, 3, 5, 6].includes(ci) ? "center" : "left",
          vertical: "middle",
        };
        c.border = CELL_BORDER;
      });
      styleBadgeCell(row.getCell(6), z.density);
      r2++;
    });
  }

  // ── SHEET 3: COMPLAINT RECORDS ────────────────────────────────────────────
  if (Array.isArray(payload.rows) && payload.rows.length > 0) {
    const s3 = workbook.addWorksheet("Complaint Records");
    let r3 = addCenteredGovHeader(s3, 6, [18, 38, 20, 16, 15, 16]);
    r3 = addSectionTitle(s3, r3, 6, "APPENDIX: DETAILED COMPLAINT RECORDS");
    r3 = addTableHeader(
      s3,
      r3,
      ["Record ID", "Complaint Title", "Official Category", "Kulai Zone", "Status", "Date Submitted"],
      [4, 5],
    );
    payload.rows.forEach((rec, idx) => {
      const row = s3.getRow(r3);
      row.height = 22;
      const bg = idx % 2 === 0 ? "FFFFFFFF" : SLATE_BG;
      const vals = [
        rec.record_id || "-",
        rec.title || "-",
        rec.category || "-",
        rec.zone || rec.location || "-",
        rec.status || "-",
        rec.created_at || "-",
      ];
      vals.forEach((v, ci) => {
        const c = row.getCell(ci + 1);
        c.value = v;
        c.font = { name: "Calibri", size: 10 };
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bg } };
        c.alignment = {
          horizontal: ci >= 4 ? "center" : "left",
          vertical: "middle",
          wrapText: true,
        };
        c.border = CELL_BORDER;
      });
      styleBadgeCell(row.getCell(5), rec.status);
      r3++;
    });
  }

  // ── SHEET 4: CHATBOT ANALYTICS ────────────────────────────────────────────
  if (payload.chatbot) {
    const s4 = workbook.addWorksheet("Chatbot Analytics");
    let r4 = addCenteredGovHeader(s4, 4, [24, 14, 14, 48]);
    r4 = addSectionTitle(s4, r4, 4, "PERSISTED AI CHATBOT QUERY TOPICS");
    r4 = addTableHeader(
      s4,
      r4,
      ["Persisted AI Topic", "Queries", "Share", "Sample Citizen Inquiries"],
      [1, 2],
    );
    (payload.chatbot.common_questions || []).forEach((t, idx) => {
      const row = s4.getRow(r4);
      row.height = 24;
      const bg = idx % 2 === 0 ? "FFFFFFFF" : SLATE_BG;
      const vals = [
        t.topic || "-",
        t.count ?? 0,
        t.pct || "0%",
        (t.messages || []).slice(0, 2).join(" | ") || "-",
      ];
      vals.forEach((v, ci) => {
        const c = row.getCell(ci + 1);
        c.value = v;
        c.font = { name: "Calibri", size: 10, bold: ci === 0 };
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bg } };
        c.alignment = {
          horizontal: ci === 1 || ci === 2 ? "center" : "left",
          vertical: "middle",
          wrapText: true,
        };
        c.border = CELL_BORDER;
      });
      r4++;
    });
  }

  return await workbook.xlsx.writeBuffer();
}

function triggerDownloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function QueryTypeBadge({ type }) {
  if (!type) return <span style={{ color: "#6b7280", fontSize: 12 }}>-</span>;
  const s = TYPE_STYLES[type] || TYPE_STYLES.Other;
  return (
    <span
      style={{
        display: "inline-block",
        padding: "2px 8px",
        borderRadius: 4,
        fontSize: 11,
        fontWeight: 600,
        background: s.bg,
        color: s.color,
      }}
    >
      {type}
    </span>
  );
}

function Modal({ open, onClose, title, subtitle, tag, footer, children }) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1000,
        background: "rgba(15, 23, 42, 0.52)",
        backdropFilter: "blur(4px)",
        WebkitBackdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: "#ffffff",
          borderRadius: 16,
          maxWidth: 800,
          width: "100%",
          maxHeight: "88vh",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          border: "1px solid #e2e8f0",
          boxShadow: "0 24px 60px rgba(15, 23, 42, 0.24)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Official Navy + Gold top accent bar */}
        <div style={{ height: 4, background: "#12356b", flexShrink: 0 }} />
        <div style={{ height: 2, background: "#c49a2c", flexShrink: 0 }} />

        {/* Sticky Modal Header */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 16,
            padding: "18px 24px 16px",
            borderBottom: "1px solid #e2e8f0",
            background: "#ffffff",
            flexShrink: 0,
          }}
        >
          <div style={{ minWidth: 0 }}>
            {tag && (
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  padding: "2px 8px",
                  borderRadius: 999,
                  fontSize: 10,
                  fontWeight: 700,
                  letterSpacing: "0.05em",
                  textTransform: "uppercase",
                  background: "#eff6ff",
                  color: "#1e40af",
                  border: "1px solid #bfdbfe",
                  marginBottom: 6,
                }}
              >
                {tag}
              </span>
            )}
            <h2
              style={{
                margin: 0,
                fontSize: 19,
                fontWeight: 700,
                color: "#0f172a",
                letterSpacing: "-0.01em",
              }}
            >
              {title}
            </h2>
            {subtitle && (
              <p
                style={{
                  margin: "4px 0 0",
                  fontSize: 13,
                  color: "#475569",
                  lineHeight: 1.45,
                }}
              >
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            style={{
              width: 36,
              height: 36,
              borderRadius: 8,
              border: "1px solid #e2e8f0",
              background: "#f8fafc",
              color: "#475569",
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              transition: "background 0.15s, color 0.15s, border-color 0.15s",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "#f1f5f9";
              e.currentTarget.style.color = "#0f172a";
              e.currentTarget.style.borderColor = "#cbd5e1";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "#f8fafc";
              e.currentTarget.style.color = "#475569";
              e.currentTarget.style.borderColor = "#e2e8f0";
            }}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M4 4l8 8M12 4l-8 8"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>

        {/* Scrollable Modal Body */}
        <div
          style={{
            padding: "20px 24px",
            overflowY: "auto",
            flex: 1,
            background: "#ffffff",
          }}
        >
          {children}
        </div>

        {/* Sticky Modal Footer */}
        {footer && (
          <div
            style={{
              padding: "14px 24px",
              borderTop: "1px solid #e2e8f0",
              background: "#f8fafc",
              flexShrink: 0,
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

function AdminAnalytics() {
  const [activeTab, setActiveTab] = useState("overview");

  // ── Shared Backend Filters (cleared by default = All time) ────────────────
  const [monthRange, setMonthRange] = useState(null);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState("");
  const [selectedZone, setSelectedZone] = useState("");
  const [categories, setCategories] = useState([]);

  // ── Tab 1: Overview & Hotspots ────────────────────────────────────────────
  const [overviewData, setOverviewData] = useState(null);
  const [hotspotList, setHotspotList] = useState([]);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [overviewError, setOverviewError] = useState("");

  // ── Tab 2: AI Query Categorisation (UC024 - Persisted in DB) ──────────────
  const [catResults, setCatResults] = useState([]);
  const [catPersistedCount, setCatPersistedCount] = useState(0);
  const [catUnprocessedCount, setCatUnprocessedCount] = useState(0);
  const [catLoading, setCatLoading] = useState(false);
  const [catRunning, setCatRunning] = useState(false);
  const [catError, setCatError] = useState("");
  const [catTopicFilter, setCatTopicFilter] = useState("");
  const [catTypeFilter, setCatTypeFilter] = useState("");

  // ── Tab 3: Standard Reports & Agentic AI Report Assistant ─────────────────
  const [previewMeta, setPreviewMeta] = useState(null);
  const [previewPayload, setPreviewPayload] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [reportError, setReportError] = useState("");
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiSuggestions, setAiSuggestions] = useState(() =>
    pickRandomPresets(AI_PRESET_POOL, 3),
  );
  const [aiLoading, setAiLoading] = useState(false);
  const [aiPdfLoading, setAiPdfLoading] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiReport, setAiReport] = useState(null);

  const buildFilterQuery = useCallback(
    (type = "monthly", { includeZone = true } = {}) => {
      const params = new URLSearchParams();
      if (type) params.set("type", type);
      if (startDate || endDate) {
        if (startDate) params.set("start_date", startDate);
        if (endDate) params.set("end_date", endDate);
      } else if (monthRange) {
        params.set("months", String(monthRange));
      }
      if (selectedCategoryId) params.set("category_id", selectedCategoryId);
      if (includeZone && selectedZone) params.set("zone", selectedZone);
      return params.toString();
    },
    [monthRange, startDate, endDate, selectedCategoryId, selectedZone],
  );

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE}/complaint-categories/active`, {
      headers: getAuthHeaders(),
    })
      .then((res) => (res.ok ? res.json() : []))
      .then((json) => {
        if (!active) return;
        const list = Array.isArray(json)
          ? json
          : json.data || json.categories || [];
        setCategories(list);
      })
      .catch(() => {
        if (active) setCategories([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const fetchOverview = useCallback(async () => {
    setLoadingOverview(true);
    setOverviewError("");
    try {
      const genQuery = buildFilterQuery("monthly", { includeZone: true });
      const hotQuery = buildFilterQuery(null, { includeZone: false });

      const [genRes, hotRes] = await Promise.all([
        fetch(`${API_BASE}/admin/analytics/generate?${genQuery}`, {
          headers: getAuthHeaders(),
        }),
        fetch(`${API_BASE}/admin/analytics/hotspots?${hotQuery}`, {
          headers: getAuthHeaders(),
        }),
      ]);

      const genJson = await genRes.json().catch(() => ({}));
      const hotJson = await hotRes.json().catch(() => ({}));

      if (!genRes.ok) {
        throw new Error(
          genJson.message || `Failed to load analytics (HTTP ${genRes.status}).`,
        );
      }
      setOverviewData(genJson);
      setHotspotList(
        hotRes.ok && Array.isArray(hotJson.hotspots)
          ? hotJson.hotspots
          : Array.isArray(genJson.hotspots)
            ? genJson.hotspots
            : [],
      );
    } catch (err) {
      setOverviewError(
        err.message ||
        "Unable to load analytics data. Check your admin session and try again.",
      );
    } finally {
      setLoadingOverview(false);
    }
  }, [buildFilterQuery]);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  const fetchPersistedCategorisation = useCallback(async () => {
    setCatLoading(true);
    setCatError("");
    try {
      const res = await fetch(
        `${API_BASE}/admin/chatbot/categorize?mode=persisted`,
        { headers: getAuthHeaders() },
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          json.message || "Failed to load persisted query categories.",
        );
      }
      setCatResults(json.results || []);
      setCatPersistedCount(json.persisted_count ?? 0);
      setCatUnprocessedCount(json.unprocessed_count ?? 0);
    } catch (err) {
      setCatError(
        err.message || "Failed to load persisted query categories.",
      );
    } finally {
      setCatLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === "categorisation") {
      fetchPersistedCategorisation();
    }
  }, [activeTab, fetchPersistedCategorisation]);

  const handleRunCategorisation = async () => {
    setCatRunning(true);
    setCatError("");
    try {
      const res = await fetch(`${API_BASE}/admin/chatbot/categorize`, {
        method: "POST",
        headers: getAuthHeaders(),
      });
      const json = await res.json().catch(() => ({}));
      if (Array.isArray(json.results)) {
        setCatResults(json.results);
        setCatPersistedCount(json.persisted_count ?? 0);
        setCatUnprocessedCount(json.unprocessed_count ?? 0);
      }
      if (!res.ok || json.categorize_failed) {
        throw new Error(
          json.error ||
          json.message ||
          "Categorisation failed. Please try again.",
        );
      }
    } catch (err) {
      setCatError(err.message || "Categorisation failed. Please try again.");
    } finally {
      setCatRunning(false);
    }
  };

  const openReportPreview = async (meta) => {
    setPreviewMeta(meta);
    setPreviewPayload(null);
    setPreviewLoading(true);
    setReportError("");
    try {
      const query = buildFilterQuery(meta.id);
      const res = await fetch(`${API_BASE}/admin/analytics/generate?${query}`, {
        headers: getAuthHeaders(),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.message || "Failed to generate report preview.");
      }
      setPreviewPayload(json);
    } catch (err) {
      setReportError(err.message || "Failed to generate report preview.");
    } finally {
      setPreviewLoading(false);
    }
  };

  const exportReportExcel = async (meta, payload) => {
    if (!payload) return;
    try {
      const dateStamp = new Date().toISOString().slice(0, 10);
      const filename = `PDK_${meta.title.replace(/\s+/g, "_")}_${dateStamp}.xlsx`;
      const buffer = await generateOfficialXlsxBuffer(
        meta,
        payload,
        periodLabel,
      );
      triggerDownloadBlob(
        new Blob([buffer], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
        filename,
      );
    } catch (err) {
      setReportError("Excel export failed. Please try again.");
    }
  };

  const exportReportPdf = async (meta) => {
    setExportingPdf(true);
    setReportError("");
    try {
      const body = {
        format: "pdf",
        type: meta.id,
        download: true,
      };
      if (startDate || endDate) {
        if (startDate) body.start_date = startDate;
        if (endDate) body.end_date = endDate;
      } else if (monthRange) {
        body.months = monthRange;
      }
      if (selectedCategoryId) body.category_id = Number(selectedCategoryId);
      if (selectedZone) body.zone = selectedZone;

      const res = await fetch(`${API_BASE}/admin/analytics/export`, {
        method: "POST",
        headers: getAuthHeaders({
          "Content-Type": "application/json",
          Accept: "application/pdf",
        }),
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.message || "PDF export failed. Please try again.");
      }

      const blob = await res.blob();
      const dateStamp = new Date().toISOString().slice(0, 10);
      triggerDownloadBlob(
        blob,
        `${meta.title.replace(/\s+/g, "_")}_${dateStamp}.pdf`,
      );
    } catch (err) {
      setReportError(err.message || "PDF export failed. Please try again.");
    } finally {
      setExportingPdf(false);
    }
  };

  const handleRunAiReport = async (promptOverride) => {
    const queryText = (promptOverride ?? aiPrompt).trim();
    if (!queryText) return;
    if (promptOverride) setAiPrompt(promptOverride);

    setAiLoading(true);
    setAiError("");
    try {
      const res = await fetch(`${API_BASE}/admin/analytics/ai-report`, {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ prompt: queryText }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.message || "Failed to generate AI report.");
      }
      setAiReport(json);
    } catch (err) {
      setAiError(err.message || "Failed to generate AI report. Please try again.");
    } finally {
      setAiLoading(false);
    }
  };

  const handleDownloadAiPdf = async () => {
    if (!aiReport) return;
    setAiPdfLoading(true);
    setAiError("");
    try {
      const res = await fetch(`${API_BASE}/admin/analytics/ai-report/pdf`, {
        method: "POST",
        headers: getAuthHeaders({
          "Content-Type": "application/json",
          Accept: "application/pdf",
        }),
        body: JSON.stringify({
          prompt: aiReport.prompt,
          report: aiReport,
        }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.message || "Failed to download PDF report.");
      }
      const blob = await res.blob();
      const dateStamp = new Date().toISOString().slice(0, 10);
      triggerDownloadBlob(blob, `PDK_AI_Report_${dateStamp}.pdf`);
    } catch (err) {
      setAiError(err.message || "Failed to download PDF report.");
    } finally {
      setAiPdfLoading(false);
    }
  };

  const resetFilters = () => {
    setMonthRange(null);
    setStartDate("");
    setEndDate("");
    setSelectedCategoryId("");
    setSelectedZone("");
  };

  // ── Derived display values directly from backend response ─────────────────
  const summary = overviewData?.summary || {
    total: 0,
    resolved: 0,
    in_progress: 0,
    pending: 0,
    rejected: 0,
    resolution_rate: 0,
  };

  const hotspots =
    hotspotList.length > 0
      ? hotspotList
      : computeHotspotsFromRows(overviewData?.rows);

  const topHotspot = hotspots.find((h) => h.count > 0) || null;
  const displayedHotspots = hotspots.slice(0, 6);

  const trendData = (overviewData?.monthly_breakdown || []).map((m) => ({
    month: m.month ? m.month.split(" ")[0] : "",
    received: m.received ?? m.count ?? 0,
    resolved: m.resolved ?? 0,
  }));

  const resolutionByCategory = Object.entries(
    overviewData?.resolution_by_category || {},
  )
    .map(([category, stats]) => ({
      category,
      total: stats.total ?? 0,
      resolved: stats.resolved ?? 0,
      rate: stats.rate ?? 0,
    }))
    .sort((a, b) => b.rate - a.rate);

  const nowMs = Date.now();
  const attentionQueue = (overviewData?.rows || [])
    .filter((r) => r.status === "Pending" || r.status === "In Progress")
    .map((r) => {
      const parsed = Date.parse(r.created_at || "");
      const daysOpen = Number.isNaN(parsed)
        ? 0
        : Math.max(0, Math.floor((nowMs - parsed) / (1000 * 60 * 60 * 24)));
      return {
        ...r,
        zone: normalizeZoneName(r.location),
        daysOpen,
      };
    })
    .sort((a, b) => {
      if (b.daysOpen !== a.daysOpen) return b.daysOpen - a.daysOpen;
      if (a.status === "Pending" && b.status !== "Pending") return -1;
      if (b.status === "Pending" && a.status !== "Pending") return 1;
      return 0;
    })
    .slice(0, 5);

  const uniqueCatTopics = [
    ...new Set(catResults.map((r) => r.topic).filter(Boolean)),
  ];
  const filteredCatResults = catResults.filter((r) => {
    if (catTopicFilter && r.topic !== catTopicFilter) return false;
    if (catTypeFilter && r.type !== catTypeFilter) return false;
    return true;
  });

  const periodLabel =
    startDate || endDate
      ? `${startDate || "Start"} to ${endDate || "Today"}`
      : monthRange
        ? `Last ${monthRange} months`
        : "All time";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* 3-Tab Navigation Header */}
      <div
        role="tablist"
        aria-label="Analytics sections"
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 6,
          background: "#ffffff",
          padding: "8px 10px",
          borderRadius: 12,
          border: "1px solid #e2e8f0",
          boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04)",
        }}
      >
        {[
          { key: "overview", label: "Overview & Hotspots" },
          { key: "categorisation", label: "AI Query Categorisation" },
          { key: "reports", label: "Standard & AI Reports" },
        ].map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.key)}
              style={{
                minHeight: 40,
                padding: "8px 18px",
                fontSize: 13,
                fontWeight: isActive ? 700 : 600,
                color: isActive ? "#ffffff" : "#475569",
                background: isActive ? "#12356b" : "transparent",
                border: "none",
                borderRadius: 8,
                cursor: "pointer",
                transition: "background 0.15s, color 0.15s",
                boxShadow: isActive
                  ? "0 2px 6px rgba(18, 53, 107, 0.22)"
                  : "none",
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* =================================================================== */}
      {/* TAB 1: OVERVIEW & HOTSPOTS                                          */}
      {/* =================================================================== */}
      {activeTab === "overview" && (
        <div role="tabpanel" aria-label="Overview and Hotspots">
          {/* Backend Filter Bar */}
          <Card
            style={{
              marginBottom: 16,
              padding: "16px 20px",
              borderRadius: 12,
              border: "1px solid #e2e8f0",
              boxShadow: "0 1px 3px rgba(15, 23, 42, 0.04)",
            }}
          >
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "flex-end",
                justifyContent: "space-between",
                gap: 14,
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "flex-end",
                  gap: 12,
                }}
              >
                <div>
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: "#475569",
                      textTransform: "uppercase",
                      letterSpacing: "0.04em",
                      marginBottom: 6,
                    }}
                  >
                    Timeframe
                  </div>
                  <div
                    style={{
                      display: "inline-flex",
                      background: "#f1f5f9",
                      padding: 3,
                      borderRadius: 8,
                      border: "1px solid #e2e8f0",
                      gap: 2,
                    }}
                  >
                    {[3, 6, 12].map((m) => {
                      const selected = !startDate && !endDate && monthRange === m;
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() => {
                            setStartDate("");
                            setEndDate("");
                            setMonthRange(monthRange === m ? null : m);
                          }}
                          style={{
                            minHeight: 32,
                            padding: "5px 12px",
                            fontSize: 12,
                            fontWeight: 600,
                            borderRadius: 6,
                            cursor: "pointer",
                            border: "none",
                            background: selected ? "#12356b" : "transparent",
                            color: selected ? "#ffffff" : "#334155",
                            transition: "background 0.15s, color 0.15s",
                          }}
                        >
                          {m} Months
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="analytics-start-date"
                    style={{
                      display: "block",
                      fontSize: 11,
                      fontWeight: 700,
                      color: "#475569",
                      textTransform: "uppercase",
                      letterSpacing: "0.04em",
                      marginBottom: 6,
                    }}
                  >
                    From
                  </label>
                  <input
                    id="analytics-start-date"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    style={{
                      minHeight: 38,
                      padding: "5px 11px",
                      fontSize: 12,
                      borderRadius: 8,
                      border: "1px solid #cbd5e1",
                      color: "#0f172a",
                      background: "#f8fafc",
                    }}
                  />
                </div>

                <div>
                  <label
                    htmlFor="analytics-end-date"
                    style={{
                      display: "block",
                      fontSize: 11,
                      fontWeight: 700,
                      color: "#475569",
                      textTransform: "uppercase",
                      letterSpacing: "0.04em",
                      marginBottom: 6,
                    }}
                  >
                    To
                  </label>
                  <input
                    id="analytics-end-date"
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    style={{
                      minHeight: 38,
                      padding: "5px 11px",
                      fontSize: 12,
                      borderRadius: 8,
                      border: "1px solid #cbd5e1",
                      color: "#0f172a",
                      background: "#f8fafc",
                    }}
                  />
                </div>

                <div>
                  <label
                    htmlFor="analytics-category"
                    style={{
                      display: "block",
                      fontSize: 11,
                      fontWeight: 700,
                      color: "#475569",
                      textTransform: "uppercase",
                      letterSpacing: "0.04em",
                      marginBottom: 6,
                    }}
                  >
                    Category
                  </label>
                  <select
                    id="analytics-category"
                    value={selectedCategoryId}
                    onChange={(e) => setSelectedCategoryId(e.target.value)}
                    style={{
                      minHeight: 38,
                      padding: "5px 11px",
                      fontSize: 12,
                      borderRadius: 8,
                      border: "1px solid #cbd5e1",
                      color: "#0f172a",
                      background: "#f8fafc",
                      cursor: "pointer",
                      minWidth: 160,
                    }}
                  >
                    <option value="">All Categories</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="analytics-zone"
                    style={{
                      display: "block",
                      fontSize: 11,
                      fontWeight: 700,
                      color: "#475569",
                      textTransform: "uppercase",
                      letterSpacing: "0.04em",
                      marginBottom: 6,
                    }}
                  >
                    Kulai Zone
                  </label>
                  <select
                    id="analytics-zone"
                    value={selectedZone}
                    onChange={(e) => setSelectedZone(e.target.value)}
                    style={{
                      minHeight: 38,
                      padding: "5px 11px",
                      fontSize: 12,
                      borderRadius: 8,
                      border: "1px solid #cbd5e1",
                      color: "#0f172a",
                      background: "#f8fafc",
                      cursor: "pointer",
                      minWidth: 145,
                    }}
                  >
                    <option value="">All Zones</option>
                    {KULAI_ZONES.map((z) => (
                      <option key={z} value={z}>
                        {z}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <Btn
                small
                onClick={resetFilters}
                style={{
                  minHeight: 38,
                  padding: "0 14px",
                  borderRadius: 8,
                  background: "#ffffff",
                  border: "1px solid #cbd5e1",
                  color: "#334155",
                  fontWeight: 600,
                }}
              >
                Reset Filters
              </Btn>
            </div>
          </Card>

          {overviewError && (
            <div
              role="alert"
              style={{
                background: "#fef2f2",
                border: "1px solid #fecaca",
                borderRadius: 8,
                padding: "12px 16px",
                marginBottom: 16,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
                color: "#991b1b",
                fontSize: 13,
              }}
            >
              <span>{overviewError}</span>
              <Btn small onClick={fetchOverview}>
                Retry
              </Btn>
            </div>
          )}

          {/* 4-Card Elevated KPI Strip */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
              gap: 14,
              marginBottom: 18,
            }}
          >
            {[
              {
                label: "Total Complaints",
                value: loadingOverview ? "..." : summary.total,
                sub: periodLabel,
                accent: "#12356b",
                tint: "#eff6ff",
                valueColor: "#0f172a",
              },
              {
                label: "Resolution Rate",
                value: loadingOverview ? "..." : `${summary.resolution_rate}%`,
                sub: `${summary.resolved} resolved`,
                accent: "#15803d",
                tint: "#f0fdf4",
                valueColor: "#15803d",
              },
              {
                label: "In Progress",
                value: loadingOverview ? "..." : summary.in_progress,
                sub: `${summary.pending} pending review`,
                accent: "#1d4ed8",
                tint: "#eff6ff",
                valueColor: "#1d4ed8",
              },
              {
                label: "Top Hotspot Zone",
                value: loadingOverview
                  ? "..."
                  : topHotspot
                    ? topHotspot.zone
                    : "None",
                sub: topHotspot
                  ? `${topHotspot.count} complaints (${topHotspot.share_pct}%)`
                  : "No zone records in filter",
                accent: "#b91c1c",
                tint: "#fef2f2",
                valueColor: "#b91c1c",
              },
            ].map((cell) => (
              <div
                key={cell.label}
                style={{
                  background: "#ffffff",
                  border: "1px solid #e2e8f0",
                  borderTop: `3px solid ${cell.accent}`,
                  borderRadius: 12,
                  padding: "16px 18px",
                  boxShadow: "0 1px 3px rgba(15, 23, 42, 0.05)",
                }}
              >
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: "#64748b",
                    textTransform: "uppercase",
                    letterSpacing: "0.05em",
                    marginBottom: 8,
                  }}
                >
                  {cell.label}
                </div>
                <div
                  style={{
                    fontSize: 26,
                    fontWeight: 700,
                    color: cell.valueColor,
                    lineHeight: 1.15,
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {cell.value}
                </div>
                <div
                  style={{
                    fontSize: 12,
                    color: "#475569",
                    marginTop: 6,
                    fontWeight: 500,
                  }}
                >
                  {cell.sub}
                </div>
              </div>
            ))}
          </div>

          {/* Row 1: Hotspot Analysis + Resolution Rate by Category */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))",
              gap: 16,
              marginBottom: 16,
            }}
          >
            {/* Hotspot Zone Cards Grid */}
            <Card
              style={{
                borderRadius: 14,
                border: "1px solid #e2e8f0",
                boxShadow: "0 1px 3px rgba(15, 23, 42, 0.05)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 12,
                  marginBottom: 16,
                }}
              >
                <div>
                  <h3
                    style={{
                      margin: 0,
                      fontSize: 16,
                      fontWeight: 700,
                      color: "#0f172a",
                    }}
                  >
                    Complaint Hotspot Analysis by Zone
                  </h3>
                  <p
                    style={{
                      margin: "3px 0 0",
                      fontSize: 12,
                      color: "#64748b",
                    }}
                  >
                    Distribution of complaints across Kulai district zones
                  </p>
                </div>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    color: "#475569",
                    background: "#f1f5f9",
                    padding: "4px 10px",
                    borderRadius: 999,
                    whiteSpace: "nowrap",
                  }}
                >
                  {periodLabel}
                </span>
              </div>

              {loadingOverview ? (
                <div
                  style={{
                    padding: "40px 0",
                    textAlign: "center",
                    color: "#475569",
                    fontSize: 13,
                  }}
                >
                  Loading Kulai zone hotspots...
                </div>
              ) : (
                <>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                      gap: 10,
                      marginBottom: 14,
                    }}
                  >
                    {displayedHotspots.map((z) => {
                      const style =
                        DENSITY_CARD_STYLES[z.density] ||
                        DENSITY_CARD_STYLES.Low;
                      const isSelected = selectedZone === z.zone;
                      return (
                        <button
                          key={z.zone}
                          type="button"
                          onClick={() =>
                            setSelectedZone(isSelected ? "" : z.zone)
                          }
                          style={{
                            textAlign: "left",
                            padding: "12px 14px",
                            borderRadius: 10,
                            background: style.bg,
                            border: isSelected
                              ? "2px solid #12356b"
                              : `1px solid ${style.border}`,
                            boxShadow: isSelected
                              ? "0 0 0 3px rgba(18, 53, 107, 0.14)"
                              : "none",
                            cursor: "pointer",
                            transition:
                              "border-color 0.15s, box-shadow 0.15s, transform 0.12s",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              marginBottom: 8,
                              gap: 6,
                            }}
                          >
                            <span
                              style={{
                                fontSize: 13,
                                fontWeight: 700,
                                color: "#0f172a",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {z.zone}
                            </span>
                            <span
                              style={{
                                fontSize: 10,
                                fontWeight: 700,
                                padding: "2px 7px",
                                borderRadius: 999,
                                background: style.badgeBg,
                                color: style.labelColor,
                                flexShrink: 0,
                              }}
                            >
                              {z.density}
                            </span>
                          </div>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "baseline",
                              justifyContent: "space-between",
                              marginBottom: 6,
                            }}
                          >
                            <span
                              style={{
                                fontSize: 24,
                                fontWeight: 700,
                                color: "#0f172a",
                                lineHeight: 1.1,
                                fontVariantNumeric: "tabular-nums",
                              }}
                            >
                              {z.count}
                            </span>
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 600,
                                color: "#64748b",
                                fontVariantNumeric: "tabular-nums",
                              }}
                            >
                              {z.share_pct}%
                            </span>
                          </div>
                          <div
                            style={{
                              height: 4,
                              borderRadius: 999,
                              background: "rgba(15, 23, 42, 0.08)",
                              overflow: "hidden",
                              marginBottom: 7,
                            }}
                          >
                            <div
                              style={{
                                height: "100%",
                                width: `${Math.min(100, Math.max(z.count > 0 ? 8 : 0, Number(z.share_pct) || 0))}%`,
                                background: style.barColor,
                                borderRadius: 999,
                              }}
                            />
                          </div>
                          <div
                            style={{
                              fontSize: 11,
                              color: "#475569",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {z.count > 0
                              ? `Top: ${z.dominant_category}`
                              : "No complaints"}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Bottom Insight Callout Bar */}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: 10,
                      padding: "11px 14px",
                      borderRadius: 10,
                      background: "#eff6ff",
                      border: "1px solid #bfdbfe",
                      fontSize: 12,
                      color: "#1e3a8a",
                    }}
                  >
                    <span style={{ fontWeight: 500 }}>
                      {topHotspot
                        ? `${topHotspot.zone} accounts for ${topHotspot.share_pct}% of filtered complaints, predominantly under ${topHotspot.dominant_category}.`
                        : "No complaint records found for the selected filter period."}
                    </span>
                    {topHotspot && (
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedZone(
                            selectedZone === topHotspot.zone
                              ? ""
                              : topHotspot.zone,
                          )
                        }
                        style={{
                          background: "#ffffff",
                          border: "1px solid #93c5fd",
                          borderRadius: 6,
                          padding: "4px 10px",
                          fontSize: 11,
                          fontWeight: 700,
                          color: "#12356b",
                          cursor: "pointer",
                        }}
                      >
                        {selectedZone === topHotspot.zone
                          ? "Clear zone filter"
                          : `Filter by ${topHotspot.zone}`}
                      </button>
                    )}
                  </div>
                </>
              )}
            </Card>

            {/* Resolution Rate by Category */}
            <Card
              style={{
                borderRadius: 14,
                border: "1px solid #e2e8f0",
                boxShadow: "0 1px 3px rgba(15, 23, 42, 0.05)",
              }}
            >
              <div style={{ marginBottom: 18 }}>
                <h3
                  style={{
                    margin: 0,
                    fontSize: 16,
                    fontWeight: 700,
                    color: "#0f172a",
                  }}
                >
                  Resolution Rate by Category
                </h3>
                <p
                  style={{
                    margin: "3px 0 0",
                    fontSize: 12,
                    color: "#64748b",
                  }}
                >
                  Percentage of resolved complaints across official categories
                </p>
              </div>
              {loadingOverview ? (
                <div
                  style={{
                    padding: "40px 0",
                    textAlign: "center",
                    color: "#475569",
                    fontSize: 13,
                  }}
                >
                  Loading category resolution rates...
                </div>
              ) : resolutionByCategory.length === 0 ? (
                <div
                  style={{
                    padding: "40px 0",
                    textAlign: "center",
                    color: "#475569",
                    fontSize: 13,
                  }}
                >
                  No category records match the current filters.
                </div>
              ) : (
                <div
                  style={{ display: "flex", flexDirection: "column", gap: 16 }}
                >
                  {resolutionByCategory.map((item) => {
                    const barColor =
                      item.rate >= 70
                        ? "#15803d"
                        : item.rate >= 50
                          ? "#1d4ed8"
                          : "#dc2626";
                    return (
                      <div key={item.category}>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            fontSize: 12,
                            marginBottom: 7,
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                            }}
                          >
                            <span style={{ fontWeight: 600, color: "#0f172a" }}>
                              {item.category}
                            </span>
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 600,
                                color: "#475569",
                                background: "#f1f5f9",
                                padding: "1px 7px",
                                borderRadius: 999,
                                fontVariantNumeric: "tabular-nums",
                              }}
                            >
                              {item.resolved}/{item.total}
                            </span>
                          </div>
                          <span
                            style={{
                              fontWeight: 700,
                              color: barColor,
                              fontVariantNumeric: "tabular-nums",
                            }}
                          >
                            {item.rate}%
                          </span>
                        </div>
                        <div
                          style={{
                            height: 8,
                            background: "#f1f5f9",
                            borderRadius: 999,
                            overflow: "hidden",
                          }}
                        >
                          <div
                            style={{
                              width: `${item.rate}%`,
                              height: "100%",
                              background: barColor,
                              borderRadius: 999,
                              transition: "width 0.3s ease",
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>

          {/* Row 2: Monthly Trend + Priority Queue */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))",
              gap: 16,
            }}
          >
            {/* Grouped Bar Chart: Received vs Resolved */}
            <Card
              style={{
                borderRadius: 14,
                border: "1px solid #e2e8f0",
                boxShadow: "0 1px 3px rgba(15, 23, 42, 0.05)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  flexWrap: "wrap",
                  gap: 12,
                  marginBottom: 14,
                }}
              >
                <div>
                  <h3
                    style={{
                      margin: 0,
                      fontSize: 16,
                      fontWeight: 700,
                      color: "#0f172a",
                    }}
                  >
                    Monthly Complaint Volume and Resolution Trend
                  </h3>
                  <p
                    style={{
                      margin: "3px 0 0",
                      fontSize: 12,
                      color: "#64748b",
                    }}
                  >
                    Comparison of received versus resolved complaints ({periodLabel})
                  </p>
                </div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    fontSize: 11,
                    fontWeight: 600,
                    color: "#475569",
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <span
                      style={{
                        width: 9,
                        height: 9,
                        borderRadius: 2,
                        background: "#12356b",
                        display: "inline-block",
                      }}
                    />
                    Received
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <span
                      style={{
                        width: 9,
                        height: 9,
                        borderRadius: 2,
                        background: "#10b981",
                        display: "inline-block",
                      }}
                    />
                    Resolved
                  </span>
                </div>
              </div>

              {loadingOverview ? (
                <div
                  style={{
                    height: 220,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#475569",
                    fontSize: 13,
                  }}
                >
                  Loading monthly trend...
                </div>
              ) : trendData.length === 0 ||
                trendData.every((d) => d.received === 0) ? (
                <div
                  style={{
                    height: 220,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#475569",
                    fontSize: 13,
                    textAlign: "center",
                  }}
                >
                  No complaint trend data in this period. Try selecting 12
                  Months.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={trendData} barGap={4} barSize={14}>
                    <XAxis
                      dataKey="month"
                      tick={{ fontSize: 11, fill: "#64748b" }}
                      axisLine={{ stroke: "#e2e8f0" }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: "#64748b" }}
                      axisLine={{ stroke: "#e2e8f0" }}
                      tickLine={false}
                      allowDecimals={false}
                      width={28}
                    />
                    <Tooltip
                      contentStyle={{
                        fontSize: 12,
                        borderRadius: 10,
                        border: "1px solid #cbd5e1",
                        boxShadow: "0 4px 12px rgba(15, 23, 42, 0.08)",
                      }}
                    />
                    <Bar
                      dataKey="received"
                      name="Received"
                      fill="#12356b"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="resolved"
                      name="Resolved"
                      fill="#10b981"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </Card>

            {/* Unresolved Complaints Priority Queue */}
            <Card
              style={{
                borderRadius: 14,
                border: "1px solid #e2e8f0",
                boxShadow: "0 1px 3px rgba(15, 23, 42, 0.05)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 12,
                  marginBottom: 14,
                }}
              >
                <div>
                  <h3
                    style={{
                      margin: 0,
                      fontSize: 16,
                      fontWeight: 700,
                      color: "#0f172a",
                    }}
                  >
                    Unresolved Complaints Priority Queue
                  </h3>
                  <p
                    style={{
                      margin: "3px 0 0",
                      fontSize: 12,
                      color: "#64748b",
                    }}
                  >
                    Longest-open pending and in-progress cases requiring review
                  </p>
                </div>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    padding: "3px 10px",
                    borderRadius: 999,
                    background: attentionQueue.length > 0 ? "#fef3c7" : "#dcfce7",
                    color: attentionQueue.length > 0 ? "#b45309" : "#15803d",
                    whiteSpace: "nowrap",
                  }}
                >
                  {attentionQueue.length} open shown
                </span>
              </div>

              {loadingOverview ? (
                <div
                  style={{
                    height: 220,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#475569",
                    fontSize: 13,
                  }}
                >
                  Loading unresolved complaints...
                </div>
              ) : attentionQueue.length === 0 ? (
                <div
                  style={{
                    height: 220,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#15803d",
                    fontSize: 13,
                    textAlign: "center",
                  }}
                >
                  All complaints in this filter period have been resolved.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {attentionQueue.map((item) => {
                    const isPending = item.status === "Pending";
                    return (
                      <div
                        key={item.record_id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 12,
                          padding: "10px 14px",
                          borderRadius: 10,
                          background: "#ffffff",
                          border: "1px solid #e2e8f0",
                          borderLeft: `3px solid ${isPending ? "#d97706" : "#2563eb"}`,
                        }}
                      >
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            title={item.title}
                            style={{
                              fontSize: 12.5,
                              fontWeight: 600,
                              color: "#0f172a",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {item.title}
                          </div>
                          <div
                            style={{
                              fontSize: 11,
                              color: "#64748b",
                              marginTop: 3,
                              display: "flex",
                              alignItems: "center",
                              gap: 6,
                              flexWrap: "wrap",
                            }}
                          >
                            <span
                              style={{
                                fontFamily:
                                  "ui-monospace, SFMono-Regular, Menlo, monospace",
                                color: "#475569",
                              }}
                            >
                              {item.record_id}
                            </span>
                            <span>·</span>
                            <span>{item.zone}</span>
                            <span>·</span>
                            <span>{item.category}</span>
                          </div>
                        </div>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            flexShrink: 0,
                          }}
                        >
                          <StatusBadge status={item.status} />
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              color: item.daysOpen >= 14 ? "#b91c1c" : "#475569",
                              background:
                                item.daysOpen >= 14 ? "#fef2f2" : "#f1f5f9",
                              padding: "2px 8px",
                              borderRadius: 999,
                              fontVariantNumeric: "tabular-nums",
                              minWidth: 58,
                              textAlign: "center",
                            }}
                          >
                            {item.daysOpen === 0
                              ? "Today"
                              : `${item.daysOpen}d open`}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: AI QUERY CATEGORISATION (UC024)                              */}
      {/* =================================================================== */}
      {activeTab === "categorisation" && (
        <div role="tabpanel" aria-label="AI Query Categorisation">
          <Card
            style={{
              borderRadius: 14,
              border: "1px solid #e2e8f0",
              boxShadow: "0 1px 3px rgba(15, 23, 42, 0.05)",
            }}
          >
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
                marginBottom: 18,
              }}
            >
              <div>
                <h2
                  style={{
                    margin: 0,
                    fontSize: 17,
                    fontWeight: 700,
                    color: "#0f172a",
                  }}
                >
                  AI Query Categorisation
                </h2>
                <p
                  style={{ margin: "4px 0 0", fontSize: 12, color: "#64748b" }}
                >
                  Automatically classifies citizen chatbot inquiries by official
                  category, query type, and user intent.
                </p>
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  flexWrap: "wrap",
                }}
              >
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    padding: "6px 12px",
                    borderRadius: 999,
                    background: "#dcfce7",
                    color: "#15803d",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  Persisted: {catPersistedCount}
                </span>
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    padding: "6px 12px",
                    borderRadius: 999,
                    background: "#fef3c7",
                    color: "#b45309",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  Unprocessed: {catUnprocessedCount}
                </span>
                <Btn
                  primary
                  disabled={catRunning}
                  onClick={handleRunCategorisation}
                  style={{
                    minHeight: 40,
                    background: "#12356b",
                    borderRadius: 8,
                    fontWeight: 600,
                    boxShadow: "0 2px 6px rgba(18, 53, 107, 0.22)",
                  }}
                >
                  {catRunning ? "Categorising..." : "Categorise Unprocessed"}
                </Btn>
              </div>
            </div>

            {catError && (
              <div
                role="alert"
                style={{
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  borderRadius: 10,
                  padding: "12px 16px",
                  marginBottom: 16,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                  color: "#991b1b",
                  fontSize: 13,
                }}
              >
                <span>{catError}</span>
                <Btn
                  small
                  onClick={handleRunCategorisation}
                  disabled={catRunning}
                >
                  Retry
                </Btn>
              </div>
            )}

            <div
              style={{
                display: "flex",
                gap: 12,
                flexWrap: "wrap",
                marginBottom: 16,
              }}
            >
              <div>
                <label
                  htmlFor="cat-topic-filter"
                  style={{
                    display: "block",
                    fontSize: 11,
                    fontWeight: 700,
                    color: "#475569",
                    textTransform: "uppercase",
                    letterSpacing: "0.04em",
                    marginBottom: 6,
                  }}
                >
                  Category
                </label>
                <select
                  id="cat-topic-filter"
                  value={catTopicFilter}
                  onChange={(e) => setCatTopicFilter(e.target.value)}
                  style={{
                    minHeight: 38,
                    padding: "5px 11px",
                    fontSize: 12,
                    borderRadius: 8,
                    border: "1px solid #cbd5e1",
                    background: "#f8fafc",
                    color: "#0f172a",
                    cursor: "pointer",
                    minWidth: 160,
                  }}
                >
                  <option value="">All Categories</option>
                  {uniqueCatTopics.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="cat-type-filter"
                  style={{
                    display: "block",
                    fontSize: 11,
                    fontWeight: 700,
                    color: "#475569",
                    textTransform: "uppercase",
                    letterSpacing: "0.04em",
                    marginBottom: 6,
                  }}
                >
                  Query Type
                </label>
                <select
                  id="cat-type-filter"
                  value={catTypeFilter}
                  onChange={(e) => setCatTypeFilter(e.target.value)}
                  style={{
                    minHeight: 38,
                    padding: "5px 11px",
                    fontSize: 12,
                    borderRadius: 8,
                    border: "1px solid #cbd5e1",
                    background: "#f8fafc",
                    color: "#0f172a",
                    cursor: "pointer",
                    minWidth: 145,
                  }}
                >
                  <option value="">All Types</option>
                  {QUERY_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {catLoading ? (
              <div
                style={{
                  padding: "32px 0",
                  textAlign: "center",
                  color: "#475569",
                  fontSize: 13,
                }}
              >
                Loading persisted chatbot queries...
              </div>
            ) : filteredCatResults.length === 0 ? (
              <div
                style={{
                  padding: "32px 0",
                  textAlign: "center",
                  color: "#475569",
                  fontSize: 13,
                }}
              >
                No chatbot queries match the selected filters.
              </div>
            ) : (
              <div
                style={{
                  overflowX: "auto",
                  border: "1px solid #e2e8f0",
                  borderRadius: 10,
                }}
              >
                <table
                  style={{
                    width: "100%",
                    borderCollapse: "collapse",
                    fontSize: 12,
                  }}
                >
                  <thead>
                    <tr
                      style={{
                        background: "#f8fafc",
                        borderBottom: "1px solid #e2e8f0",
                      }}
                    >
                      {[
                        "User Query",
                        "Category",
                        "Type",
                        "Intent",
                        "DB Status",
                        "Time",
                      ].map((h) => (
                        <th
                          key={h}
                          style={{
                            textAlign: "left",
                            padding: "10px 12px",
                            fontSize: 11,
                            fontWeight: 700,
                            color: "#334155",
                            textTransform: "uppercase",
                            letterSpacing: "0.04em",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCatResults.map((row, idx) => (
                      <tr
                        key={row.id || idx}
                        style={{
                          borderBottom:
                            idx < filteredCatResults.length - 1
                              ? "1px solid #f1f5f9"
                              : "none",
                          background: "#ffffff",
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.background = "#f8fafc";
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = "#ffffff";
                        }}
                      >
                        <td
                          style={{
                            padding: "10px 12px",
                            color: "#0f172a",
                            maxWidth: 280,
                          }}
                        >
                          <div style={{ fontWeight: 500 }}>{row.query}</div>
                          <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>
                            {row.user_name}
                          </div>
                        </td>
                        <td
                          style={{
                            padding: "10px 12px",
                            fontWeight: 600,
                            color: "#12356b",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {row.topic}
                        </td>
                        <td style={{ padding: "10px 12px" }}>
                          <QueryTypeBadge type={row.type} />
                        </td>
                        <td style={{ padding: "10px 12px", color: "#334155" }}>
                          {row.intent || "-"}
                        </td>
                        <td style={{ padding: "10px 12px" }}>
                          <span
                            style={{
                              display: "inline-block",
                              padding: "2px 9px",
                              borderRadius: 999,
                              fontSize: 11,
                              fontWeight: 600,
                              background:
                                row.status === "persisted"
                                  ? "#dcfce7"
                                  : "#fef3c7",
                              color:
                                row.status === "persisted"
                                  ? "#15803d"
                                  : "#b45309",
                            }}
                          >
                            {row.status === "persisted"
                              ? "Persisted"
                              : "Unprocessed"}
                          </span>
                        </td>
                        <td
                          style={{
                            padding: "10px 12px",
                            color: "#475569",
                            whiteSpace: "nowrap",
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          {row.time}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: STANDARD & AI REPORTS                                        */}
      {/* =================================================================== */}
      {activeTab === "reports" && (
        <div
          role="tabpanel"
          aria-label="Standard and AI Reports"
          style={{ display: "flex", flexDirection: "column", gap: 16 }}
        >
          <Card
            style={{
              borderRadius: 14,
              border: "1px solid #e2e8f0",
              boxShadow: "0 1px 3px rgba(15, 23, 42, 0.05)",
            }}
          >
            <SectionHeader title="Standard Reports" />
            {reportError && (
              <div
                role="alert"
                style={{
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  borderRadius: 10,
                  padding: "10px 14px",
                  marginBottom: 14,
                  color: "#991b1b",
                  fontSize: 12,
                }}
              >
                {reportError}
              </div>
            )}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
                gap: 14,
              }}
            >
              {STANDARD_REPORTS.map((rep) => (
                <div
                  key={rep.id}
                  style={{
                    border: "1px solid #e2e8f0",
                    borderTop: "3px solid #12356b",
                    borderRadius: 12,
                    padding: 18,
                    background: "#ffffff",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    gap: 14,
                    boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04)",
                  }}
                >
                  <div>
                    <span
                      style={{
                        display: "inline-block",
                        fontSize: 10,
                        fontWeight: 700,
                        letterSpacing: "0.05em",
                        textTransform: "uppercase",
                        padding: "2px 8px",
                        borderRadius: 999,
                        background: "#eff6ff",
                        color: "#12356b",
                        marginBottom: 8,
                      }}
                    >
                      {rep.tag}
                    </span>
                    <div
                      style={{
                        fontSize: 15,
                        fontWeight: 700,
                        color: "#0f172a",
                      }}
                    >
                      {rep.title}
                    </div>
                    <p
                      style={{
                        margin: "6px 0 0",
                        fontSize: 12,
                        color: "#475569",
                        lineHeight: 1.5,
                      }}
                    >
                      {rep.desc}
                    </p>
                  </div>
                  <Btn
                    primary
                    small
                    onClick={() => openReportPreview(rep)}
                    style={{
                      minHeight: 40,
                      background: "#12356b",
                      borderRadius: 8,
                      fontWeight: 600,
                      boxShadow: "0 2px 6px rgba(18, 53, 107, 0.2)",
                    }}
                  >
                    Preview & Export
                  </Btn>
                </div>
              ))}
            </div>
          </Card>

          {/* Agentic AI Report Assistant */}
          <Card
            style={{
              borderRadius: 14,
              border: "1px solid #e2e8f0",
              boxShadow: "0 1px 3px rgba(15, 23, 42, 0.05)",
            }}
          >
            <SectionHeader
              title="Agentic AI Report Assistant"
              right={
                <Btn
                  small
                  disabled={aiLoading}
                  onClick={() =>
                    setAiSuggestions(pickRandomPresets(AI_PRESET_POOL, 3))
                  }
                  style={{
                    minHeight: 34,
                    borderRadius: 8,
                    background: "#ffffff",
                    border: "1px solid #cbd5e1",
                    color: "#334155",
                    fontWeight: 600,
                  }}
                >
                  Shuffle Suggestions
                </Btn>
              }
            />
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 8,
                marginBottom: 14,
              }}
            >
              {aiSuggestions.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  disabled={aiLoading}
                  onClick={() => handleRunAiReport(preset.prompt)}
                  style={{
                    minHeight: 36,
                    padding: "6px 14px",
                    fontSize: 12,
                    fontWeight: 600,
                    borderRadius: 999,
                    border: "1px solid #cbd5e1",
                    background: "#f8fafc",
                    color: "#1e293b",
                    cursor: aiLoading ? "not-allowed" : "pointer",
                  }}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleRunAiReport();
              }}
              style={{
                display: "flex",
                gap: 10,
                flexWrap: "wrap",
                marginBottom: 14,
              }}
            >
              <label
                htmlFor="ai-report-prompt"
                style={{
                  position: "absolute",
                  width: 1,
                  height: 1,
                  overflow: "hidden",
                }}
              >
                Natural language report request
              </label>
              <input
                id="ai-report-prompt"
                type="text"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="e.g. Cleanliness complaints and hotspots for the last 3 months in PDF"
                style={{
                  flex: 1,
                  minWidth: 260,
                  minHeight: 44,
                  padding: "8px 14px",
                  borderRadius: 8,
                  border: "1px solid #cbd5e1",
                  background: "#f8fafc",
                  fontSize: 13,
                  color: "#0f172a",
                }}
              />
              <Btn
                type="submit"
                primary
                disabled={aiLoading || !aiPrompt.trim()}
                style={{
                  minHeight: 44,
                  background: "#12356b",
                  borderRadius: 8,
                  fontWeight: 600,
                  padding: "0 20px",
                  boxShadow: "0 2px 6px rgba(18, 53, 107, 0.22)",
                }}
              >
                {aiLoading ? "Generating..." : "Generate AI Report"}
              </Btn>
            </form>

            {aiError && (
              <div
                role="alert"
                style={{
                  marginBottom: 14,
                  padding: "12px 14px",
                  borderRadius: 10,
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  color: "#991b1b",
                  fontSize: 12,
                }}
              >
                {aiError}
              </div>
            )}

            {aiReport && (
              <div
                style={{
                  border: "1px solid #cbd5e1",
                  borderTop: "3px solid #12356b",
                  borderRadius: 12,
                  padding: 20,
                  background: "#ffffff",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    flexWrap: "wrap",
                    gap: 12,
                    paddingBottom: 14,
                    borderBottom: "1px solid #e2e8f0",
                    marginBottom: 14,
                  }}
                >
                  <div>
                    <h3
                      style={{
                        margin: 0,
                        fontSize: 16,
                        fontWeight: 700,
                        color: "#0f172a",
                      }}
                    >
                      {aiReport.title}
                    </h3>
                    <div
                      style={{ fontSize: 11, color: "#64748b", marginTop: 4 }}
                    >
                      Generated: {aiReport.generated_at}
                    </div>
                  </div>
                  <Btn
                    primary
                    disabled={aiPdfLoading}
                    onClick={handleDownloadAiPdf}
                    style={{
                      minHeight: 40,
                      background: "#12356b",
                      borderRadius: 8,
                      fontWeight: 600,
                      boxShadow: "0 2px 6px rgba(18, 53, 107, 0.22)",
                    }}
                  >
                    {aiPdfLoading ? "Preparing PDF..." : "Download Official PDF"}
                  </Btn>
                </div>

                {Array.isArray(aiReport.tools_executed) &&
                  aiReport.tools_executed.length > 0 && (
                    <div style={{ marginBottom: 14 }}>
                      <div
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          color: "#4b5563",
                          marginBottom: 6,
                        }}
                      >
                        Tools Executed
                      </div>
                      <div
                        style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
                      >
                        {aiReport.tools_executed.map((t, idx) => (
                          <span
                            key={`${t.tool}-${idx}`}
                            style={{
                              fontSize: 11,
                              fontWeight: 600,
                              padding: "4px 9px",
                              borderRadius: 5,
                              background: "#eff6ff",
                              color: "#1e40af",
                              border: "1px solid #bfdbfe",
                            }}
                          >
                            {t.tool}
                            {t.args && Object.keys(t.args).length > 0
                              ? ` (${Object.entries(t.args)
                                  .map(([k, v]) => `${k}=${v}`)
                                  .join(", ")})`
                              : ""}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                {aiReport.executive_summary && (
                  <p
                    style={{
                      fontSize: 13,
                      color: "#1f2937",
                      lineHeight: 1.55,
                      margin: "0 0 14px",
                    }}
                  >
                    {aiReport.executive_summary}
                  </p>
                )}

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                    gap: 16,
                  }}
                >
                  <div
                    style={{
                      background: "#f8fafc",
                      padding: 14,
                      borderRadius: 8,
                      border: "1px solid #e5e7eb",
                    }}
                  >
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: "#111827",
                        marginBottom: 8,
                      }}
                    >
                      Key Findings
                    </div>
                    <ul
                      style={{
                        margin: 0,
                        paddingLeft: 18,
                        fontSize: 12,
                        color: "#374151",
                        lineHeight: 1.6,
                      }}
                    >
                      {(aiReport.key_findings || []).map((f, i) => (
                        <li key={i}>{f}</li>
                      ))}
                    </ul>
                  </div>

                  <div
                    style={{
                      background: "#f8fafc",
                      padding: 14,
                      borderRadius: 8,
                      border: "1px solid #e5e7eb",
                    }}
                  >
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: "#111827",
                        marginBottom: 8,
                      }}
                    >
                      Recommended Actions
                    </div>
                    <ul
                      style={{
                        margin: 0,
                        paddingLeft: 18,
                        fontSize: 12,
                        color: "#374151",
                        lineHeight: 1.6,
                      }}
                    >
                      {(aiReport.recommended_actions || []).map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Standard Report Preview Modal */}
      <Modal
        open={Boolean(previewMeta)}
        onClose={() => {
          setPreviewMeta(null);
          setPreviewPayload(null);
        }}
        title={previewMeta?.title || "Report Preview"}
        subtitle={previewMeta?.desc}
        tag={previewMeta?.tag ? `${previewMeta.tag} Report` : "Official Report"}
        footer={
          !previewLoading && previewPayload ? (
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 12,
              }}
            >
              <div
                style={{
                  fontSize: 12,
                  color: "#475569",
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <span
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: "50%",
                    background: "#15803d",
                    display: "inline-block",
                  }}
                />
                <span>Official Kulai District Office format</span>
              </div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <Btn
                  onClick={() => exportReportExcel(previewMeta, previewPayload)}
                  style={{
                    minHeight: 40,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                    background: "#ffffff",
                    border: "1px solid #cbd5e1",
                    color: "#0f172a",
                    fontWeight: 600,
                    padding: "0 16px",
                  }}
                >
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 16 16"
                    fill="none"
                    aria-hidden="true"
                  >
                    <rect
                      x="2"
                      y="2"
                      width="12"
                      height="12"
                      rx="2"
                      stroke="#15803d"
                      strokeWidth="1.4"
                    />
                    <path
                      d="M2 6h12M6 6v8"
                      stroke="#15803d"
                      strokeWidth="1.4"
                    />
                  </svg>
                  Export Official Excel (.xlsx)
                </Btn>
                <Btn
                  primary
                  disabled={exportingPdf}
                  onClick={() => exportReportPdf(previewMeta)}
                  style={{
                    minHeight: 40,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                    background: "#12356b",
                    color: "#ffffff",
                    fontWeight: 600,
                    padding: "0 18px",
                    boxShadow: "0 2px 6px rgba(18, 53, 107, 0.28)",
                  }}
                >
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 16 16"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M8 2.5v7.5m0 0l-2.75-2.75M8 10l2.75-2.75M3 12.5h10"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  {exportingPdf ? "Exporting PDF..." : "Download Official PDF"}
                </Btn>
              </div>
            </div>
          ) : null
        }
      >
        {previewLoading ? (
          <div
            style={{
              padding: "44px 16px",
              textAlign: "center",
              color: "#475569",
              fontSize: 13,
            }}
          >
            Compiling filtered dataset from server...
          </div>
        ) : !previewPayload ? (
          <div
            style={{
              padding: "28px 16px",
              textAlign: "center",
              color: "#991b1b",
              background: "#fef2f2",
              border: "1px solid #fecaca",
              borderRadius: 10,
              fontSize: 13,
            }}
          >
            Unable to load report data.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            {previewPayload.summary && (
              <>
                {/* Section 1: KPI Strip */}
                <div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      marginBottom: 10,
                    }}
                  >
                    <span
                      style={{
                        width: 3,
                        height: 14,
                        borderRadius: 2,
                        background: "#12356b",
                      }}
                    />
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: "#0f172a",
                        letterSpacing: "0.03em",
                        textTransform: "uppercase",
                      }}
                    >
                      Complaint Key Performance Indicators
                    </span>
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fit, minmax(140px, 1fr))",
                      gap: 10,
                    }}
                  >
                    {[
                      {
                        label: "Total Complaints",
                        value: previewPayload.summary.total,
                        accent: "#12356b",
                        bg: "#f8fafc",
                      },
                      {
                        label: "Resolved",
                        value: previewPayload.summary.resolved,
                        accent: "#15803d",
                        bg: "#f0fdf4",
                      },
                      {
                        label: "In Progress",
                        value: previewPayload.summary.in_progress,
                        accent: "#b45309",
                        bg: "#fffbeb",
                      },
                      {
                        label: "Resolution Rate",
                        value: `${previewPayload.summary.resolution_rate}%`,
                        accent: "#1d4ed8",
                        bg: "#eff6ff",
                      },
                    ].map((s) => (
                      <div
                        key={s.label}
                        style={{
                          background: s.bg,
                          border: "1px solid #e2e8f0",
                          borderTop: `3px solid ${s.accent}`,
                          borderRadius: 10,
                          padding: "12px 14px",
                        }}
                      >
                        <div
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            color: "#475569",
                            marginBottom: 4,
                          }}
                        >
                          {s.label}
                        </div>
                        <div
                          style={{
                            fontSize: 22,
                            fontWeight: 700,
                            color: s.accent,
                            fontVariantNumeric: "tabular-nums",
                            lineHeight: 1.15,
                          }}
                        >
                          {s.value}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Section 2: Top Hotspots */}
                {Array.isArray(previewPayload.hotspots) &&
                  previewPayload.hotspots.some((h) => h.count > 0) && (
                    <div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          marginBottom: 10,
                        }}
                      >
                        <span
                          style={{
                            width: 3,
                            height: 14,
                            borderRadius: 2,
                            background: "#c49a2c",
                          }}
                        />
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            color: "#0f172a",
                            letterSpacing: "0.03em",
                            textTransform: "uppercase",
                          }}
                        >
                          Top Kulai Hotspot Zones
                        </span>
                      </div>
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns:
                            "repeat(auto-fit, minmax(190px, 1fr))",
                          gap: 10,
                        }}
                      >
                        {previewPayload.hotspots
                          .filter((h) => h.count > 0)
                          .slice(0, 3)
                          .map((z) => {
                            const isTop = z.rank === 1;
                            return (
                              <div
                                key={z.zone}
                                style={{
                                  padding: "12px 14px",
                                  borderRadius: 10,
                                  border: isTop
                                    ? "1px solid #bfdbfe"
                                    : "1px solid #e2e8f0",
                                  background: isTop ? "#f8fbff" : "#ffffff",
                                }}
                              >
                                <div
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: 8,
                                    marginBottom: 6,
                                  }}
                                >
                                  <div
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: 6,
                                      minWidth: 0,
                                    }}
                                  >
                                    <span
                                      style={{
                                        fontSize: 10,
                                        fontWeight: 700,
                                        padding: "2px 6px",
                                        borderRadius: 5,
                                        background: isTop
                                          ? "#12356b"
                                          : "#e2e8f0",
                                        color: isTop ? "#ffffff" : "#334155",
                                      }}
                                    >
                                      #{z.rank}
                                    </span>
                                    <span
                                      style={{
                                        fontSize: 13,
                                        fontWeight: 700,
                                        color: "#0f172a",
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                        whiteSpace: "nowrap",
                                      }}
                                    >
                                      {z.zone}
                                    </span>
                                  </div>
                                  <span
                                    style={{
                                      fontSize: 12,
                                      fontWeight: 700,
                                      color: "#12356b",
                                      fontVariantNumeric: "tabular-nums",
                                      flexShrink: 0,
                                    }}
                                  >
                                    {z.count} cases
                                  </span>
                                </div>
                                <div
                                  style={{
                                    height: 5,
                                    borderRadius: 999,
                                    background: "#e2e8f0",
                                    overflow: "hidden",
                                    marginBottom: 6,
                                  }}
                                >
                                  <div
                                    style={{
                                      height: "100%",
                                      width: `${Math.min(100, Math.max(6, Number(z.share_pct) || 0))}%`,
                                      background: isTop ? "#12356b" : "#3b82f6",
                                      borderRadius: 999,
                                    }}
                                  />
                                </div>
                                <div
                                  style={{
                                    fontSize: 11,
                                    color: "#475569",
                                    display: "flex",
                                    justifyContent: "space-between",
                                    gap: 6,
                                  }}
                                >
                                  <span>{z.dominant_category}</span>
                                  <span
                                    style={{
                                      fontWeight: 600,
                                      fontVariantNumeric: "tabular-nums",
                                    }}
                                  >
                                    {z.share_pct}%
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    </div>
                  )}

                {/* Section 3: Recent Records Table */}
                {Array.isArray(previewPayload.rows) &&
                  previewPayload.rows.length > 0 && (
                    <div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                          marginBottom: 10,
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                          }}
                        >
                          <span
                            style={{
                              width: 3,
                              height: 14,
                              borderRadius: 2,
                              background: "#12356b",
                            }}
                          />
                          <span
                            style={{
                              fontSize: 12,
                              fontWeight: 700,
                              color: "#0f172a",
                              letterSpacing: "0.03em",
                              textTransform: "uppercase",
                            }}
                          >
                            Recent Complaint Records
                          </span>
                        </div>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            color: "#475569",
                            background: "#f1f5f9",
                            padding: "2px 8px",
                            borderRadius: 999,
                          }}
                        >
                          Showing {Math.min(5, previewPayload.rows.length)} of{" "}
                          {previewPayload.rows.length}
                        </span>
                      </div>
                      <div
                        style={{
                          overflowX: "auto",
                          border: "1px solid #e2e8f0",
                          borderRadius: 10,
                        }}
                      >
                        <table
                          style={{
                            width: "100%",
                            borderCollapse: "collapse",
                            fontSize: 12,
                          }}
                        >
                          <thead>
                            <tr
                              style={{
                                background: "#f8fafc",
                                borderBottom: "1px solid #e2e8f0",
                              }}
                            >
                              {[
                                "Record ID",
                                "Title",
                                "Category",
                                "Zone",
                                "Status",
                              ].map((h) => (
                                <th
                                  key={h}
                                  style={{
                                    textAlign: "left",
                                    padding: "9px 12px",
                                    fontSize: 11,
                                    fontWeight: 700,
                                    color: "#334155",
                                    textTransform: "uppercase",
                                    letterSpacing: "0.04em",
                                    whiteSpace: "nowrap",
                                  }}
                                >
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {previewPayload.rows.slice(0, 5).map((r, idx) => (
                              <tr
                                key={r.record_id}
                                style={{
                                  borderBottom:
                                    idx <
                                    Math.min(5, previewPayload.rows.length) - 1
                                      ? "1px solid #f1f5f9"
                                      : "none",
                                  background: "#ffffff",
                                }}
                                onMouseEnter={(e) => {
                                  e.currentTarget.style.background = "#f8fafc";
                                }}
                                onMouseLeave={(e) => {
                                  e.currentTarget.style.background = "#ffffff";
                                }}
                              >
                                <td
                                  style={{
                                    padding: "10px 12px",
                                    whiteSpace: "nowrap",
                                    fontFamily:
                                      "ui-monospace, SFMono-Regular, Menlo, monospace",
                                    fontSize: 11,
                                    color: "#475569",
                                  }}
                                >
                                  {r.record_id}
                                </td>
                                <td
                                  title={r.title}
                                  style={{
                                    padding: "10px 12px",
                                    maxWidth: 210,
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                    whiteSpace: "nowrap",
                                    color: "#0f172a",
                                    fontWeight: 500,
                                  }}
                                >
                                  {r.title}
                                </td>
                                <td
                                  style={{
                                    padding: "10px 12px",
                                    color: "#334155",
                                    whiteSpace: "nowrap",
                                  }}
                                >
                                  {r.category}
                                </td>
                                <td
                                  style={{
                                    padding: "10px 12px",
                                    color: "#334155",
                                    whiteSpace: "nowrap",
                                  }}
                                >
                                  {r.zone || r.location}
                                </td>
                                <td
                                  style={{
                                    padding: "10px 12px",
                                    whiteSpace: "nowrap",
                                  }}
                                >
                                  <StatusBadge status={r.status} />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
              </>
            )}

            {previewPayload.chatbot && (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      marginBottom: 10,
                    }}
                  >
                    <span
                      style={{
                        width: 3,
                        height: 14,
                        borderRadius: 2,
                        background: "#12356b",
                      }}
                    />
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: "#0f172a",
                        letterSpacing: "0.03em",
                        textTransform: "uppercase",
                      }}
                    >
                      Chatbot Interaction Summary
                    </span>
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fit, minmax(140px, 1fr))",
                      gap: 10,
                    }}
                  >
                    {[
                      {
                        label: "Conversations",
                        value: previewPayload.chatbot.total_conversations,
                        accent: "#12356b",
                        bg: "#f8fafc",
                      },
                      {
                        label: "Messages",
                        value: previewPayload.chatbot.total_messages,
                        accent: "#1d4ed8",
                        bg: "#eff6ff",
                      },
                      {
                        label: "Open Sessions",
                        value: previewPayload.chatbot.stats?.open ?? 0,
                        accent: "#b45309",
                        bg: "#fffbeb",
                      },
                      {
                        label: "Closed Sessions",
                        value: previewPayload.chatbot.stats?.closed ?? 0,
                        accent: "#15803d",
                        bg: "#f0fdf4",
                      },
                    ].map((s) => (
                      <div
                        key={s.label}
                        style={{
                          background: s.bg,
                          border: "1px solid #e2e8f0",
                          borderTop: `3px solid ${s.accent}`,
                          borderRadius: 10,
                          padding: "12px 14px",
                        }}
                      >
                        <div
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            color: "#475569",
                            marginBottom: 4,
                          }}
                        >
                          {s.label}
                        </div>
                        <div
                          style={{
                            fontSize: 22,
                            fontWeight: 700,
                            color: s.accent,
                            fontVariantNumeric: "tabular-nums",
                            lineHeight: 1.15,
                          }}
                        >
                          {s.value}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {(previewPayload.chatbot.common_questions || []).length > 0 && (
                  <div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        marginBottom: 10,
                      }}
                    >
                      <span
                        style={{
                          width: 3,
                          height: 14,
                          borderRadius: 2,
                          background: "#c49a2c",
                        }}
                      />
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 700,
                          color: "#0f172a",
                          letterSpacing: "0.03em",
                          textTransform: "uppercase",
                        }}
                      >
                        Persisted AI Query Topics
                      </span>
                    </div>
                    <div
                      style={{
                        overflowX: "auto",
                        border: "1px solid #e2e8f0",
                        borderRadius: 10,
                      }}
                    >
                      <table
                        style={{
                          width: "100%",
                          borderCollapse: "collapse",
                          fontSize: 12,
                        }}
                      >
                        <thead>
                          <tr
                            style={{
                              background: "#f8fafc",
                              borderBottom: "1px solid #e2e8f0",
                            }}
                          >
                            {[
                              "Topic",
                              "Queries",
                              "Share",
                              "Sample Inquiry",
                            ].map((h) => (
                              <th
                                key={h}
                                style={{
                                  textAlign: "left",
                                  padding: "9px 12px",
                                  fontSize: 11,
                                  fontWeight: 700,
                                  color: "#334155",
                                  textTransform: "uppercase",
                                  letterSpacing: "0.04em",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {previewPayload.chatbot.common_questions
                            .slice(0, 6)
                            .map((t, idx, arr) => (
                              <tr
                                key={t.topic}
                                style={{
                                  borderBottom:
                                    idx < arr.length - 1
                                      ? "1px solid #f1f5f9"
                                      : "none",
                                  background: "#ffffff",
                                }}
                                onMouseEnter={(e) => {
                                  e.currentTarget.style.background = "#f8fafc";
                                }}
                                onMouseLeave={(e) => {
                                  e.currentTarget.style.background = "#ffffff";
                                }}
                              >
                                <td
                                  style={{
                                    padding: "10px 12px",
                                    fontWeight: 600,
                                    color: "#0f172a",
                                    whiteSpace: "nowrap",
                                  }}
                                >
                                  {t.topic}
                                </td>
                                <td
                                  style={{
                                    padding: "10px 12px",
                                    fontVariantNumeric: "tabular-nums",
                                    color: "#334155",
                                  }}
                                >
                                  {t.count}
                                </td>
                                <td
                                  style={{
                                    padding: "10px 12px",
                                    fontVariantNumeric: "tabular-nums",
                                    fontWeight: 600,
                                    color: "#12356b",
                                  }}
                                >
                                  {t.pct}
                                </td>
                                <td
                                  title={(t.messages || [])[0] || "-"}
                                  style={{
                                    padding: "10px 12px",
                                    color: "#475569",
                                    maxWidth: 260,
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                    whiteSpace: "nowrap",
                                  }}
                                >
                                  {(t.messages || [])[0] || "-"}
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

export default AdminAnalytics;
