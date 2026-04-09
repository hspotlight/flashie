/* ── Utilities ── */
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function $(id) { return document.getElementById(id); }

/* ── State ── */
let allSets = [];   // merged presets + uploaded
let session = null; // active study session
let pendingSet = null; // set chosen on home, waiting for settings

/* ── Screen routing ── */
const SCREENS = ["home", "settings", "study", "results"];

function showScreen(name) {
  SCREENS.forEach(s => {
    const el = $(`screen-${s}`);
    if (el) el.hidden = s !== name;
  });
}

/* ── localStorage ── */
const LS_KEY = "flashie_uploaded_sets";

function loadUploadedSets() {
  try {
    return JSON.parse(localStorage.getItem(LS_KEY) || "[]");
  } catch {
    return [];
  }
}

function saveUploadedSets(sets) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(sets));
  } catch (e) {
    if (e.name === "QuotaExceededError") {
      alert("Storage full — could not save the set.");
    }
  }
}

function getUploadedSets() {
  return allSets.filter(s => s.source === "uploaded");
}

/* ── Build set list ── */
function buildSetList() {
  const uploaded = loadUploadedSets();
  allSets = [...PRESET_SETS, ...uploaded];
}

/* ── Render HOME ── */
function renderHome() {
  buildSetList();

  // Preset sets
  const presetGrid = $("preset-sets");
  presetGrid.innerHTML = "";
  PRESET_SETS.forEach(set => {
    presetGrid.appendChild(makeSetCard(set, false));
  });

  // Uploaded sets
  const uploaded = getUploadedSets();
  const uploadedSection = $("uploaded-section");
  const uploadedGrid = $("uploaded-sets");
  uploadedSection.hidden = uploaded.length === 0;
  uploadedGrid.innerHTML = "";
  uploaded.forEach(set => {
    uploadedGrid.appendChild(makeSetCard(set, true));
  });
}

function makeSetCard(set, showDelete) {
  const card = document.createElement("div");
  card.className = "set-card";
  card.innerHTML = `
    <div class="set-card-emoji">${set.emoji || "📄"}</div>
    <div class="set-card-label">${set.label}</div>
    <div class="set-card-count">${set.cards.length} cards</div>
    ${showDelete ? `<button class="set-card-delete" title="Delete" data-id="${set.id}">✕</button>` : ""}
  `;
  // Click on card (but not delete button) → open settings
  card.addEventListener("click", e => {
    if (e.target.closest(".set-card-delete")) return;
    openSettings(set);
  });
  // Delete button
  if (showDelete) {
    card.querySelector(".set-card-delete").addEventListener("click", e => {
      e.stopPropagation();
      deleteUploadedSet(set.id);
    });
  }
  return card;
}

function deleteUploadedSet(id) {
  const sets = loadUploadedSets().filter(s => s.id !== id);
  saveUploadedSets(sets);
  renderHome();
}

/* ── SETTINGS screen ── */
function openSettings(set) {
  pendingSet = set;
  $("settings-set-emoji").textContent = set.emoji || "📄";
  $("settings-set-name").textContent = set.label;
  $("settings-card-count").textContent = `${set.cards.length} cards`;

  // Reset direction to default
  setDirection("a→b");

  showScreen("settings");
}

function setDirection(dir) {
  $("dir-a-to-b").classList.toggle("active", dir === "a→b");
  $("dir-b-to-a").classList.toggle("active", dir === "b→a");
}

function getDirection() {
  return $("dir-a-to-b").classList.contains("active") ? "a→b" : "b→a";
}

/* ── STUDY engine ── */
function startSession(set, direction) {
  session = {
    set,
    deck: shuffle(set.cards),
    index: 0,
    direction,
    score: { correct: 0, incorrect: 0 },
    answeredThisCard: false,
    missed: [],
  };
  showScreen("study");
  renderCard();
}

