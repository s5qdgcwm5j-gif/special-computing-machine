import { useState, useEffect, useMemo, useRef } from "react";
import {
  Settings2,
  X,
  BookMarked,
  Repeat2,
  Download,
  Trash2,
  Loader2,
  ChevronRight,
  ChevronDown,
  Sparkles,
  BookOpen,
  ExternalLink,
  Plus,
} from "lucide-react";

// ---------------------------------------------------------------------------
// Design tokens
// ---------------------------------------------------------------------------
const COLORS = {
  paper: "#EDE8DC",
  paperLine: "#D8D1BE",
  ink: "#2B2A28",
  inkSoft: "#5B564C",
  inkFaint: "#8C8676",
  moss: "#3F6146",
  slate: "#3E5C76",
  rust: "#B5533C",
  card: "#FBF9F3",
};

// Each language gets its own highlighter colour so decks never blur together.
const ACCENTS = [
  { mark: "#F0C24B", deep: "#A87A17" }, // amber
  { mark: "#A8CDE8", deep: "#33607F" }, // sky
  { mark: "#F2B4AC", deep: "#A6432F" }, // rose
  { mark: "#AEDAB9", deep: "#356B45" }, // mint
  { mark: "#CBBDE9", deep: "#5B4692" }, // lilac
  { mark: "#F6C99C", deep: "#A2611D" }, // peach
];

const FONT_DISPLAY = "'Fraunces', serif";
const FONT_BODY = "'Source Serif 4', serif";
const FONT_MONO = "'IBM Plex Mono', monospace";

const INTERVAL_DAYS = [0, 1, 3, 7, 16, 30];
const MAX_BOX = INTERVAL_DAYS.length - 1;

const TOPICS = [
  "Top news",
  "Science",
  "Technology",
  "History",
  "Culture & arts",
  "Sports",
  "Nature",
  "Surprise me",
];

const LEVELS = ["Beginner", "Intermediate", "Advanced"];

const LANGUAGES = [
  "Arabic", "Bengali", "Cantonese", "Czech", "Danish", "Dutch", "English",
  "Filipino", "Finnish", "French", "German", "Greek", "Hebrew", "Hindi",
  "Hungarian", "Indonesian", "Italian", "Japanese", "Korean",
  "Mandarin Chinese", "Norwegian", "Persian", "Polish", "Portuguese",
  "Romanian", "Russian", "Spanish", "Swahili", "Swedish", "Thai", "Turkish",
  "Ukrainian", "Vietnamese",
];

const OTHER_LANGUAGE = "Other…";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function hashCode(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h << 5) - h + str.charCodeAt(i);
    h |= 0;
  }
  return h;
}

function accentFor(lang) {
  return ACCENTS[Math.abs(hashCode(lang || "")) % ACCENTS.length];
}

function splitSentences(text) {
  const trimmed = (text || "").trim();
  if (!trimmed) return [];
  const matches = trimmed.match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g);
  return matches ? matches.map((s) => s.trim()).filter(Boolean) : [trimmed];
}

function tokenizeSentence(sentence) {
  const regex = /[\p{L}\p{N}'-]+|[^\p{L}\p{N}'-]+/gu;
  return sentence.match(regex) || [];
}

function isWordToken(token) {
  return /\p{L}/u.test(token);
}

function splitOnWord(sentence, word) {
  const lower = sentence.toLowerCase();
  const idx = lower.indexOf(word.toLowerCase());
  if (idx === -1) return { before: sentence, match: null, after: "" };
  return {
    before: sentence.slice(0, idx),
    match: sentence.slice(idx, idx + word.length),
    after: sentence.slice(idx + word.length),
  };
}

function extractJsonObject(text) {
  const cleaned = text.replace(/```json/g, "").replace(/```/g, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch (e) {
    return null;
  }
}

async function callClaude(body) {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: "claude-sonnet-4-6", max_tokens: 1000, ...body }),
  });
  let data;
  try {
    data = await response.json();
  } catch (e) {
    throw new Error("The server sent back something unreadable.");
  }
  if (data && data.error) throw new Error(data.error.message || "Service error.");
  if (!response.ok) throw new Error(`Request failed (${response.status}).`);
  return (data.content || [])
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
}

async function translateWord(word, sentence, targetLang, nativeLang) {
  const text = await callClaude({
    messages: [
      {
        role: "user",
        content: `A learner reading ${targetLang} tapped one word inside a sentence.

Sentence: "${sentence}"
Word tapped: "${word}"
Translate into: ${nativeLang}

Return ONLY a JSON object, no code fences, no other text:
{"translation": "the meaning of the word as used in this sentence, in ${nativeLang}", "partOfSpeech": "short label such as noun, verb, adjective", "note": "usage note under 12 words, or empty string"}`,
      },
    ],
  });
  const parsed = extractJsonObject(text);
  if (!parsed || !parsed.translation) throw new Error("Couldn't read the translation.");
  return parsed;
}

async function generatePassage(targetLang, topic, level) {
  const topicLine =
    topic === "Surprise me"
      ? "Choose any genuinely interesting real subject."
      : `Subject area: ${topic}.`;

  const text = await callClaude({
    tools: [{ type: "web_search_20250305", name: "web_search" }],
    messages: [
      {
        role: "user",
        content: `Search the web for a real, recent, verifiable news story or factual development. ${topicLine}

Then write a reading passage about it in ${targetLang} for a ${level.toLowerCase()} learner.

Strict requirements:
- Every statement must be factually accurate and supported by the search results. Invent nothing.
- Write entirely in ${targetLang}, in your own words. Do not copy sentences from any source.
- 5 to 7 sentences, suited to a ${level.toLowerCase()} learner.
- No title, no headings, no commentary, no translation.

Respond with ONLY a JSON object, no code fences:
{"passage": "the passage in ${targetLang}", "sourceTitle": "publication or site name", "sourceUrl": "URL of that source", "summary": "one plain-English sentence on what it's about"}`,
      },
    ],
  });

  if (!text) throw new Error("No passage came back. Try another topic.");
  const parsed = extractJsonObject(text);
  if (parsed && parsed.passage) {
    return {
      text: String(parsed.passage).trim(),
      source: {
        title: parsed.sourceTitle ? String(parsed.sourceTitle).trim() : "",
        url: parsed.sourceUrl ? String(parsed.sourceUrl).trim() : "",
        summary: parsed.summary ? String(parsed.summary).trim() : "",
      },
    };
  }
  return { text, source: null };
}

// ---------------------------------------------------------------------------
// Shared styles
// ---------------------------------------------------------------------------
const labelStyle = {
  fontFamily: FONT_MONO,
  fontSize: "0.72rem",
  textTransform: "uppercase",
  letterSpacing: "0.06em",
  color: COLORS.inkSoft,
  display: "block",
  marginBottom: "6px",
};

const inputStyle = {
  width: "100%",
  padding: "10px 12px",
  borderRadius: "10px",
  border: `1px solid ${COLORS.paperLine}`,
  background: COLORS.card,
  color: COLORS.ink,
  fontSize: "0.95rem",
  outline: "none",
};

