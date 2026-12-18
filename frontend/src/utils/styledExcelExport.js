import ExcelJS from 'exceljs';

const BORDER_THIN = {
  top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
};

const triggerDownload = async (workbook, filename) => {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
};

/**
 * Style a generic worksheet from an array of plain objects (with title banner, frozen header, zebra rows, auto-fit widths).
 */
const addStyledTableSheet = (workbook, { sheetName, title, subtitle, rows, centerColumns = [] }) => {
  const ws = workbook.addWorksheet(sheetName, {
    views: [{ state: 'frozen', ySplit: title ? 4 : 1 }]
  });

  if (!Array.isArray(rows) || rows.length === 0) {
    ws.addRow(['No data available']);
    return ws;
  }

  const headers = Object.keys(rows[0]);
  const colCount = headers.length;
  const centerSet = new Set(centerColumns);

  let headerRowNumber = 1;
  if (title) {
    const titleRow = ws.addRow([title]);
    ws.mergeCells(1, 1, 1, colCount);
    titleRow.height = 30;
    const tCell = titleRow.getCell(1);
    tCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
    tCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
    tCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    const subRow = ws.addRow([subtitle || `Generated on ${new Date().toLocaleString()}`]);
    ws.mergeCells(2, 1, 2, colCount);
    subRow.height = 22;
    const sCell = subRow.getCell(1);
    sCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF334155' } };
    sCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    sCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    ws.addRow([]);
    headerRowNumber = 4;
  }

  const headerRow = ws.addRow(headers);
  headerRow.height = 26;
  headerRow.eachCell((cell, colNumber) => {
    const headerText = headers[colNumber - 1];
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: centerSet.has(headerText) ? 'center' : 'left',
      wrapText: true
    };
    cell.border = BORDER_THIN;
  });

  ws.autoFilter = {
    from: { row: headerRowNumber, column: 1 },
    to: { row: headerRowNumber, column: colCount }
  };

  rows.forEach((rowObj, idx) => {
    const values = headers.map(h => rowObj[h] ?? '');
    const dataRow = ws.addRow(values);
    dataRow.height = 21;
    const isEven = idx % 2 === 1;

    dataRow.eachCell((cell, colNumber) => {
      const h = headers[colNumber - 1];
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: isEven ? 'FFF8FAFC' : 'FFFFFFFF' }
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal: centerSet.has(h) ? 'center' : 'left'
      };
      cell.border = BORDER_THIN;
    });
  });

  // Auto-fit column widths with padding
  headers.forEach((h, i) => {
    let maxLen = h.length;
    rows.forEach(r => {
      const val = r[h] !== undefined && r[h] !== null ? String(r[h]) : '';
      if (val.length > maxLen) maxLen = val.length;
    });
    ws.getColumn(i + 1).width = Math.min(Math.max(maxLen + 4, 12), 45);
  });

  return ws;
};

/**
 * Export Test Results with Branch column, KPI summary banner, color-coded scores/status, and a Branch Summary sheet.
 */
