/**
 * SPECIAL EXAMINATION PORTAL — Google Apps Script Database Bridge
 *
 * Setup:
 * 1. Open your Google Spreadsheet:
 *    https://docs.google.com/spreadsheets/d/YOUR_GOOGLE_SHEET_ID/edit
 * 2. Click Extensions -> Apps Script.
 * 3. Replace the editor contents with this entire file and Save.
 * 4. Click Deploy -> Manage deployments -> Edit (pencil) -> Version: "New version" -> Deploy.
 *    (Ensure "Execute as: Me" and "Who has access: Anyone").
 */

var SPREADSHEET_ID = ""; // Optional: defaults to the active spreadsheet if bound, or set your Sheet ID

var TAB_HEADERS = {
  Teachers: ["teacher_id", "name", "email", "password_hash", "created_by", "created_at"],
  Students: ["student_id", "name", "roll_number", "login_id", "passcode", "created_at"],
  Exams: ["exam_id", "title", "subject_code", "scheduled_date", "duration_minutes", "total_marks", "has_negative_marking", "grading_mode", "created_by"],
  Sections: ["section_id", "exam_id", "section_order", "section_title", "section_instructions", "default_marks_per_question", "default_negative_marks", "section_total_marks"],
  Questions: ["question_id", "exam_id", "section_id", "question_number", "question_type", "question_text", "options_json", "blooms_level", "marks", "negative_marks", "answer_key", "rubric"],
  ExamAssignments: ["assignment_id", "exam_id", "student_id", "status"],
  Submissions: ["submission_id", "exam_id", "student_id", "answers_json", "ai_scores_json", "teacher_scores_json", "negative_deductions_json", "final_score", "feedback_json", "violation_count", "submitted_at"]
};

var ALL_TABS = ["Teachers", "Students", "Exams", "Sections", "Questions", "ExamAssignments", "Submissions"];

function getSpreadsheet_(requestedId) {
  var id = requestedId || SPREADSHEET_ID;
  if (id) {
    return SpreadsheetApp.openById(id);
  }
  return SpreadsheetApp.getActiveSpreadsheet();
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getHealthReport_(ss) {
  var sheets = ss.getSheets();
  var present = {};
  for (var i = 0; i < sheets.length; i++) {
    present[sheets[i].getName()] = true;
  }
  var missingTabs = [];
  for (var j = 0; j < ALL_TABS.length; j++) {
    if (!present[ALL_TABS[j]]) missingTabs.push(ALL_TABS[j]);
  }
  var teacherCount = 0;
  var teacherSheet = ss.getSheetByName("Teachers");
  if (teacherSheet) {
    teacherCount = Math.max(0, teacherSheet.getLastRow() - 1);
  }
  return {
    ok: true,
    spreadsheetTitle: ss.getName(),
    missingTabs: missingTabs,
    teacherCount: teacherCount
  };
}

function doGet(e) {
  try {
    var sheetId = e && e.parameter ? e.parameter.sheetId : "";
    var ss = getSpreadsheet_(sheetId);
    return jsonOut_(getHealthReport_(ss));
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : "{}";
    var body = JSON.parse(raw);
    var action = body.action || "health";
    var ss = getSpreadsheet_(body.sheetId);

    if (action === "health") {
      return jsonOut_(getHealthReport_(ss));
    }

    if (action === "batchGet") {
      var tabs = body.tabs || [];
      var data = {};
      for (var i = 0; i < tabs.length; i++) {
        var tabName = tabs[i];
        var sheet = ss.getSheetByName(tabName);
        if (!sheet || sheet.getLastRow() === 0 || sheet.getLastColumn() === 0) {
          data[tabName] = [];
        } else {
          var values = sheet.getDataRange().getValues();
          data[tabName] = values.map(function(row) {
            return row.map(function(cell) {
              return cell === null || cell === undefined ? "" : String(cell);
            });
          });
        }
      }
      return jsonOut_({ ok: true, data: data });
    }

    // Write operations require script lock
    lock.waitLock(25000);

    if (action === "initialize") {
      var createdTabs = [];
      var existingTabs = [];
      var headersUpdated = [];

      for (var k = 0; k < ALL_TABS.length; k++) {
        var tName = ALL_TABS[k];
        var expectedHeaders = TAB_HEADERS[tName];
        var sh = ss.getSheetByName(tName);
        if (!sh) {
          sh = ss.insertSheet(tName);
          createdTabs.push(tName);
        } else {
          existingTabs.push(tName);
        }

        if (sh.getLastRow() === 0) {
          sh.getRange(1, 1, 1, expectedHeaders.length).setValues([expectedHeaders]);
          sh.setFrozenRows(1);
          sh.getRange(1, 1, 1, expectedHeaders.length)
            .setFontWeight("bold")
            .setBackground("#eef2f8");
          headersUpdated.push(tName);
        }
      }

      return jsonOut_({
        ok: true,
        report: {
          spreadsheetTitle: ss.getName(),
          createdTabs: createdTabs,
          existingTabs: existingTabs,
          headersUpdated: headersUpdated
        }
      });
    }

    if (action === "appendRows") {
      var appendSheet = ss.getSheetByName(body.tab);
      if (!appendSheet) throw new Error("Missing sheet tab: " + body.tab);
      var rows = body.rows || [];
      if (rows.length > 0) {
        var startRow = appendSheet.getLastRow() + 1;
        var numCols = rows[0].length;
        var normalized = rows.map(function(r) {
          return r.map(function(c) { return c === null || c === undefined ? "" : String(c); });
        });
        appendSheet.getRange(startRow, 1, normalized.length, numCols).setValues(normalized);
      }
      return jsonOut_({ ok: true });
    }

    if (action === "batchUpdate") {
      var updates = body.updates || [];
      for (var u = 0; u < updates.length; u++) {
        var upd = updates[u];
        var parts = String(upd.range).split("!");
        var uTab = parts[0];
        var a1 = parts[1];
        var uSheet = ss.getSheetByName(uTab);
        if (!uSheet) throw new Error("Missing sheet tab: " + uTab);
        var vals = (upd.values || []).map(function(r) {
          return r.map(function(c) { return c === null || c === undefined ? "" : String(c); });
        });
        if (vals.length > 0 && vals[0].length > 0) {
          uSheet.getRange(a1).setValues(vals);
        }
      }
      return jsonOut_({ ok: true });
    }

    if (action === "replaceTabRows") {
      var rSheet = ss.getSheetByName(body.tab);
      if (!rSheet) throw new Error("Missing sheet tab: " + body.tab);
      var header = body.header || TAB_HEADERS[body.tab];
      var dataRows = body.dataRows || [];
      var allRows = [header].concat(dataRows).map(function(r) {
        return r.map(function(c) { return c === null || c === undefined ? "" : String(c); });
      });
      rSheet.clearContents();
      if (allRows.length > 0 && allRows[0].length > 0) {
        rSheet.getRange(1, 1, allRows.length, allRows[0].length).setValues(allRows);
      }
      return jsonOut_({ ok: true });
    }

    return jsonOut_({ ok: false, error: "Unsupported action: " + action });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  } finally {
    try {
      lock.releaseLock();
    } catch (_) {}
  }
}