function renderCard() {
  const { deck, index, direction } = session;
  const total = deck.length;
  const card = deck[index];

  // Progress
  $("study-progress-text").textContent = `${index + 1} / ${total}`;
  $("progress-bar-fill").style.width = `${(index / total) * 100}%`;

  // Prompt
  const prompt = direction === "a→b" ? card.a : card.b;
  const answer = direction === "a→b" ? card.b : card.a;
  $("card-prompt").textContent = prompt;
  $("card-answer").textContent = answer;

  // Reset card flip
  const inner = $("card-inner");
  inner.classList.remove("flipped");

  // Build choices
  const choices = buildChoices(card, session.deck, direction);
  const grid = $("choices");
  grid.innerHTML = "";
  choices.forEach(text => {
    const btn = document.createElement("button");
    btn.className = "choice-btn";
    btn.textContent = text;
    btn.addEventListener("click", () => handleChoice(btn, text, answer));
    grid.appendChild(btn);
  });

  session.answeredThisCard = false;
}

function buildChoices(card, allCards, direction) {
  const correct = direction === "a→b" ? card.b : card.a;
  const pool = allCards
    .filter(c => c !== card)
    .map(c => direction === "a→b" ? c.b : c.a);
  shuffle(pool);
  const distractors = pool.slice(0, 3);
  return shuffle([correct, ...distractors]);
}

function handleChoice(btn, chosen, correct) {
  if (session.answeredThisCard) return;
  session.answeredThisCard = true;

  // Flip card to show answer
  $("card-inner").classList.add("flipped");

  // Disable all buttons
  const allBtns = $("choices").querySelectorAll(".choice-btn");
  allBtns.forEach(b => {
    b.disabled = true;
    if (b.textContent === correct) b.classList.add("correct");
  });

  if (chosen === correct) {
    session.score.correct++;
  } else {
    btn.classList.add("wrong");
    session.score.incorrect++;
    session.missed.push(session.deck[session.index]);
  }

  // Advance after delay
  setTimeout(advanceCard, 900);
}

function advanceCard() {
  session.index++;
  if (session.index >= session.deck.length) {
    showResults();
  } else {
    renderCard();
  }
}

/* ── RESULTS screen ── */
function showResults() {
  const { score, deck, missed } = session;
  const total = deck.length;
  const pct = Math.round((score.correct / total) * 100);

  // Emoji tier
  let emoji = "😔";
  if (pct >= 80) emoji = "🎉";
  else if (pct >= 50) emoji = "👍";

  $("results-emoji").textContent = emoji;
  $("results-score").textContent = `${score.correct} / ${total}`;
  $("results-pct").textContent = `${pct}% correct`;

  // Missed list
  const missedSection = $("missed-section");
  const missedList = $("missed-list");
  if (missed.length > 0) {
    missedSection.hidden = false;
    missedList.innerHTML = "";
    missed.forEach(card => {
      const li = document.createElement("li");
      li.innerHTML = `<span class="missed-a">${card.a}</span><span class="missed-b">${card.b}</span>`;
      missedList.appendChild(li);
    });
  } else {
    missedSection.hidden = true;
  }

  showScreen("results");
}

/* ── CSV Upload ── */
let pendingUploadedSet = null;

function parseCSV(text) {
  // Strip BOM and normalize line endings
  text = text.replace(/^\uFEFF/, "").replace(/\r/g, "");
  const lines = text.split("\n").filter(l => l.trim() !== "");

  if (lines.length === 0) throw new Error("The file is empty.");

  // Detect optional header
  let dataLines = lines;
  const firstLower = lines[0].toLowerCase();
  if (firstLower.includes("languagea") && firstLower.includes("languageb")) {
    dataLines = lines.slice(1);
  }

  if (dataLines.length < 10) {
    throw new Error(`Need at least 10 data rows — found ${dataLines.length}.`);
  }

  const cards = [];
  dataLines.forEach((line, i) => {
    const cols = splitCSVRow(line);
    if (cols.length < 2 || !cols[0].trim() || !cols[1].trim()) {
      throw new Error(`Row ${i + 1} is invalid — expected two non-empty columns.`);
    }
    cards.push({ a: cols[0].trim(), b: cols[1].trim() });
  });

  // Warn on duplicates (returned separately)
  const seen = new Set();
  let dupes = 0;
  cards.forEach(c => {
    if (seen.has(c.a)) dupes++;
    seen.add(c.a);
  });

  return { cards, dupes };
}

function splitCSVRow(line) {
  // Handle quoted fields
  const cols = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"' && !inQuotes) { inQuotes = true; continue; }
    if (ch === '"' && inQuotes) { inQuotes = false; continue; }
    if (ch === "," && !inQuotes) { cols.push(cur); cur = ""; continue; }
    cur += ch;
  }
  cols.push(cur);
  return cols;
}