export const exportTestResultsExcel = async ({ testName, students = [], filename }) => {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'CRT Assessment Portal';
  workbook.created = new Date();

  const totalStudents = students.length;
  const attemptedList = students.filter(s => s.has_attempted);
  const attemptedCount = attemptedList.length;
  const unattemptedCount = totalStudents - attemptedCount;

  const getScore = (s) => {
    if (s.percentage !== undefined && s.percentage !== null) return Number(s.percentage) || 0;
    return Number(s.highest_score) || 0;
  };

  const avgScore = attemptedCount > 0
    ? (attemptedList.reduce((sum, s) => sum + getScore(s), 0) / attemptedCount)
    : 0;
  const highestScore = attemptedCount > 0
    ? Math.max(...attemptedList.map(getScore))
    : 0;
  const passCount = attemptedList.filter(s => getScore(s) >= 50).length;
  const passRate = attemptedCount > 0 ? (passCount / attemptedCount) * 100 : 0;

  // Sheet 1: Detailed Student Results
  const ws = workbook.addWorksheet('Test Results', {
    views: [{ state: 'frozen', ySplit: 4 }]
  });

  const headers = [
    '#',
    'Student Name',
    'Student Email',
    'Roll Number',
    'Campus',
    'Course',
    'Branch',
    'Batch',
    'Total Questions',
    'Correct Answers',
    'Score (%)',
    'Latest Attempt',
    'Status'
  ];
  const centerCols = new Set([
    '#',
    'Roll Number',
    'Branch',
    'Batch',
    'Total Questions',
    'Correct Answers',
    'Score (%)',
    'Latest Attempt',
    'Status'
  ]);

  const titleRow = ws.addRow([`${testName || 'Assessment'} — Student Results Report`]);
  ws.mergeCells(1, 1, 1, headers.length);
  titleRow.height = 32;
  const tCell = titleRow.getCell(1);
  tCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  tCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
  tCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  const summaryText =
    `Generated: ${new Date().toLocaleString()}   |   ` +
    `Total Students: ${totalStudents}   |   ` +
    `Attempted: ${attemptedCount}   |   ` +
    `Not Attempted: ${unattemptedCount}   |   ` +
    `Avg Score: ${avgScore.toFixed(1)}%   |   ` +
    `Highest: ${highestScore.toFixed(1)}%   |   ` +
    `Pass Rate (>=50%): ${passRate.toFixed(1)}%`;
  const subRow = ws.addRow([summaryText]);
  ws.mergeCells(2, 1, 2, headers.length);
  subRow.height = 24;
  const sCell = subRow.getCell(1);
  sCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E293B' } };
  sCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
  sCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  ws.addRow([]);

  const headerRow = ws.addRow(headers);
  headerRow.height = 28;
  headerRow.eachCell((cell, colIdx) => {
    const h = headers[colIdx - 1];
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: centerCols.has(h) ? 'center' : 'left',
      wrapText: true
    };
    cell.border = BORDER_THIN;
  });

  ws.autoFilter = {
    from: { row: 4, column: 1 },
    to: { row: 4, column: headers.length }
  };

  students.forEach((student, idx) => {
    const hasAttempted = Boolean(student.has_attempted);
    const score = hasAttempted ? getScore(student) : null;
    const latestDate = student.latest_attempt_date
      ? new Date(student.latest_attempt_date).toLocaleString()
      : (student.attempts?.[0]?.submitted_at ? new Date(student.attempts[0].submitted_at).toLocaleString() : '—');

    const rowValues = [
      idx + 1,
      student.student_name || 'N/A',
      student.student_email || student.email || '—',
      student.roll_number || '—',
      student.campus_name || '—',
      student.course_name || '—',
      student.branch_name || '—',
      student.batch_name || '—',
      hasAttempted ? (student.total_questions || 0) : '—',
      hasAttempted ? (student.correct_answers || 0) : '—',
      hasAttempted ? `${score.toFixed(1)}%` : '—',
      hasAttempted ? latestDate : '—',
      hasAttempted ? 'Attempted' : 'Not Attempted'
    ];

    const dataRow = ws.addRow(rowValues);
    dataRow.height = 22;
    const rowBg = idx % 2 === 1 ? 'FFF8FAFC' : 'FFFFFFFF';

    dataRow.eachCell((cell, colIdx) => {
      const h = headers[colIdx - 1];
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: centerCols.has(h) ? 'center' : 'left'
      };
      cell.border = BORDER_THIN;

      if (h === 'Branch' && student.branch_name) {
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF3730A3' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2FF' } };
      }

      if (h === 'Score (%)' && hasAttempted && score !== null) {
        if (score >= 70) {
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF166534' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
        } else if (score >= 50) {
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF92400E' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
        } else {
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF9F1239' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFE4E6' } };
        }
      }

      if (h === 'Status') {
        if (hasAttempted) {
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF166534' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
        } else {
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF9F1239' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFE4E6' } };
        }
      }
    });
  });

  const colWidths = [6, 24, 28, 15, 22, 18, 18, 14, 16, 16, 13, 22, 16];
  colWidths.forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w;
  });

  // Sheet 2: Branch-wise Summary
  const branchMap = new Map();
  students.forEach(s => {
    const bName = s.branch_name || 'Unspecified';
    if (!branchMap.has(bName)) {
      branchMap.set(bName, { branch: bName, total: 0, attempted: 0, pass: 0, scoreSum: 0 });
    }
    const entry = branchMap.get(bName);
    entry.total += 1;
    if (s.has_attempted) {
      const sc = getScore(s);
      entry.attempted += 1;
      entry.scoreSum += sc;
      if (sc >= 50) entry.pass += 1;
    }
  });

  const branchRows = Array.from(branchMap.values()).map(b => ({
    'Branch': b.branch,
    'Total Students': b.total,
    'Attempted': b.attempted,
    'Not Attempted': b.total - b.attempted,
    'Average Score (%)': b.attempted > 0 ? `${(b.scoreSum / b.attempted).toFixed(1)}%` : '—',
    'Passed (>=50%)': b.pass,
    'Pass Rate (%)': b.attempted > 0 ? `${((b.pass / b.attempted) * 100).toFixed(1)}%` : '—'
  }));

  addStyledTableSheet(workbook, {
    sheetName: 'Branch Summary',
    title: `${testName || 'Assessment'} — Branch-wise Summary`,
    subtitle: `Breakdown across ${branchRows.length} ${branchRows.length === 1 ? 'branch' : 'branches'}`,
    rows: branchRows,
    centerColumns: ['Total Students', 'Attempted', 'Not Attempted', 'Average Score (%)', 'Passed (>=50%)', 'Pass Rate (%)']
  });

  await triggerDownload(workbook, filename || `${testName || 'test'}_results.xlsx`);
};

/**
 * Generic multi-sheet styled Excel export helper.
 */
export const exportStyledWorkbook = async ({ sheets = [], filename = 'report.xlsx' }) => {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'CRT Assessment Portal';
  workbook.created = new Date();

  sheets.forEach(sheetCfg => {
    addStyledTableSheet(workbook, sheetCfg);
  });

  await triggerDownload(workbook, filename);
};