// ---------------------------------------------------------------------------
// Small components
// ---------------------------------------------------------------------------
function Chip({ label, active, onClick, accent }) {
  const bg = active ? accent || COLORS.slate : COLORS.card;
  return (
    <button
      onClick={onClick}
      className="px-2.5 py-1 rounded-full focus:outline-none"
      style={{
        fontFamily: FONT_MONO,
        fontSize: "0.7rem",
        background: bg,
        color: active ? "#fff" : COLORS.inkSoft,
        border: `1px solid ${active ? bg : COLORS.paperLine}`,
      }}
    >
      {label}
    </button>
  );
}

function SourceLink({ source }) {
  if (!source) return null;
  const label = source.title || source.url;
  if (!label) return null;
  const inner = (
    <span
      className="inline-flex items-center gap-1"
      style={{ fontFamily: FONT_MONO, fontSize: "0.68rem", color: COLORS.slate }}
    >
      <ExternalLink size={11} /> {label}
    </span>
  );
  if (!source.url) return inner;
  return (
    <a href={source.url} target="_blank" rel="noopener noreferrer" className="underline focus:outline-none">
      {inner}
    </a>
  );
}

function LanguagePicker({ label, value, onChange, id, exclude = [] }) {
  const options = LANGUAGES.filter((l) => !exclude.includes(l) || l === value);
  const listed = options.includes(value);
  const [custom, setCustom] = useState(!listed && value !== "");
  const selectValue = custom ? OTHER_LANGUAGE : listed ? value : "";

  function handleSelect(e) {
    const next = e.target.value;
    if (next === OTHER_LANGUAGE) {
      setCustom(true);
      onChange("");
    } else {
      setCustom(false);
      onChange(next);
    }
  }

  return (
    <div>
      {label && (
        <label htmlFor={id} style={labelStyle}>
          {label}
        </label>
      )}
      <div style={{ position: "relative" }}>
        <select
          id={id}
          value={selectValue}
          onChange={handleSelect}
          style={{
            ...inputStyle,
            appearance: "none",
            WebkitAppearance: "none",
            paddingRight: "36px",
            cursor: "pointer",
          }}
        >
          <option value="" disabled>
            Choose a language
          </option>
          {options.map((lang) => (
            <option key={lang} value={lang}>
              {lang}
            </option>
          ))}
          <option value={OTHER_LANGUAGE}>{OTHER_LANGUAGE}</option>
        </select>
        <ChevronDown
          size={15}
          style={{
            position: "absolute",
            right: "12px",
            top: "50%",
            transform: "translateY(-50%)",
            pointerEvents: "none",
            color: COLORS.inkFaint,
          }}
        />
      </div>
      {custom && (
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          style={{ ...inputStyle, marginTop: "8px" }}
          placeholder="Type a language name"
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------
export default function Marginalia() {
  const [initialized, setInitialized] = useState(false);

  const [nativeLang, setNativeLang] = useState("English");
  const [languages, setLanguages] = useState(["Spanish"]);
  const [activeLang, setActiveLang] = useState("Spanish");
  const [passages, setPassages] = useState({});
  const [vocabulary, setVocabulary] = useState([]);

  const [activeTab, setActiveTab] = useState("read");
  const [showSettings, setShowSettings] = useState(false);

  const [draftNative, setDraftNative] = useState("English");
  const [newLang, setNewLang] = useState("");
  const [pendingRemove, setPendingRemove] = useState(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const [genTopic, setGenTopic] = useState("Top news");
  const [genLevel, setGenLevel] = useState("Intermediate");
  const [genLoading, setGenLoading] = useState(false);
  const [genError, setGenError] = useState("");
  const [pasteText, setPasteText] = useState("");

  const [sheetOpen, setSheetOpen] = useState(false);
  const [selectedWord, setSelectedWord] = useState(null);
  const [sheetState, setSheetState] = useState({ status: "idle" });

  const [toast, setToast] = useState(null);
  const [storageError, setStorageError] = useState("");
  const [storageTest, setStorageTest] = useState("");
  const [backupText, setBackupText] = useState("");
  const [restoreText, setRestoreText] = useState("");
  const [restoreMessage, setRestoreMessage] = useState("");
  const toastTimer = useRef(null);

  const [reviewQueue, setReviewQueue] = useState([]);
  const [reviewIndex, setReviewIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [reviewDone, setReviewDone] = useState(false);

  // Mirrors the current config so a save can be issued from an event handler
  // before React has committed the matching state update.
  const configRef = useRef({
    nativeLang: "English",
    languages: ["Spanish"],
    activeLang: "Spanish",
    passages: {},
  });

  useEffect(() => {
    configRef.current = { nativeLang, languages, activeLang, passages };
  }, [nativeLang, languages, activeLang, passages]);

  // -- load + migrate persisted state --------------------------------------
  useEffect(() => {
    (async () => {
      async function read(key) {
        if (!(window.storage && typeof window.storage.get === "function")) {
          setStorageError("Storage isn't available in this view.");
          return null;
        }
        try {
          const r = await window.storage.get(key, false);
          return r && r.value ? r.value : null;
        } catch (e) {
          return null; // key absent
        }
      }

      let config = null;
      const rawConfig = await read("config");
      if (rawConfig) {
        try {
          config = JSON.parse(rawConfig);
        } catch (e) {
          config = null;
        }
      }

      // Fall back to the older split keys if the batched config isn't there.
      if (!config) {
        config = {};
        const rawSettings = await read("settings");
        if (rawSettings) {
          try {
            const parsed = JSON.parse(rawSettings);
            if (parsed.nativeLang) config.nativeLang = parsed.nativeLang;
            if (parsed.targetLang) config.legacyTarget = parsed.targetLang;
          } catch (e) {
            /* ignore */
          }
        }
        const rawLangs = await read("languages");
        if (rawLangs) {
          try {
            const parsed = JSON.parse(rawLangs);
            if (Array.isArray(parsed) && parsed.length) config.languages = parsed;
          } catch (e) {
            /* ignore */
          }
        }
        const rawActive = await read("activeLang");
        if (rawActive) config.activeLang = rawActive;
        const rawPassages = await read("passages");
        if (rawPassages) {
          try {
            config.passages = JSON.parse(rawPassages);
          } catch (e) {
            /* ignore */
          }
        }
        if (!config.passages) {
          const oldPassage = await read("passage");
          if (oldPassage) {
            let oldSource = null;
            const rawSource = await read("passageSource");
            if (rawSource) {
              try {
                oldSource = JSON.parse(rawSource);
              } catch (e) {
                /* ignore */
              }
            }
            config.passages = {
              [config.legacyTarget || "Spanish"]: { text: oldPassage, source: oldSource },
            };
          }
        }
      }

      const legacyTarget = config.legacyTarget || "Spanish";

      let loadedVocab = [];
      const rawVocab = await read("vocabulary");
      if (rawVocab) {
        try {
          const parsed = JSON.parse(rawVocab);
          if (Array.isArray(parsed)) {
            loadedVocab = parsed.map((e) => (e.lang ? e : { ...e, lang: legacyTarget }));
          }
        } catch (e) {
          /* ignore */
        }
      }

      // Self-healing: any language that has saved words belongs in the list,
      // even if a previous write of the list didn't land.
      const langSet = [];
      const push = (l) => {
        if (l && !langSet.includes(l)) langSet.push(l);
      };
      (Array.isArray(config.languages) ? config.languages : []).forEach(push);
      loadedVocab.forEach((v) => push(v.lang));
      Object.keys(config.passages || {}).forEach(push);
      if (!langSet.length) push(legacyTarget);

      const loadedNative = config.nativeLang || "English";
      const loadedActive = langSet.includes(config.activeLang) ? config.activeLang : langSet[0];
      const loadedPassages = config.passages || {};

      setNativeLang(loadedNative);
      setDraftNative(loadedNative);
      setLanguages(langSet);
      setActiveLang(loadedActive);
      setPassages(loadedPassages);
      setVocabulary(loadedVocab);
      configRef.current = {
        nativeLang: loadedNative,
        languages: langSet,
        activeLang: loadedActive,
        passages: loadedPassages,
      };

      setInitialized(true);
    })();
  }, []);

  // Reset the review session whenever the deck changes.
  useEffect(() => {
    setReviewQueue([]);
    setReviewIndex(0);
    setRevealed(false);
    setReviewDone(false);
  }, [activeLang]);

  function showToast(msg) {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2200);
  }

  // One write for all config, so adding a language can't half-save.
  function storageReady() {
    return window.storage && typeof window.storage.set === "function";
  }

  // The storage bridge sometimes rejects on the response rather than the write,
  // so try the known call shapes and then confirm by reading the value back.
  async function attemptSet(key, value) {
    const s = window.storage;
    try {
      return await s.set(key, value, false);
    } catch (e1) {
      try {
        return await s.set(key, value);
      } catch (e2) {
        try {
          return await s.set({ key, value, shared: false });
        } catch (e3) {
          throw e1;
        }
      }
    }
  }

  async function valueLanded(key, value) {
    try {
      const r = await window.storage.get(key, false);
      return !!r && r.value === value;
    } catch (e) {
      return false;
    }
  }

  async function writeKey(key, value) {
    if (!storageReady()) throw new Error("Storage isn't available in this view.");
    let lastError;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await attemptSet(key, value);
        return;
      } catch (e) {
        lastError = e;
        // A rejected promise doesn't always mean the write failed.
        if (await valueLanded(key, value)) return;
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    }
    throw lastError || new Error("Write failed.");
  }

  function makeBackup() {
    return JSON.stringify({
      v: 1,
      savedAt: new Date().toISOString(),
      config: { nativeLang, languages, activeLang, passages },
      vocabulary,
    });
  }

  async function copyBackup() {
    const text = makeBackup();
    setBackupText(text);
    try {
      await navigator.clipboard.writeText(text);
      showToast("Backup copied");
    } catch (e) {
      showToast("Select the text below and copy it");
    }
  }

  function restoreBackup() {
    let parsed;
    try {
      parsed = JSON.parse(restoreText.trim());
    } catch (e) {
      setRestoreMessage("That isn't valid backup text. Paste the whole thing, including the braces.");
      return;
    }
    if (!parsed || !parsed.config || !Array.isArray(parsed.vocabulary)) {
      setRestoreMessage("That text doesn't look like a Marginalia backup.");
      return;
    }
    const c = parsed.config;
    const langs = Array.isArray(c.languages) && c.languages.length ? c.languages : ["Spanish"];
    setNativeLang(c.nativeLang || "English");
    setDraftNative(c.nativeLang || "English");
    setLanguages(langs);
    setActiveLang(langs.includes(c.activeLang) ? c.activeLang : langs[0]);
    setPassages(c.passages || {});
    setVocabulary(parsed.vocabulary);
    configRef.current = {
      nativeLang: c.nativeLang || "English",
      languages: langs,
      activeLang: langs.includes(c.activeLang) ? c.activeLang : langs[0],
      passages: c.passages || {},
    };
    setRestoreText("");
    setRestoreMessage(`Restored ${parsed.vocabulary.length} words across ${langs.length} language${langs.length === 1 ? "" : "s"}.`);
    // If storage has started working again, this will stick on its own.
    saveConfig({});
    saveVocabulary(parsed.vocabulary);
  }

  async function runStorageTest() {
    setStorageTest("Testing…");
    const probe = `probe-${Date.now()}`;
    try {
      await writeKey("diagnostic", probe);
      const back = await window.storage.get("diagnostic", false);
      if (back && back.value === probe) {
        setStorageError("");
        setStorageTest("Storage is working. Your words will persist.");
      } else {
        setStorageTest("Wrote without error, but the value didn't read back.");
      }
    } catch (e) {
      setStorageTest(`Failed: ${(e && e.message) || String(e)}`);
    }
  }

  async function saveConfig(overrides = {}) {
    const next = { ...configRef.current, ...overrides };
    configRef.current = next;
    try {
      await writeKey("config", JSON.stringify(next));
      setStorageError("");
      return true;
    } catch (e) {
      const msg = (e && e.message) || String(e);
      console.error("Storage error", e);
      setStorageError(msg);
      return false;
    }
  }

  async function saveVocabulary(list) {
    try {
      await writeKey("vocabulary", JSON.stringify(list));
      setStorageError("");
      return true;
    } catch (e) {
      const msg = (e && e.message) || String(e);
      console.error("Storage error", e);
      setStorageError(msg);
      return false;
    }
  }

  // -- derived --------------------------------------------------------------
  const accent = accentFor(activeLang);

  const deck = useMemo(
    () => vocabulary.filter((v) => v.lang === activeLang),
    [vocabulary, activeLang]
  );

  const vocabMap = useMemo(() => {
    const m = new Map();
    for (const entry of deck) m.set(entry.key, entry);
    return m;
  }, [deck]);

  const dueWords = useMemo(() => {
    const now = Date.now();
    return deck.filter((v) => new Date(v.nextReview).getTime() <= now);
  }, [deck]);

  const dueByLang = useMemo(() => {
    const now = Date.now();
    const counts = {};
    for (const v of vocabulary) {
      if (new Date(v.nextReview).getTime() <= now) {
        counts[v.lang] = (counts[v.lang] || 0) + 1;
      }
    }
    return counts;
  }, [vocabulary]);

  const passage = passages[activeLang] || null;
  const sentences = useMemo(() => splitSentences(passage ? passage.text : ""), [passage]);

  // -- language management ---------------------------------------------------
  function switchLanguage(lang) {
    setActiveLang(lang);
    setActiveTab("read");
    setSheetOpen(false);
    saveConfig({ activeLang: lang });
  }

  async function addLanguage() {
    const lang = newLang.trim();
    if (!lang || languages.includes(lang)) return;
    const next = [...languages, lang];
    setLanguages(next);
    setActiveLang(lang);
    setActiveTab("read");
    setNewLang("");
    const ok = await saveConfig({ languages: next, activeLang: lang });
    if (ok) showToast(`${lang} added`);
  }

  async function removeLanguage(lang) {
    if (pendingRemove !== lang) {
      setPendingRemove(lang);
      setTimeout(() => setPendingRemove((p) => (p === lang ? null : p)), 4000);
      return;
    }
    const nextLangs = languages.filter((l) => l !== lang);
    const nextVocab = vocabulary.filter((v) => v.lang !== lang);
    const nextPassages = { ...passages };
    delete nextPassages[lang];
    const nextActive = activeLang === lang ? nextLangs[0] : activeLang;

    setLanguages(nextLangs);
    setVocabulary(nextVocab);
    setPassages(nextPassages);
    setActiveLang(nextActive);
    setPendingRemove(null);

    await saveVocabulary(nextVocab);
    await saveConfig({ languages: nextLangs, passages: nextPassages, activeLang: nextActive });
    showToast(`${lang} removed`);
  }

  function saveNative(lang) {
    setDraftNative(lang);
    setNativeLang(lang);
    saveConfig({ nativeLang: lang });
  }

  // -- word interaction ------------------------------------------------------
  async function handleWordClick(word, sentence) {
    const key = word.toLowerCase();
    setSelectedWord({ word, sentence, key });
    setSheetOpen(true);

    const existing = vocabMap.get(key);
    if (existing) {
      setSheetState({ status: "done", entry: existing });
      return;
    }

    setSheetState({ status: "loading" });
    try {
      const result = await translateWord(word, sentence, activeLang, nativeLang);
      const entry = {
        id: `${activeLang}-${key}-${Date.now()}`,
        lang: activeLang,
        word,
        key,
        translation: result.translation || "",
        partOfSpeech: result.partOfSpeech || "",
        note: result.note || "",
        sentence,
        box: 0,
        nextReview: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        reviewCount: 0,
      };
      const next = [entry, ...vocabulary];
      setVocabulary(next);
      saveVocabulary(next);
      setSheetState({ status: "done", entry });
      showToast(`Added to ${activeLang}`);
    } catch (err) {
      setSheetState({ status: "error", message: err.message });
    }
  }

  function removeWord(id) {
    const next = vocabulary.filter((v) => v.id !== id);
    setVocabulary(next);
    saveVocabulary(next);
    showToast("Removed");
    setSheetOpen(false);
  }

  function clearDeck() {
    if (!confirmClear) {
      setConfirmClear(true);
      setTimeout(() => setConfirmClear(false), 4000);
      return;
    }
    const next = vocabulary.filter((v) => v.lang !== activeLang);
    setVocabulary(next);
    saveVocabulary(next);
    setConfirmClear(false);
    showToast(`${activeLang} words cleared`);
  }

  // -- passages --------------------------------------------------------------
  function setPassageFor(lang, value) {
    const next = { ...passages, [lang]: value };
    setPassages(next);
    saveConfig({ passages: next });
  }

  async function handleGeneratePassage() {
    setGenLoading(true);
    setGenError("");
    try {
      const result = await generatePassage(activeLang, genTopic, genLevel);
      setPassageFor(activeLang, result);
      setShowSettings(false);
      setActiveTab("read");
      showToast("New passage ready");
    } catch (e) {
      setGenError(e.message || "Something went wrong. Try again.");
    } finally {
      setGenLoading(false);
    }
  }

  function usePastedText() {
    const text = pasteText.trim();
    if (!text) return;
    setPassageFor(activeLang, { text, source: null });
    setPasteText("");
    setShowSettings(false);
    setActiveTab("read");
  }

  // -- review ----------------------------------------------------------------
  function startReview(all) {
    const queue = all ? [...deck] : [...dueWords];
    setReviewQueue(queue);
    setReviewIndex(0);
    setRevealed(false);
    setReviewDone(queue.length === 0);
  }

  function gradeWord(entry, gotIt) {
    const newBox = gotIt ? Math.min(entry.box + 1, MAX_BOX) : 0;
    const next = new Date();
    next.setDate(next.getDate() + INTERVAL_DAYS[newBox]);
    const updated = {
      ...entry,
      box: newBox,
      nextReview: next.toISOString(),
      reviewCount: entry.reviewCount + 1,
    };
    const nextVocab = vocabulary.map((v) => (v.id === entry.id ? updated : v));
    setVocabulary(nextVocab);
    saveVocabulary(nextVocab);

    if (reviewIndex + 1 >= reviewQueue.length) setReviewDone(true);
    else setReviewIndex((i) => i + 1);
    setRevealed(false);
  }

  function exportCSV() {
    const header = ["language", "word", "translation", "part_of_speech", "note", "sentence", "box_level", "next_review"];
    const rows = deck.map((v) => [
      v.lang, v.word, v.translation, v.partOfSpeech, v.note, v.sentence, v.box, v.nextReview,
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((f) => `"${String(f).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `marginalia-${activeLang.toLowerCase().replace(/\s+/g, "-")}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(`Exported ${activeLang} words`);
  }

  // -- word rendering --------------------------------------------------------
  function renderWordSpan(token, sentence, key) {
    const entry = vocabMap.get(token.toLowerCase());
    const mastered = entry && entry.box >= MAX_BOX;
    const known = entry && !mastered;
    const rot = (hashCode(token) % 3) - 1;
    let extra = {};
    if (known) {
      extra = {
        background: `linear-gradient(105deg, transparent 0%, ${accent.mark} 6%, ${accent.mark} 94%, transparent 100%)`,
        borderRadius: "2px",
        padding: "0 1px",
        transform: `rotate(${rot * 0.6}deg)`,
      };
    } else if (mastered) {
      extra = { borderBottom: `2px solid ${accent.deep}`, paddingBottom: "1px" };
    }
    return (
      <span
        key={key}
        onClick={() => handleWordClick(token, sentence)}
        className="hover:opacity-80 active:opacity-60 transition-opacity"
        style={{ cursor: "pointer", display: "inline-block", ...extra }}
      >
        {token}
      </span>
    );
  }

  if (!initialized) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center" style={{ background: COLORS.paper }}>
        <Loader2 className="animate-spin" size={28} style={{ color: COLORS.inkFaint }} />
      </div>
    );
  }

  return (
    <div
      className="min-h-screen w-full flex justify-center"
      style={{ background: COLORS.paper, fontFamily: FONT_BODY, color: COLORS.ink }}
    >
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600;9..144,700&family=Source+Serif+4:opsz,wght@8..60,400;8..60,600&family=IBM+Plex+Mono:wght@400;500;600&display=swap');
        @keyframes slideUp { from { transform: translateY(100%); } to { transform: translateY(0); } }
        @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes toastIn { from { opacity: 0; transform: translate(-50%, 8px); } to { opacity: 1; transform: translate(-50%, 0); } }
        .sheet-anim { animation: slideUp 0.25s ease-out; }
        .fade-anim { animation: fadeIn 0.2s ease-out; }
        .toast-anim { animation: toastIn 0.2s ease-out; }
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
        @media (prefers-reduced-motion: reduce) {
          .sheet-anim, .fade-anim, .toast-anim { animation: none; }
        }
      `}</style>

      <div className="w-full max-w-xl min-h-screen flex flex-col">
        {/* Header */}
        <div className="px-5 pt-6 pb-3 flex items-start justify-between">
          <div>
            <h1 style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: "1.6rem" }}>Marginalia</h1>
            <p
              style={{
                fontFamily: FONT_MONO,
                fontSize: "0.68rem",
                letterSpacing: "0.08em",
                color: COLORS.inkFaint,
                textTransform: "uppercase",
                marginTop: "2px",
              }}
            >
              one deck per language
            </p>
          </div>
          <button
            onClick={() => setShowSettings(true)}
            aria-label="Settings"
            className="rounded-full p-2 focus:outline-none"
            style={{ background: COLORS.card, border: `1px solid ${COLORS.paperLine}`, color: COLORS.inkSoft }}
          >
            <Settings2 size={18} />
          </button>
        </div>

        {/* Language switcher */}
        <div className="px-5 pb-3 flex gap-1.5 overflow-x-auto no-scrollbar">
          {languages.map((lang) => {
            const a = accentFor(lang);
            const active = lang === activeLang;
            const due = dueByLang[lang] || 0;
            return (
              <button
                key={lang}
                onClick={() => switchLanguage(lang)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full shrink-0 focus:outline-none"
                style={{
                  fontFamily: FONT_MONO,
                  fontSize: "0.75rem",
                  background: active ? a.deep : COLORS.card,
                  color: active ? "#fff" : COLORS.inkSoft,
                  border: `1px solid ${active ? a.deep : COLORS.paperLine}`,
                }}
              >
                <span
                  style={{
                    width: "7px",
                    height: "7px",
                    borderRadius: "50%",
                    background: a.mark,
                    display: "inline-block",
                  }}
                />
                {lang}
                {due > 0 && (
                  <span style={{ opacity: active ? 0.85 : 0.7, fontSize: "0.68rem" }}>{due}</span>
                )}
              </button>
            );
          })}
          <button
            onClick={() => setShowSettings(true)}
            aria-label="Add a language"
            className="flex items-center gap-1 px-3 py-1.5 rounded-full shrink-0 focus:outline-none"
            style={{
              fontFamily: FONT_MONO,
              fontSize: "0.75rem",
              background: "transparent",
              color: COLORS.inkFaint,
              border: `1px dashed ${COLORS.paperLine}`,
            }}
          >
            <Plus size={12} /> language
          </button>
        </div>

        {/* Deck bar */}
        <div
          className="px-5 py-2 flex items-center justify-between"
          style={{ background: COLORS.card, borderTop: `1px solid ${COLORS.paperLine}`, borderBottom: `1px solid ${COLORS.paperLine}` }}
        >
          <span style={{ fontFamily: FONT_MONO, fontSize: "0.72rem", color: COLORS.inkSoft }}>
            {activeLang} → {nativeLang}
          </span>
          <span style={{ fontFamily: FONT_MONO, fontSize: "0.72rem", color: COLORS.inkFaint }}>
            {deck.length} word{deck.length === 1 ? "" : "s"} · {dueWords.length} due
          </span>
        </div>

        {storageError && (
          <div
            className="px-5 py-2.5"
            style={{ background: "#F7E4DF", borderBottom: `1px solid ${COLORS.paperLine}` }}
          >
            <p style={{ fontFamily: FONT_MONO, fontSize: "0.68rem", color: COLORS.rust, lineHeight: 1.5 }}>
              Saving is off — this session only. Export your words before closing.
            </p>
          </div>
        )}

        {/* Tabs */}
        <div className="flex px-5 pt-3 gap-1" style={{ borderBottom: `1px solid ${COLORS.paperLine}` }}>
          {[
            { id: "read", label: "Read", icon: BookOpen },
            { id: "words", label: "Words", icon: BookMarked },
            { id: "review", label: "Review", icon: Repeat2, badge: dueWords.length },
          ].map((tab) => {
            const active = activeTab === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id);
                  if (tab.id === "review") {
                    setReviewDone(false);
                    startReview(false);
                  }
                }}
                className="flex items-center gap-1.5 px-3 py-2 focus:outline-none"
                style={{
                  fontFamily: FONT_MONO,
                  fontSize: "0.78rem",
                  color: active ? COLORS.ink : COLORS.inkFaint,
                  borderBottom: active ? `2px solid ${accent.deep}` : "2px solid transparent",
                  fontWeight: active ? 600 : 400,
                }}
              >
                <Icon size={14} />
                {tab.label}
                {tab.badge > 0 && (
                  <span
                    className="rounded-full flex items-center justify-center"
                    style={{
                      background: accent.deep,
                      color: "#fff",
                      fontSize: "0.62rem",
                      minWidth: "16px",
                      height: "16px",
                      padding: "0 4px",
                    }}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="flex-1 px-5 py-5">
          {activeTab === "read" && (
            <ReadTab
              sentences={sentences}
              renderWordSpan={renderWordSpan}
              activeLang={activeLang}
              source={passage ? passage.source : null}
              onGetPassage={() => setShowSettings(true)}
            />
          )}
          {activeTab === "words" && (
            <WordsTab deck={deck} activeLang={activeLang} accent={accent} onRemove={removeWord} onExport={exportCSV} />
          )}
          {activeTab === "review" && (
            <ReviewTab
              queue={reviewQueue}
              index={reviewIndex}
              revealed={revealed}
              setRevealed={setRevealed}
              done={reviewDone}
              onGrade={gradeWord}
              onStartAll={() => startReview(true)}
              deckSize={deck.length}
              activeLang={activeLang}
              accent={accent}
            />
          )}
        </div>
      </div>

      {/* Word sheet */}
      {sheetOpen && selectedWord && (
        <div className="fixed inset-0 z-40 flex items-end justify-center fade-anim">
          <div className="absolute inset-0" style={{ background: "rgba(43,42,40,0.35)" }} onClick={() => setSheetOpen(false)} />
          <div
            className="sheet-anim relative w-full max-w-xl rounded-t-2xl p-5 pb-7"
            style={{ background: COLORS.card, borderTop: `3px solid ${accent.deep}` }}
          >
            <button
              onClick={() => setSheetOpen(false)}
              className="absolute top-4 right-4 focus:outline-none"
              style={{ color: COLORS.inkFaint }}
              aria-label="Close"
            >
              <X size={18} />
            </button>

            <p style={{ fontFamily: FONT_MONO, fontSize: "0.65rem", color: COLORS.inkFaint, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "8px" }}>
              {activeLang}
            </p>

            {sheetState.status === "loading" && (
              <div className="flex items-center gap-2 py-6" style={{ color: COLORS.inkSoft }}>
                <Loader2 className="animate-spin" size={18} />
                <span style={{ fontFamily: FONT_MONO, fontSize: "0.85rem" }}>Translating "{selectedWord.word}"…</span>
              </div>
            )}

            {sheetState.status === "error" && (
              <div className="py-4">
                <p style={{ color: COLORS.rust, fontFamily: FONT_MONO, fontSize: "0.8rem", lineHeight: 1.5 }}>
                  {sheetState.message || "Couldn't translate that word."}
                </p>
                <button
                  onClick={() => handleWordClick(selectedWord.word, selectedWord.sentence)}
                  className="mt-3 px-3 py-1.5 rounded-lg focus:outline-none"
                  style={{ background: accent.deep, color: "#fff", fontFamily: FONT_MONO, fontSize: "0.78rem" }}
                >
                  Try again
                </button>
              </div>
            )}

            {sheetState.status === "done" && (
              <div>
                <div className="flex items-baseline gap-2 pr-6">
                  <h2 style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: "1.4rem" }}>{sheetState.entry.word}</h2>
                  {sheetState.entry.partOfSpeech && (
                    <span style={{ fontFamily: FONT_MONO, fontSize: "0.68rem", color: COLORS.inkFaint, textTransform: "uppercase" }}>
                      {sheetState.entry.partOfSpeech}
                    </span>
                  )}
                </div>
                <p style={{ fontSize: "1.1rem", marginTop: "4px", color: accent.deep, fontWeight: 600 }}>
                  {sheetState.entry.translation}
                </p>
                {sheetState.entry.note && (
                  <p style={{ fontSize: "0.85rem", fontStyle: "italic", color: COLORS.inkSoft, marginTop: "4px" }}>
                    {sheetState.entry.note}
                  </p>
                )}
                <div
                  className="mt-4 pt-4"
                  style={{ borderTop: `1px solid ${COLORS.paperLine}`, fontSize: "0.92rem", color: COLORS.inkSoft, lineHeight: 1.6 }}
                >
                  <ContextSentence sentence={sheetState.entry.sentence} word={sheetState.entry.word} />
                </div>
                <div className="flex items-center justify-between mt-4">
                  <span style={{ fontFamily: FONT_MONO, fontSize: "0.7rem", color: COLORS.inkFaint }}>
                    {sheetState.entry.box >= MAX_BOX ? "mastered" : `box ${sheetState.entry.box} of ${MAX_BOX}`}
                  </span>
                  <button
                    onClick={() => removeWord(sheetState.entry.id)}
                    className="flex items-center gap-1 focus:outline-none"
                    style={{ color: COLORS.rust, fontFamily: FONT_MONO, fontSize: "0.75rem" }}
                  >
                    <Trash2 size={13} /> remove
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Settings */}
      {showSettings && (
        <div className="fixed inset-0 z-50 overflow-y-auto fade-anim" style={{ background: COLORS.paper }}>
          <div className="max-w-xl mx-auto px-5 py-6">
            <div className="flex items-center justify-between mb-6">
              <h2 style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: "1.3rem" }}>Settings</h2>
              <button onClick={() => setShowSettings(false)} aria-label="Close settings" style={{ color: COLORS.inkFaint }}>
                <X size={20} />
              </button>
            </div>

            {/* Languages */}
            <p style={labelStyle}>My languages</p>
            <div className="flex flex-col gap-2 mb-3">
              {languages.map((lang) => {
                const a = accentFor(lang);
                const count = vocabulary.filter((v) => v.lang === lang).length;
                const pending = pendingRemove === lang;
                return (
                  <div
                    key={lang}
                    className="flex items-center justify-between p-3 rounded-xl"
                    style={{
                      background: COLORS.card,
                      border: `1px solid ${lang === activeLang ? a.deep : COLORS.paperLine}`,
                    }}
                  >
                    <button
                      onClick={() => switchLanguage(lang)}
                      className="flex items-center gap-2 focus:outline-none text-left"
                    >
                      <span style={{ width: "10px", height: "10px", borderRadius: "50%", background: a.mark, display: "inline-block" }} />
                      <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: "1rem" }}>{lang}</span>
                      <span style={{ fontFamily: FONT_MONO, fontSize: "0.68rem", color: COLORS.inkFaint }}>
                        {count} word{count === 1 ? "" : "s"}
                      </span>
                    </button>
                    {languages.length > 1 && (
                      <button
                        onClick={() => removeLanguage(lang)}
                        className="focus:outline-none px-2 py-1 rounded-md"
                        style={{
                          fontFamily: FONT_MONO,
                          fontSize: "0.68rem",
                          color: pending ? "#fff" : COLORS.inkFaint,
                          background: pending ? COLORS.rust : "transparent",
                        }}
                      >
                        {pending ? `delete ${count} words?` : "remove"}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex gap-2 items-end mb-6">
              <div className="flex-1">
                <LanguagePicker id="add-language" value={newLang} onChange={setNewLang} exclude={languages} />
              </div>
              <button
                onClick={addLanguage}
                disabled={!newLang.trim()}
                className="px-4 py-2.5 rounded-lg flex items-center gap-1 focus:outline-none shrink-0"
                style={{
                  background: COLORS.ink,
                  color: COLORS.paper,
                  fontFamily: FONT_MONO,
                  fontSize: "0.78rem",
                  opacity: newLang.trim() ? 1 : 0.4,
                }}
              >
                <Plus size={13} /> Add
              </button>
            </div>

            <div className="mb-6">
              <LanguagePicker
                id="native-language"
                label="Translate everything into"
                value={draftNative}
                onChange={saveNative}
              />
            </div>

            {/* Passage for the active language */}
            <div className="p-4 rounded-xl" style={{ background: COLORS.card, border: `1px solid ${COLORS.paperLine}` }}>
              <p style={{ ...labelStyle, marginBottom: "4px" }}>Reading for {activeLang}</p>
              <p style={{ fontFamily: FONT_MONO, fontSize: "0.66rem", color: COLORS.inkFaint, marginBottom: "12px", lineHeight: 1.5 }}>
                Each language keeps its own passage. Switch languages above to change a different one.
              </p>

              <p style={{ fontFamily: FONT_MONO, fontSize: "0.66rem", color: COLORS.inkFaint, marginBottom: "8px" }}>topic</p>
              <div className="flex flex-wrap gap-1.5 mb-3">
                {TOPICS.map((t) => (
                  <Chip key={t} label={t} active={genTopic === t} onClick={() => setGenTopic(t)} accent={accent.deep} />
                ))}
              </div>

              <p style={{ fontFamily: FONT_MONO, fontSize: "0.66rem", color: COLORS.inkFaint, marginBottom: "8px" }}>level</p>
              <div className="flex flex-wrap gap-1.5 mb-4">
                {LEVELS.map((l) => (
                  <Chip key={l} label={l} active={genLevel === l} onClick={() => setGenLevel(l)} accent={accent.deep} />
                ))}
              </div>

              <button
                onClick={handleGeneratePassage}
                disabled={genLoading}
                className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg focus:outline-none w-full"
                style={{
                  background: accent.deep,
                  color: "#fff",
                  fontFamily: FONT_MONO,
                  fontSize: "0.78rem",
                  opacity: genLoading ? 0.7 : 1,
                }}
              >
                {genLoading ? <Loader2 className="animate-spin" size={14} /> : <Sparkles size={14} />}
                {genLoading ? "Searching for a story…" : `Find a real story in ${activeLang}`}
              </button>
              <p style={{ fontFamily: FONT_MONO, fontSize: "0.66rem", color: COLORS.inkFaint, marginTop: "8px", lineHeight: 1.5 }}>
                Searches the web and rewrites a real story at your level.
              </p>
              {genError && (
                <p style={{ fontFamily: FONT_MONO, fontSize: "0.7rem", color: COLORS.rust, marginTop: "8px", lineHeight: 1.5 }}>
                  {genError}
                </p>
              )}
            </div>

            <label style={{ ...labelStyle, marginTop: "20px" }}>Or paste your own {activeLang} text</label>
            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={6}
              style={{ ...inputStyle, fontFamily: FONT_BODY, resize: "vertical", lineHeight: 1.5 }}
              placeholder={`Paste an article or story in ${activeLang}…`}
            />
            <button
              onClick={usePastedText}
              disabled={!pasteText.trim()}
              className="w-full mt-3 py-3 rounded-xl flex items-center justify-center gap-2 focus:outline-none"
              style={{
                background: COLORS.slate,
                color: "#fff",
                fontFamily: FONT_MONO,
                fontSize: "0.85rem",
                fontWeight: 600,
                opacity: pasteText.trim() ? 1 : 0.4,
              }}
            >
              Read this text <ChevronRight size={15} />
            </button>

            <div className="mt-10 pt-5" style={{ borderTop: `1px solid ${COLORS.paperLine}` }}>
              <p style={labelStyle}>Backup</p>
              <p style={{ fontFamily: FONT_MONO, fontSize: "0.68rem", color: COLORS.inkSoft, lineHeight: 1.6, marginBottom: "10px" }}>
                Copy this text somewhere safe — a note, an email to yourself. Paste it back below to restore every language, word, and review date.
              </p>
              <div className="flex gap-2 mb-3">
                <button
                  onClick={copyBackup}
                  className="px-3 py-2 rounded-lg focus:outline-none"
                  style={{ background: COLORS.ink, color: COLORS.paper, fontFamily: FONT_MONO, fontSize: "0.75rem" }}
                >
                  Copy backup
                </button>
                <button
                  onClick={exportCSV}
                  className="px-3 py-2 rounded-lg focus:outline-none"
                  style={{ background: COLORS.card, border: `1px solid ${COLORS.paperLine}`, color: COLORS.inkSoft, fontFamily: FONT_MONO, fontSize: "0.75rem" }}
                >
                  {activeLang} CSV
                </button>
              </div>
              {backupText && (
                <textarea
                  readOnly
                  value={backupText}
                  onFocus={(e) => e.target.select()}
                  rows={4}
                  style={{ ...inputStyle, fontFamily: FONT_MONO, fontSize: "0.65rem", marginBottom: "12px" }}
                />
              )}

              <p style={{ ...labelStyle, marginTop: "12px" }}>Restore</p>
              <textarea
                value={restoreText}
                onChange={(e) => {
                  setRestoreText(e.target.value);
                  setRestoreMessage("");
                }}
                rows={3}
                style={{ ...inputStyle, fontFamily: FONT_MONO, fontSize: "0.65rem" }}
                placeholder="Paste your backup text here…"
              />
              <button
                onClick={restoreBackup}
                disabled={!restoreText.trim()}
                className="mt-2 px-3 py-2 rounded-lg focus:outline-none"
                style={{
                  background: COLORS.slate,
                  color: "#fff",
                  fontFamily: FONT_MONO,
                  fontSize: "0.75rem",
                  opacity: restoreText.trim() ? 1 : 0.4,
                }}
              >
                Restore
              </button>
              {restoreMessage && (
                <p style={{ fontFamily: FONT_MONO, fontSize: "0.68rem", color: COLORS.inkSoft, marginTop: "8px", lineHeight: 1.5 }}>
                  {restoreMessage}
                </p>
              )}
            </div>

            <div className="mt-10 pt-5" style={{ borderTop: `1px solid ${COLORS.paperLine}` }}>
              <p style={{ fontFamily: FONT_MONO, fontSize: "0.7rem", color: COLORS.inkFaint, marginBottom: "8px" }}>
                Everything is stored only on this device.
              </p>
              {storageError && (
                <div
                  className="p-3 rounded-lg mb-3"
                  style={{ background: "#F7E4DF", border: `1px solid ${COLORS.rust}` }}
                >
                  <p style={{ fontFamily: FONT_MONO, fontSize: "0.66rem", color: COLORS.rust, lineHeight: 1.6 }}>
                    Storage error: {storageError}
                  </p>
                  <p style={{ fontFamily: FONT_MONO, fontSize: "0.66rem", color: COLORS.inkSoft, lineHeight: 1.6, marginTop: "6px" }}>
                    Your words work normally right now but won't survive a reload. Export the CSV to keep them.
                  </p>
                </div>
              )}
              <button
                onClick={runStorageTest}
                className="px-3 py-2 rounded-lg focus:outline-none mb-3"
                style={{
                  background: COLORS.card,
                  border: `1px solid ${COLORS.paperLine}`,
                  color: COLORS.inkSoft,
                  fontFamily: FONT_MONO,
                  fontSize: "0.72rem",
                }}
              >
                Test storage
              </button>
              {storageTest && (
                <p style={{ fontFamily: FONT_MONO, fontSize: "0.68rem", color: COLORS.inkSoft, lineHeight: 1.6, marginBottom: "12px" }}>
                  {storageTest}
                </p>
              )}
              <button
                onClick={clearDeck}
                className="px-3 py-2 rounded-lg focus:outline-none"
                style={{
                  background: confirmClear ? COLORS.rust : "transparent",
                  color: confirmClear ? "#fff" : COLORS.rust,
                  border: `1px solid ${COLORS.rust}`,
                  fontFamily: FONT_MONO,
                  fontSize: "0.78rem",
                }}
              >
                {confirmClear ? "Tap again to confirm" : `Clear ${activeLang} words`}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div
          className="fixed bottom-6 left-1/2 z-50 toast-anim px-4 py-2 rounded-full"
          style={{ background: COLORS.ink, color: COLORS.paper, fontFamily: FONT_MONO, fontSize: "0.78rem" }}
        >
          {toast}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Context sentence
// ---------------------------------------------------------------------------
function ContextSentence({ sentence, word }) {
  const { before, match, after } = splitOnWord(sentence, word);
  if (!match) return <span>{sentence}</span>;
  return (
    <span>
      {before}
      <strong style={{ color: COLORS.ink }}>{match}</strong>
      {after}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Read tab
// ---------------------------------------------------------------------------
function ReadTab({ sentences, renderWordSpan, activeLang, source, onGetPassage }) {
  if (sentences.length === 0) {
    return (
      <div className="py-10 text-center">
        <p style={{ fontFamily: FONT_DISPLAY, fontSize: "1.05rem", marginBottom: "6px" }}>
          No {activeLang} reading yet.
        </p>
        <p style={{ fontFamily: FONT_MONO, fontSize: "0.78rem", color: COLORS.inkFaint, marginBottom: "16px" }}>
          Pull in a real story, or paste your own text.
        </p>
        <button
          onClick={onGetPassage}
          className="px-4 py-2 rounded-lg focus:outline-none"
          style={{ background: COLORS.ink, color: COLORS.paper, fontFamily: FONT_MONO, fontSize: "0.8rem" }}
        >
          Get a passage
        </button>
      </div>
    );
  }

  return (
    <div>
      <p style={{ fontFamily: FONT_MONO, fontSize: "0.72rem", color: COLORS.inkFaint, marginBottom: "14px" }}>
        tap any word to translate & save it
      </p>
      <div style={{ fontSize: "1.15rem", lineHeight: 1.9 }}>
        {sentences.map((sentence, sIdx) => (
          <span key={sIdx}>
            {tokenizeSentence(sentence).map((token, tIdx) =>
              isWordToken(token) ? (
                renderWordSpan(token, sentence, `${sIdx}-${tIdx}`)
              ) : (
                <span key={`${sIdx}-${tIdx}`}>{token}</span>
              )
            )}
          </span>
        ))}
      </div>
      {source && (
        <div className="mt-6 pt-4" style={{ borderTop: `1px solid ${COLORS.paperLine}` }}>
          <SourceLink source={source} />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Words tab
// ---------------------------------------------------------------------------
function WordsTab({ deck, activeLang, accent, onRemove, onExport }) {
  const sorted = [...deck].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  if (deck.length === 0) {
    return (
      <div className="py-10 text-center">
        <p style={{ fontFamily: FONT_MONO, fontSize: "0.85rem", color: COLORS.inkFaint, lineHeight: 1.6 }}>
          No {activeLang} words yet. Words you tap while reading {activeLang} land here — other languages keep their own lists.
        </p>
      </div>
    );
  }

  return (
    <div>
      <button
        onClick={onExport}
        className="flex items-center gap-1.5 mb-4 px-3 py-1.5 rounded-lg focus:outline-none"
        style={{ background: COLORS.card, border: `1px solid ${COLORS.paperLine}`, fontFamily: FONT_MONO, fontSize: "0.75rem", color: COLORS.inkSoft }}
      >
        <Download size={13} /> export {activeLang} as CSV
      </button>
      <div className="flex flex-col gap-2">
        {sorted.map((entry) => (
          <div
            key={entry.id}
            className="p-3 rounded-xl flex items-start justify-between gap-3"
            style={{ background: COLORS.card, border: `1px solid ${COLORS.paperLine}`, borderLeft: `3px solid ${accent.mark}` }}
          >
            <div className="min-w-0">
              <div className="flex items-baseline gap-2 flex-wrap">
                <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: "1.02rem" }}>{entry.word}</span>
                <span style={{ color: accent.deep, fontSize: "0.92rem" }}>{entry.translation}</span>
              </div>
              <p className="truncate" style={{ fontSize: "0.8rem", color: COLORS.inkFaint, marginTop: "2px" }}>
                {entry.sentence}
              </p>
              <div className="flex gap-1 mt-2">
                {Array.from({ length: MAX_BOX }).map((_, i) => (
                  <span
                    key={i}
                    style={{
                      width: "6px",
                      height: "6px",
                      borderRadius: "50%",
                      background: i < entry.box ? accent.deep : COLORS.paperLine,
                      display: "inline-block",
                    }}
                  />
                ))}
              </div>
            </div>
            <button
              onClick={() => onRemove(entry.id)}
              aria-label={`Remove ${entry.word}`}
              style={{ color: COLORS.inkFaint }}
              className="focus:outline-none shrink-0"
            >
              <Trash2 size={15} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Review tab
// ---------------------------------------------------------------------------
function ReviewTab({ queue, index, revealed, setRevealed, done, onGrade, onStartAll, deckSize, activeLang, accent }) {
  if (deckSize === 0) {
    return (
      <div className="py-10 text-center">
        <p style={{ fontFamily: FONT_MONO, fontSize: "0.85rem", color: COLORS.inkFaint, lineHeight: 1.6 }}>
          Save a few {activeLang} words first. Reviews only ever mix words from one language.
        </p>
      </div>
    );
  }

  if (done || queue.length === 0) {
    return (
      <div className="py-10 text-center">
        <p style={{ fontFamily: FONT_DISPLAY, fontSize: "1.1rem", marginBottom: "6px" }}>
          {queue.length === 0 ? `No ${activeLang} words due.` : `${activeLang} reviews done.`}
        </p>
        <p style={{ fontFamily: FONT_MONO, fontSize: "0.78rem", color: COLORS.inkFaint, marginBottom: "16px" }}>
          Switch languages above, or run through the whole deck.
        </p>
        <button
          onClick={onStartAll}
          className="px-4 py-2 rounded-lg focus:outline-none"
          style={{ background: accent.deep, color: "#fff", fontFamily: FONT_MONO, fontSize: "0.8rem" }}
        >
          Review all {deckSize} {activeLang} words
        </button>
      </div>
    );
  }

  const entry = queue[index];
  const { before, match, after } = splitOnWord(entry.sentence, entry.word);

  return (
    <div>
      <p style={{ fontFamily: FONT_MONO, fontSize: "0.72rem", color: COLORS.inkFaint, marginBottom: "14px" }}>
        {activeLang} · {index + 1} of {queue.length}
      </p>
      <div
        className="rounded-2xl p-6"
        style={{ background: COLORS.card, border: `1px solid ${COLORS.paperLine}`, borderTop: `3px solid ${accent.mark}`, minHeight: "220px" }}
      >
        <p style={{ fontSize: "1.05rem", lineHeight: 1.7 }}>
          {before}
          {match ? (
            revealed ? (
              <strong style={{ color: accent.deep }}>{match}</strong>
            ) : (
              <span style={{ borderBottom: `2px dashed ${COLORS.inkFaint}`, color: "transparent", userSelect: "none" }}>
                {match}
              </span>
            )
          ) : null}
          {after}
        </p>

        {revealed && (
          <div className="mt-5 pt-4 fade-anim" style={{ borderTop: `1px solid ${COLORS.paperLine}` }}>
            <p style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: "1.15rem" }}>{entry.word}</p>
            <p style={{ color: accent.deep, fontSize: "1rem", fontWeight: 600, marginTop: "2px" }}>{entry.translation}</p>
            {entry.note && (
              <p style={{ fontSize: "0.82rem", fontStyle: "italic", color: COLORS.inkSoft, marginTop: "4px" }}>{entry.note}</p>
            )}
          </div>
        )}
      </div>

      {!revealed ? (
        <button
          onClick={() => setRevealed(true)}
          className="w-full mt-4 py-3 rounded-xl focus:outline-none"
          style={{ background: COLORS.ink, color: COLORS.paper, fontFamily: FONT_MONO, fontSize: "0.85rem" }}
        >
          Show answer
        </button>
      ) : (
        <div className="flex gap-3 mt-4">
          <button
            onClick={() => onGrade(entry, false)}
            className="flex-1 py-3 rounded-xl focus:outline-none"
            style={{ background: "transparent", border: `1px solid ${COLORS.rust}`, color: COLORS.rust, fontFamily: FONT_MONO, fontSize: "0.82rem" }}
          >
            Still learning
          </button>
          <button
            onClick={() => onGrade(entry, true)}
            className="flex-1 py-3 rounded-xl focus:outline-none"
            style={{ background: COLORS.moss, color: "#fff", fontFamily: FONT_MONO, fontSize: "0.82rem" }}
          >
            Got it
          </button>
        </div>
      )}
    </div>
  );
}