function showUploadError(msg) {
  const err = $("upload-error");
  err.textContent = msg;
  err.hidden = false;
  $("upload-warn").hidden = true;
  $("btn-confirm-upload").disabled = true;
  pendingUploadedSet = null;
}

function showUploadWarn(msg) {
  const warn = $("upload-warn");
  warn.textContent = msg;
  warn.hidden = false;
}

function clearUploadFeedback() {
  $("upload-error").hidden = true;
  $("upload-warn").hidden = true;
}

function handleFileSelected(file) {
  clearUploadFeedback();
  $("btn-confirm-upload").disabled = true;
  pendingUploadedSet = null;

  if (!file) return;
  if (!file.name.toLowerCase().endsWith(".csv")) {
    showUploadError("File must have a .csv extension.");
    return;
  }

  $("file-drop-label").textContent = file.name;

  const reader = new FileReader();
  reader.onload = e => {
    try {
      const { cards, dupes } = parseCSV(e.target.result);
      const name = file.name.replace(/\.csv$/i, "");
      pendingUploadedSet = {
        id: "uploaded_" + Date.now(),
        label: name,
        emoji: "📄",
        source: "uploaded",
        cards,
      };
      $("btn-confirm-upload").disabled = false;
      if (dupes > 0) {
        showUploadWarn(`${dupes} duplicate value${dupes > 1 ? "s" : ""} in column A — they will be included.`);
      }
    } catch (err) {
      showUploadError(err.message);
    }
  };
  reader.readAsText(file, "UTF-8");
}

/* ── Modal helpers ── */
function openModal(id) { $(id).hidden = false; }
function closeModal(id) { $(id).hidden = true; }

function resetUploadModal() {
  $("file-drop-label").textContent = "Click or drag a .csv file here";
  $("csv-input").value = "";
  clearUploadFeedback();
  $("btn-confirm-upload").disabled = true;
  pendingUploadedSet = null;
}

/* ── Wire up events ── */
document.addEventListener("DOMContentLoaded", () => {
  renderHome();
  showScreen("home");

  // ── Settings ──
  $("btn-back-settings").addEventListener("click", () => {
    pendingSet = null;
    showScreen("home");
  });

  $("dir-a-to-b").addEventListener("click", () => setDirection("a→b"));
  $("dir-b-to-a").addEventListener("click", () => setDirection("b→a"));

  $("btn-start").addEventListener("click", () => {
    if (!pendingSet) return;
    startSession(pendingSet, getDirection());
  });

  // ── Study ──
  $("btn-quit").addEventListener("click", () => openModal("quit-overlay"));
  $("btn-quit-cancel").addEventListener("click", () => closeModal("quit-overlay"));
  $("btn-quit-confirm").addEventListener("click", () => {
    closeModal("quit-overlay");
    session = null;
    renderHome();
    showScreen("home");
  });

  // ── Results ──
  $("btn-again").addEventListener("click", () => {
    startSession(session.set, session.direction);
  });
  $("btn-choose").addEventListener("click", () => {
    session = null;
    renderHome();
    showScreen("home");
  });

  // ── Upload modal ──
  $("btn-upload").addEventListener("click", () => {
    resetUploadModal();
    openModal("modal-overlay");
  });
  $("btn-modal-close").addEventListener("click", () => closeModal("modal-overlay"));
  $("modal-overlay").addEventListener("click", e => {
    if (e.target === $("modal-overlay")) closeModal("modal-overlay");
  });

  $("csv-input").addEventListener("change", e => {
    handleFileSelected(e.target.files[0] || null);
  });

  // Drag-and-drop on the file drop zone
  const dropZone = $("file-drop");
  dropZone.addEventListener("dragover", e => {
    e.preventDefault();
    dropZone.classList.add("drag-over");
  });
  dropZone.addEventListener("dragleave", () => dropZone.classList.remove("drag-over"));
  dropZone.addEventListener("drop", e => {
    e.preventDefault();
    dropZone.classList.remove("drag-over");
    const file = e.dataTransfer.files[0] || null;
    handleFileSelected(file);
  });

  $("btn-confirm-upload").addEventListener("click", () => {
    if (!pendingUploadedSet) return;
    const existing = loadUploadedSets();
    existing.push(pendingUploadedSet);
    saveUploadedSets(existing);
    closeModal("modal-overlay");
    renderHome();
  });
});
