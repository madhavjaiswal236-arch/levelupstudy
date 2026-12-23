import jsPDF from "jspdf";
import { BacklogPlan } from "@/lib/backlog/types";
import { Todo } from "@/context/AppContext";
import { getLocalDateString } from "@/lib/utils";

/**
 * Normalizes typography and strips unsupported non-Latin1/emoji glyphs that
 * corrupt jsPDF's built-in Helvetica WinAnsi font tables (FORT-025).
 */
export function sanitizePdfText(input: string): string {
  return String(input || "")
    .replace(/[\u2014\u2013\u2212]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/\u2022/g, "*")
    .replace(/\u03B1/g, "alpha")
    .replace(/\u03B2/g, "beta")
    .replace(/\u03B3/g, "gamma")
    .replace(/\u03B4/g, "delta")
    .replace(/\u0394/g, "Delta")
    .replace(/\u03B8/g, "theta")
    .replace(/\u03BB/g, "lambda")
    .replace(/\u03BC/g, "mu")
    .replace(/\u03C0/g, "pi")
    .replace(/\u03C3/g, "sigma")
    .replace(/\u03C9/g, "omega")
    .replace(/\u03A9/g, "Ohm")
    .replace(/\u00B0/g, " deg")
    .replace(/\u00B1/g, "+/-")
    .replace(/\u00D7/g, "x")
    .replace(/\u00F7/g, "/")
    .replace(/\u2264/g, "<=")
    .replace(/\u2265/g, ">=")
    .replace(/\u2260/g, "!=")
    .replace(/\u2192/g, "->")
    .replace(/\u2190/g, "<-")
    .replace(/\u221A/g, "sqrt")
    .replace(/\u00B2/g, "^2")
    .replace(/\u00B3/g, "^3")
    .replace(/\u221E/g, "inf")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function exportRoadmapToPdf(
  plan: BacklogPlan,
  playerName: string = "Student",
  todos: Todo[] = []
) {
  const safePlayerName = sanitizePdfText(playerName) || "Student";
  const todayLocalStr = getLocalDateString();

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginLeft = 12;
  const marginRight = 12;
  const contentWidth = pageWidth - marginLeft - marginRight;
  const bottomMarginLimit = pageHeight - 15;

  let y = 14;

  const renderMiniPageHeader = () => {
    doc.setFillColor(15, 23, 42); // slate-900
    doc.rect(0, 0, pageWidth, 8, "F");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    doc.text("TRACKER 360 - DAY-BY-DAY ROADMAP CHECKLIST", marginLeft, 5.5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(`Student: ${safePlayerName}`, pageWidth - marginRight, 5.5, { align: "right" });

    y = 14;
  };

  const checkPageBreak = (neededHeight: number) => {
    if (y + neededHeight > bottomMarginLimit) {
      doc.addPage();
      renderMiniPageHeader();
      return true;
    }
    return false;
  };

  // --- HEADER BANNER ---
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, pageWidth, 32, "F");

  // Accent Line
  doc.setFillColor(245, 158, 11); // amber-500
  doc.rect(0, 31, pageWidth, 1.5, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(255, 255, 255);
  doc.text("TRACKER 360", marginLeft, 13);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(245, 158, 11);
  doc.text("FULL DAY-WISE STUDY ROADMAP & CHECKLIST", marginLeft, 19);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  doc.text(`Student Name: ${safePlayerName}   |   Generated: ${todayLocalStr}`, marginLeft, 25);

  doc.text(
    `Target Exam Date: ${sanitizePdfText(plan.settings.deadlineDate || "N/A")}`,
    pageWidth - marginRight,
    13,
    { align: "right" }
  );
  doc.text(
    `Total Workload: ${plan.metrics.totalWorkloadHours} Hrs (${plan.metrics.totalLectures} Lectures)`,
    pageWidth - marginRight,
    19,
    { align: "right" }
  );
  doc.text(
    `Daily Pace: ~${+(plan.settings.targetDailyMinutes / 60).toFixed(1)}h / day   |   Health: ${sanitizePdfText(plan.metrics.feasibilityStatus)}`,
    pageWidth - marginRight,
    25,
    { align: "right" }
  );

  y = 38;

  // --- ENROLLED CURRICULUM SUMMARY SECTION ---
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(marginLeft, y, contentWidth, 24, 2, 2, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text("ENROLLED CURRICULUM OVERVIEW", marginLeft + 4, y + 6);

  let subX = marginLeft + 4;
  const subY = y + 13;

  plan.subjects.forEach((sub) => {
    const totalLecs = sub.chapters.reduce(
      (acc, c) => acc + (c.selectedLectures?.length ?? c.lecturesRemaining),
      0
    );
    const totalHours = +(
      sub.chapters.reduce(
        (acc, c) =>
          acc +
          (c.selectedLectures?.length ?? c.lecturesRemaining) * (c.lectureDurationMinutes || 120),
        0
      ) / 60
    ).toFixed(1);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    if (sub.name === "Physics") doc.setTextColor(6, 182, 212);
    else if (sub.name === "Chemistry") doc.setTextColor(168, 85, 247);
    else doc.setTextColor(245, 158, 11);

    doc.text(`${sanitizePdfText(sub.name).toUpperCase()}:`, subX, subY);

    doc.setFont("helvetica", "normal");
    doc.setTextColor(51, 65, 85);
    doc.text(`${sub.chapters.length} Chaps | ${totalLecs} Lecs | ${totalHours}h`, subX + 22, subY);

    subX += 60;
  });

  y += 29;

  // --- SECTION HEADER FOR DAY-WISE ROADMAP ---
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text("DAY-BY-DAY COMPLETE SCHEDULE & CHECKLIST", marginLeft, y);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    "Check off boxes [  ] as you complete each task offline or in-app.",
    marginLeft + 95,
    y
  );

  y += 4;

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.4);
  doc.line(marginLeft, y, pageWidth - marginRight, y);

  y += 5;

  const roadmapDays = plan.roadmap || [];

  if (roadmapDays.length === 0) {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(9);
    doc.setTextColor(148, 163, 184);
    doc.text("No scheduled days found in this roadmap.", marginLeft, y + 5);
    y += 10;
  }

  const renderDayHeaderBar = (
    dayIndex: number,
    date: string,
    dayType: string,
    totalMinutes: number,
    isToday: boolean,
    continued: boolean
  ) => {
    doc.setFillColor(isToday ? 245 : 241, isToday ? 158 : 245, isToday ? 11 : 249);
    doc.setDrawColor(isToday ? 245 : 226, isToday ? 158 : 232, isToday ? 11 : 240);
    doc.setLineWidth(isToday ? 0.35 : 0.2);
    doc.rect(marginLeft, y, contentWidth, 7, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(continued ? `DAY ${dayIndex} (cont.)` : `DAY ${dayIndex}`, marginLeft + 3, y + 5);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`Date: ${sanitizePdfText(date)}`, marginLeft + 30, y + 5);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    if (dayType === "TEST") doc.setTextColor(225, 29, 72);
    else if (dayType === "REVISION") doc.setTextColor(147, 51, 234);
    else doc.setTextColor(13, 148, 136);

    doc.text(`[${sanitizePdfText(dayType)}]`, marginLeft + 65, y + 5);

    const estHoursStr = `${Math.floor(totalMinutes / 60)}h ${totalMinutes % 60}m`;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(`Estimated: ${estHoursStr}`, pageWidth - marginRight - 3, y + 5, {
      align: "right",
    });

    y += 7;
  };

  // --- ITERATE THROUGH EVERY SINGLE DAY WITH INTRA-DAY PAGINATION (FORT-025) ---
  roadmapDays.forEach((day) => {
    const taskRowHeight = 6.5;
    const minDayStartHeight = 7 + taskRowHeight + 4;
    checkPageBreak(minDayStartHeight);

    const isToday = day.date === todayLocalStr;
    renderDayHeaderBar(day.dayIndex, day.date, day.dayType, day.totalMinutes, isToday, false);

    if (day.tasks.length === 0) {
      doc.setFillColor(isToday ? 254 : 255, isToday ? 243 : 255, isToday ? 199 : 255);
      doc.setDrawColor(isToday ? 245 : 226, isToday ? 158 : 232, isToday ? 11 : 240);
      doc.rect(marginLeft, y, contentWidth, taskRowHeight + 2, "FD");

      doc.setFont("helvetica", "italic");
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      doc.text("Buffer / Rest Day - No scheduled lectures", marginLeft + 6, y + 5);
      y += taskRowHeight + 5.5;
      return;
    }

    day.tasks.forEach((t) => {
      // Paginate cleanly inside long days so rows never clip off the bottom of the page
      if (y + taskRowHeight + 2 > bottomMarginLimit) {
        doc.addPage();
        renderMiniPageHeader();
        renderDayHeaderBar(day.dayIndex, day.date, day.dayType, day.totalMinutes, isToday, true);
      }

      // Row container strip
      doc.setFillColor(isToday ? 254 : 255, isToday ? 243 : 255, isToday ? 199 : 255);
      doc.setDrawColor(isToday ? 245 : 226, isToday ? 158 : 232, isToday ? 11 : 240);
      doc.setLineWidth(0.15);
      doc.rect(marginLeft, y, contentWidth, taskRowHeight, "FD");

      const matchingTodo = todos.find(
        (todo) =>
          todo.isBacklogTask &&
          (todo.id === t.id ||
            (todo.backlogChapterId === t.chapterId &&
              todo.backlogTaskType === t.type &&
              (t.lectureNumber ? todo.lectureNumber === t.lectureNumber : true)))
      );
      const isCompleted = Boolean(matchingTodo?.completed);

      const cbX = marginLeft + 3;
      const cbY = y + 1.5;
      const cbSize = 3.5;

      doc.setDrawColor(isCompleted ? 16 : 100, isCompleted ? 185 : 116, isCompleted ? 129 : 139);
      doc.setLineWidth(0.3);
      doc.rect(cbX, cbY, cbSize, cbSize);

      if (isCompleted) {
        doc.setFillColor(16, 185, 129);
        doc.rect(cbX + 0.5, cbY + 0.5, cbSize - 1, cbSize - 1, "F");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(6);
        doc.setTextColor(255, 255, 255);
        doc.text("v", cbX + 1, cbY + 2.7);
      }

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      if (t.subject === "Physics") doc.setTextColor(6, 182, 212);
      else if (t.subject === "Chemistry") doc.setTextColor(168, 85, 247);
      else doc.setTextColor(217, 119, 6);

      doc.text(sanitizePdfText(t.subject).toUpperCase(), cbX + 6, y + 4.4);

      doc.setFont("helvetica", isCompleted ? "normal" : "bold");
      doc.setFontSize(8);
      doc.setTextColor(isCompleted ? 148 : 30, isCompleted ? 163 : 41, isCompleted ? 184 : 59);

      const sanitizedTitle = sanitizePdfText(t.title);
      const cleanTitle = sanitizedTitle.length > 65 ? sanitizedTitle.substring(0, 62) + "..." : sanitizedTitle;
      doc.text(cleanTitle, cbX + 28, y + 4.4);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`(${t.durationMinutes} min)`, pageWidth - marginRight - 16, y + 4.4, {
        align: "right",
      });

      if (isCompleted) {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7);
        doc.setTextColor(16, 185, 129);
        doc.text("DONE", pageWidth - marginRight - 3, y + 4.4, { align: "right" });
      } else {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7);
        doc.setTextColor(148, 163, 184);
        doc.text("[  ]", pageWidth - marginRight - 3, y + 4.4, { align: "right" });
      }

      y += taskRowHeight;
    });

    y += 3.5;
  });

  // --- FOOTER FOR ALL PAGES ---
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.setDrawColor(226, 232, 240);
    doc.line(marginLeft, pageHeight - 9, pageWidth - marginRight, pageHeight - 9);

    doc.text(
      "Tracker 360 Academic Study Roadmap - Interleaved Subject Rotation Plan",
      marginLeft,
      pageHeight - 5
    );
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - marginRight, pageHeight - 5, {
      align: "right",
    });
  }

  const safeFileSlug = safePlayerName.replace(/[^a-zA-Z0-9_-]+/g, "_") || "Student";
  const filename = `Tracker360_Roadmap_${safeFileSlug}_${todayLocalStr}.pdf`;
  doc.save(filename);
}

