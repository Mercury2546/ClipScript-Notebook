"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Check,
  Clock,
  Code2,
  Copy,
  Download,
  Edit3,
  FileText,
  Headphones,
  HelpCircle,
  Link2,
  Loader2,
  Maximize2,
  MessageSquare,
  Moon,
  Network,
  PenTool,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  Sparkles,
  Sun,
  Trash2,
  Type,
  Upload,
  Video,
  Wrench,
  X,
} from "lucide-react";
import MarkdownWithTimestamps from "@/components/MarkdownWithTimestamps";
import MermaidView from "@/components/MermaidView";

type NotebookMeta = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  source_count: number;
};

type SourceItem = {
  id: string;
  notebook_id: string;
  title: string;
  kind: string;
  url: string;
  method: string;
  content: string;
  active: boolean;
  created_at: string;
};

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
};

type StudioOutput = {
  id: string;
  kind: "summary" | "mindmap" | "podcast";
  skill: string;
  content: string;
  audio_file: string;
  created_at: string;
};

type NotebookDetail = {
  id: string;
  title: string;
  sources: SourceItem[];
  messages: ChatMessage[];
  studio_outputs: StudioOutput[];
};

type SkillMeta = {
  name: string;
  icon: string;
  description: string;
};

function extractYoutubeId(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname.includes("youtu.be")) return u.pathname.slice(1).split("/")[0] || null;
    if (u.searchParams.get("v")) return u.searchParams.get("v");
  } catch {
    return null;
  }
  return null;
}

function parseTimestampSec(ts: string): number {
  const parts = ts.split(":").map(Number);
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function SkillIcon({ name }: { name: string }) {
  if (name.includes("Tech")) return <Code2 className="w-4 h-4 text-red-600" />;
  if (name.includes("Content")) return <PenTool className="w-4 h-4 text-red-600" />;
  if (name.includes("Quiz")) return <HelpCircle className="w-4 h-4 text-red-600" />;
  if (name.includes("Custom")) return <Wrench className="w-4 h-4 text-red-600" />;
  return <BookOpen className="w-4 h-4 text-red-600" />;
}

export default function HomePage() {
  const [notebooks, setNotebooks] = useState<NotebookMeta[]>([]);
  const [currentNbId, setCurrentNbId] = useState<string>("");
  const [detail, setDetail] = useState<NotebookDetail | null>(null);

  const [skills, setSkills] = useState<SkillMeta[]>([]);
  const [geminiModels, setGeminiModels] = useState<string[]>(["gemini-3.5-flash-lite"]);
  const [ollamaModels, setOllamaModels] = useState<string[]>([]);

  // Settings
  const [showSettings, setShowSettings] = useState(false);
  const [provider, setProvider] = useState<"gemini" | "ollama">("gemini");
  const [apiKey, setApiKey] = useState("");
  const [geminiModel, setGeminiModel] = useState("gemini-3.5-flash-lite");
  const [ollamaModel, setOllamaModel] = useState("qwen2.5:3b");
  const [whisperSize, setWhisperSize] = useState("small");
  const [whisperLang, setWhisperLang] = useState("th");

  // Source input
  const [inputMode, setInputMode] = useState<"youtube" | "file" | "text">("youtube");
  const [ytUrl, setYtUrl] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [textTitle, setTextTitle] = useState("");
  const [textBody, setTextBody] = useState("");

  // Skill & output preferences
  const [language, setLanguage] = useState<"ภาษาไทย" | "English">("ภาษาไทย");
  const [detailLevel, setDetailLevel] = useState<"สรุปละเอียด" | "สรุปกระชับ">("สรุปละเอียด");
  const [selectedSkill, setSelectedSkill] = useState("Study & Summary Agent");
  const [customSkill, setCustomSkill] = useState("");

  // Workspace UI
  const [activeTab, setActiveTab] = useState<"summary" | "mindmap" | "transcript" | "chat">("summary");
  const [selectedSourceId, setSelectedSourceId] = useState<string>("");
  const [videoStartSec, setVideoStartSec] = useState(0);
  const [transcriptSearch, setTranscriptSearch] = useState("");
  const [chatInput, setChatInput] = useState("");

  // Loading & feedback
  const [busySource, setBusySource] = useState(false);
  const [busyStudio, setBusyStudio] = useState<string | null>(null);
  const [busyChat, setBusyChat] = useState(false);
  const [errorBanner, setErrorBanner] = useState("");
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [showMindmapModal, setShowMindmapModal] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [largeFont, setLargeFont] = useState(false);
  const [showSkillMenu, setShowSkillMenu] = useState(false);
  const [showNbMenu, setShowNbMenu] = useState(false);

  const loadHealth = useCallback(async () => {
    const res = await fetch("/api/health");
    if (!res.ok) return;
    const data = await res.json();
    setSkills(data.skills || []);
    if (data.gemini_models?.length) {
      setGeminiModels(data.gemini_models);
      setGeminiModel(data.gemini_models[0]);
    }
    if (data.ollama_models?.length) {
      setOllamaModels(data.ollama_models);
      setOllamaModel(data.ollama_models[0]);
    }
  }, []);

  const loadNotebooks = useCallback(
    async (selectId?: string) => {
      const res = await fetch("/api/notebooks");
      if (!res.ok) return;
      const list: NotebookMeta[] = await res.json();
      setNotebooks(list);
      const target = selectId || currentNbId || list[0]?.id;
      if (target) setCurrentNbId(target);
    },
    [currentNbId]
  );

  const loadDetail = useCallback(
    async (nbId: string) => {
      if (!nbId) return;
      const res = await fetch(`/api/notebooks/${nbId}`);
      if (!res.ok) return;
      const d: NotebookDetail = await res.json();
      setDetail(d);
      if (d.sources.length > 0 && !d.sources.some((s) => s.id === selectedSourceId)) {
        setSelectedSourceId(d.sources[0].id);
      }
    },
    [selectedSourceId]
  );

  useEffect(() => {
    loadHealth();
    loadNotebooks();
  }, [loadHealth, loadNotebooks]);

  useEffect(() => {
    if (currentNbId) loadDetail(currentNbId);
  }, [currentNbId, loadDetail]);

  const activeVideoSource = useMemo(() => {
    if (!detail) return null;
    return (
      detail.sources.find((s) => s.id === selectedSourceId) ||
      detail.sources.find((s) => s.url) ||
      detail.sources[0] ||
      null
    );
  }, [detail, selectedSourceId]);

  const latestSummary = useMemo(
    () => detail?.studio_outputs.find((o) => o.kind === "summary") || null,
    [detail]
  );
  const latestMindmap = useMemo(
    () => detail?.studio_outputs.find((o) => o.kind === "mindmap") || null,
    [detail]
  );
  const latestPodcast = useMemo(
    () => detail?.studio_outputs.find((o) => o.kind === "podcast") || null,
    [detail]
  );

  async function handleCreateNotebook() {
    const name = window.prompt("ตั้งชื่อ Notebook ใหม่:", "โปรเจกต์ใหม่");
    if (!name?.trim()) return;
    const res = await fetch("/api/notebooks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: name.trim() }),
    });
    if (res.ok) {
      const nb: NotebookMeta = await res.json();
      await loadNotebooks(nb.id);
    }
  }

  async function handleRenameNotebook() {
    if (!detail) return;
    const name = window.prompt("เปลี่ยนชื่อ Notebook:", detail.title);
    if (!name?.trim()) return;
    await fetch(`/api/notebooks/${detail.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: name.trim() }),
    });
    await loadNotebooks(detail.id);
    await loadDetail(detail.id);
  }

  async function handleDeleteNotebook() {
    if (!detail || notebooks.length <= 1) return;
    if (!window.confirm(`ลบ Notebook "${detail.title}" ใช่ไหม?`)) return;
    await fetch(`/api/notebooks/${detail.id}`, { method: "DELETE" });
    setCurrentNbId("");
    await loadNotebooks();
  }

  async function handleAddSource() {
    if (!currentNbId) return;
    setErrorBanner("");
    setBusySource(true);
    try {
      let res: Response;
      if (inputMode === "youtube") {
        if (!ytUrl.trim()) return;
        res = await fetch(`/api/notebooks/${currentNbId}/sources/youtube`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: ytUrl.trim(), whisper_size: whisperSize, whisper_lang: whisperLang }),
        });
      } else if (inputMode === "file") {
        if (!uploadFile) return;
        const fd = new FormData();
        fd.append("file", uploadFile);
        fd.append("whisper_size", whisperSize);
        fd.append("whisper_lang", whisperLang);
        res = await fetch(`/api/notebooks/${currentNbId}/sources/file`, {
          method: "POST",
          body: fd,
        });
      } else {
        if (!textBody.trim()) return;
        res = await fetch(`/api/notebooks/${currentNbId}/sources/text`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: textTitle.trim() || "ข้อความที่วาง", content: textBody }),
        });
      }

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "เพิ่มแหล่งข้อมูลไม่สำเร็จ");
      }
      const created: SourceItem = await res.json();
      setYtUrl("");
      setUploadFile(null);
      setTextTitle("");
      setTextBody("");
      setSelectedSourceId(created.id);
      await loadDetail(currentNbId);
      await loadNotebooks(currentNbId);
    } catch (e: unknown) {
      setErrorBanner(e instanceof Error ? e.message : String(e));
    } finally {
      setBusySource(false);
    }
  }

  async function handleRunStudio(kind: "summary" | "mindmap" | "podcast") {
    if (!currentNbId) return;
    setErrorBanner("");
    setBusyStudio(kind);
    try {
      const res = await fetch(`/api/notebooks/${currentNbId}/studio`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          skill: selectedSkill,
          custom_skill: customSkill,
          language,
          detail_level: detailLevel,
          provider,
          api_key: apiKey,
          gemini_model: geminiModel,
          ollama_model: ollamaModel,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "AI ประมวลผลไม่สำเร็จ");
      }
      await loadDetail(currentNbId);
      if (kind === "summary") setActiveTab("summary");
      if (kind === "mindmap") setActiveTab("mindmap");
    } catch (e: unknown) {
      setErrorBanner(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyStudio(null);
    }
  }

  async function handleSendChat() {
    if (!currentNbId || !chatInput.trim()) return;
    const q = chatInput.trim();
    setChatInput("");
    setErrorBanner("");
    setBusyChat(true);
    try {
      const res = await fetch(`/api/notebooks/${currentNbId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: q,
          skill: selectedSkill,
          custom_skill: customSkill,
          provider,
          api_key: apiKey,
          gemini_model: geminiModel,
          ollama_model: ollamaModel,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "ส่งคำถามไม่สำเร็จ");
      }
      await loadDetail(currentNbId);
    } catch (e: unknown) {
      setErrorBanner(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyChat(false);
    }
  }

  function handleExportMarkdown() {
    if (!detail) return;
    const md = [
      `# ${detail.title}`,
      latestSummary ? `\n## สรุป (${latestSummary.skill})\n\n${latestSummary.content}` : "",
      latestMindmap ? `\n## Mindmap\n\n${latestMindmap.content}` : "",
      ...detail.sources.map((s) => `\n---\n\n## Source: ${s.title} (${s.method})\n\n${s.content}`),
    ].join("\n");
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${detail.title.replace(/\s+/g, "_")}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const ytEmbedId = activeVideoSource?.url ? extractYoutubeId(activeVideoSource.url) : null;
  const activeCount = detail?.sources.filter((s) => s.active).length || 0;
  const readMinutes = latestSummary ? Math.max(1, Math.round(latestSummary.content.length / 900)) : 0;

  return (
    <div className={`min-h-screen flex flex-col bg-[#F8FAFC] ${darkMode ? "theme-dark" : ""}`}>
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 surface-card">
        <div className="max-w-[1520px] mx-auto px-4 h-14 flex items-center justify-between gap-3">
          {/* Left: Brand + Notebook Switcher */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center gap-2 shrink-0">
              <div className="w-8 h-8 rounded-lg bg-red-600 flex items-center justify-center text-white">
                <Play className="w-4 h-4 fill-white" />
              </div>
              <span className="text-base font-bold tracking-tight text-slate-900">ClipScript</span>
            </div>

            <div className="flex items-center gap-1 pl-3 border-l border-slate-200">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowNbMenu(!showNbMenu)}
                  className="flex items-center gap-2 text-xs sm:text-sm font-medium bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl px-3 py-1.5 text-slate-800 max-w-[200px] sm:max-w-[240px] surface-subtle transition-colors"
                >
                  <BookOpen className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span className="truncate">
                    {notebooks.find((n) => n.id === currentNbId)?.title || "Notebook"}
                  </span>
                  <span className="text-[11px] text-slate-400 shrink-0">
                    ({notebooks.find((n) => n.id === currentNbId)?.source_count ?? 0})
                  </span>
                  <span className="text-slate-400 text-[10px] shrink-0">▼</span>
                </button>

                {showNbMenu && (
                  <div className="absolute left-0 mt-2 w-64 bg-white rounded-2xl border border-slate-200 shadow-lg p-1.5 z-50 surface-card">
                    <div className="max-h-60 overflow-y-auto space-y-0.5">
                      {notebooks.map((nb) => {
                        const active = nb.id === currentNbId;
                        return (
                          <button
                            key={nb.id}
                            type="button"
                            onClick={() => {
                              setCurrentNbId(nb.id);
                              setShowNbMenu(false);
                            }}
                            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-colors ${
                              active ? "bg-red-50/80 text-red-700 font-semibold" : "hover:bg-slate-50 text-slate-800"
                            }`}
                          >
                            <span className="truncate">{nb.title}</span>
                            <span className="text-[11px] text-slate-400 ml-2 shrink-0">
                              {nb.source_count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="border-t border-slate-100 mt-1 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setShowNbMenu(false);
                          handleCreateNotebook();
                        }}
                        className="w-full flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-red-600 hover:bg-red-50/60"
                      >
                        <Plus className="w-3.5 h-3.5" /> สร้าง Notebook ใหม่
                      </button>
                    </div>
                  </div>
                )}
              </div>
              <button
                onClick={handleCreateNotebook}
                title="สร้าง Notebook ใหม่"
                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 surface-subtle"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={handleRenameNotebook}
                title="เปลี่ยนชื่อ Notebook"
                className="hidden sm:inline-flex p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
              {notebooks.length > 1 && (
                <button
                  onClick={handleDeleteNotebook}
                  title="ลบ Notebook นี้"
                  className="hidden sm:inline-flex p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-red-50 text-slate-500 hover:text-red-600"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Center: AI Skill + Language + Detail */}
          <div className="hidden xl:flex items-center gap-2">
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowSkillMenu(!showSkillMenu)}
                className="flex items-center gap-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-800 surface-subtle transition-colors"
              >
                <SkillIcon name={selectedSkill} />
                <span>{selectedSkill}</span>
                <span className="text-slate-400 text-[10px]">▼</span>
              </button>

              {showSkillMenu && (
                <div className="absolute left-0 mt-2 w-80 bg-white rounded-2xl border border-slate-200 shadow-lg p-1.5 z-50 surface-card">
                  {skills.map((s) => {
                    const active = s.name === selectedSkill;
                    return (
                      <button
                        key={s.name}
                        type="button"
                        onClick={() => {
                          setSelectedSkill(s.name);
                          setShowSkillMenu(false);
                        }}
                        className={`w-full text-left flex items-start gap-2.5 p-2.5 rounded-xl transition-colors ${
                          active ? "bg-red-50/80 text-red-700" : "hover:bg-slate-50 text-slate-800"
                        }`}
                      >
                        <div className="mt-0.5 shrink-0">
                          <SkillIcon name={s.name} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold">{s.name}</div>
                          <div className="text-[11px] text-slate-500 leading-snug">{s.description}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex bg-slate-100 p-0.5 rounded-xl text-xs font-medium">
              {(["ภาษาไทย", "English"] as const).map((lang) => (
                <button
                  key={lang}
                  onClick={() => setLanguage(lang)}
                  className={`px-2.5 py-1 rounded-lg ${
                    language === lang ? "bg-white text-slate-900 shadow-xs" : "text-slate-500"
                  }`}
                >
                  {lang}
                </button>
              ))}
            </div>

            <div className="flex bg-slate-100 p-0.5 rounded-xl text-xs font-medium">
              {(["สรุปละเอียด", "สรุปกระชับ"] as const).map((lvl) => (
                <button
                  key={lvl}
                  onClick={() => setDetailLevel(lvl)}
                  className={`px-2.5 py-1 rounded-lg ${
                    detailLevel === lvl ? "bg-white text-slate-900 shadow-xs" : "text-slate-500"
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          {/* Right: Export & Settings */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setDarkMode(!darkMode)}
              title={darkMode ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด"}
              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 surface-subtle"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              onClick={handleExportMarkdown}
              disabled={!detail || detail.sources.length === 0}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">ส่งออก Markdown</span>
            </button>
            <button
              onClick={() => setShowSettings(!showSettings)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Settings className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">ตั้งค่า AI</span>
            </button>
          </div>
        </div>
      </header>

      {/* Custom Skill Prompt Bar */}
      {selectedSkill === "Custom Skill" && (
        <div className="bg-red-50/60 border-b border-red-200/70 surface-subtle">
          <div className="max-w-[1520px] mx-auto px-4 py-2.5 flex items-center gap-2.5">
            <Wrench className="w-4 h-4 text-red-600 shrink-0" />
            <input
              value={customSkill}
              onChange={(e) => setCustomSkill(e.target.value)}
              placeholder="พิมพ์คำสั่ง Custom AI Skill ของคุณเอง เช่น สรุปละเอียดสำหรับคนไม่ชอบดูคลิป พร้อมอธิบายโค้ดทีละขั้นตอน..."
              className="flex-1 rounded-xl border border-red-200 bg-white px-3.5 py-2 text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-red-500/20"
            />
          </div>
        </div>
      )}

      {/* Settings Drawer */}
      {showSettings && (
        <div className="bg-white border-b border-slate-200 shadow-sm">
          <div className="max-w-[1520px] mx-auto px-4 py-4 grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">AI Provider</label>
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value as "gemini" | "ollama")}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="gemini">Gemini API (Cloud)</option>
                <option value="ollama">Ollama (Offline บนเครื่อง)</option>
              </select>
            </div>
            {provider === "gemini" ? (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Gemini API Key (เว้นว่างได้ถ้าตั้งใน .env)
                  </label>
                  <input
                    type="password"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder="ใช้ค่าจาก backend/.env อัตโนมัติ"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Gemini Model</label>
                  <select
                    value={geminiModel}
                    onChange={(e) => setGeminiModel(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    {geminiModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Ollama Model</label>
                {ollamaModels.length > 0 ? (
                  <select
                    value={ollamaModel}
                    onChange={(e) => setOllamaModel(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    {ollamaModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={ollamaModel}
                    onChange={(e) => setOllamaModel(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                )}
              </div>
            )}
            <div className="flex items-center gap-2">
              <div className="flex-1">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Whisper (Offline)</label>
                <select
                  value={whisperSize}
                  onChange={(e) => setWhisperSize(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="base">base</option>
                  <option value="small">small (แนะนำ)</option>
                  <option value="medium">medium</option>
                </select>
              </div>
              <div className="flex-1">
                <label className="block text-xs font-semibold text-slate-600 mb-1">ภาษาเสียง</label>
                <select
                  value={whisperLang}
                  onChange={(e) => setWhisperLang(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="th">ไทย</option>
                  <option value="en">English</option>
                  <option value="auto">Auto</option>
                </select>
              </div>
              <button
                onClick={() => setShowSettings(false)}
                className="mt-5 p-2 rounded-lg border border-slate-200 hover:bg-slate-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main 3-Pane Studio */}
      <main className="max-w-[1520px] w-full mx-auto px-4 py-4 flex-1 flex flex-col gap-3">
        {errorBanner && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-sm text-red-700 flex items-center justify-between">
            <span>{errorBanner}</span>
            <button onClick={() => setErrorBanner("")}>
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start flex-1">
          {/* ── PANE 1 (Left, 3 cols): Sources Manager ── */}
          <aside className="lg:col-span-3 lg:sticky lg:top-20 bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-4 surface-card">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                แหล่งข้อมูล ({detail?.sources.length || 0})
              </h2>
              <span className="text-[11px] font-medium text-slate-500">
                เปิดใช้งาน {activeCount}
              </span>
            </div>

            {/* Add Source Box */}
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-2.5">
              <div className="grid grid-cols-3 gap-1 bg-slate-200/60 p-0.5 rounded-lg text-[11px] font-semibold">
                {[
                  { id: "youtube", label: "YouTube", icon: Link2 },
                  { id: "file", label: "ไฟล์", icon: Upload },
                  { id: "text", label: "ข้อความ", icon: FileText },
                ].map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.id}
                      onClick={() => setInputMode(m.id as typeof inputMode)}
                      className={`flex items-center justify-center gap-1 py-1.5 rounded-md transition-all ${
                        inputMode === m.id ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      {m.label}
                    </button>
                  );
                })}
              </div>

              {inputMode === "youtube" && (
                <input
                  value={ytUrl}
                  onChange={(e) => setYtUrl(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleAddSource()}
                  placeholder="วางลิงก์ YouTube..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-red-500/20"
                />
              )}
              {inputMode === "file" && (
                <input
                  type="file"
                  accept=".mp4,.mov,.mkv,.webm,.avi,.mp3,.m4a,.wav,.pdf,.txt,.md"
                  onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px]"
                />
              )}
              {inputMode === "text" && (
                <div className="space-y-1.5">
                  <input
                    value={textTitle}
                    onChange={(e) => setTextTitle(e.target.value)}
                    placeholder="ชื่อหัวข้อ"
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                  <textarea
                    value={textBody}
                    onChange={(e) => setTextBody(e.target.value)}
                    placeholder="วางข้อความ..."
                    rows={3}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              )}

              <button
                onClick={handleAddSource}
                disabled={busySource}
                className="w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {busySource ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                {busySource ? "กำลังดึงข้อมูล..." : "เพิ่มแหล่งข้อมูล"}
              </button>
            </div>

            {/* Sources List */}
            {!detail?.sources.length ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                ยังไม่มีแหล่งข้อมูล เพิ่มคลิป YouTube หรือไฟล์ด้านบนได้เลย
              </p>
            ) : (
              <div className="space-y-2 max-h-[460px] overflow-y-auto pr-0.5">
                {detail.sources.map((src) => (
                  <div
                    key={src.id}
                    className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border transition-colors ${
                      selectedSourceId === src.id
                        ? "border-red-200 bg-red-50/40"
                        : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={src.active}
                        onChange={async (e) => {
                          await fetch(`/api/sources/${src.id}`, {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ active: e.target.checked }),
                          });
                          loadDetail(currentNbId);
                        }}
                        className="accent-red-600 w-3.5 h-3.5 shrink-0"
                      />
                      <button
                        onClick={() => {
                          setSelectedSourceId(src.id);
                          setVideoStartSec(0);
                        }}
                        className="text-left min-w-0 flex-1"
                      >
                        <p className="text-xs font-semibold text-slate-800 truncate">{src.title}</p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {src.kind} • {src.method}
                        </p>
                      </button>
                    </div>
                    <button
                      onClick={async () => {
                        await fetch(`/api/sources/${src.id}`, { method: "DELETE" });
                        loadDetail(currentNbId);
                        loadNotebooks(currentNbId);
                      }}
                      className="p-1 text-slate-400 hover:text-red-600 rounded-md shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </aside>

          {/* ── PANE 2 (Center, 6 cols): Reading & Chat Workspace ── */}
          <section className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col min-h-[640px] surface-card">
            {/* Center Tabs */}
            <div className="px-5 pt-3 border-b border-slate-200 flex items-center justify-between gap-2 overflow-x-auto">
              <div className="flex items-center gap-5">
                {[
                  { id: "summary", label: "สรุปเนื้อหา", icon: Sparkles },
                  { id: "mindmap", label: "Mindmap", icon: Network },
                  { id: "transcript", label: "ถอดความทั้งหมด", icon: FileText },
                  { id: "chat", label: "ถาม-ตอบจากคลิป", icon: MessageSquare },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setActiveTab(tab.id as typeof activeTab)}
                      className={`pb-3 flex items-center gap-1.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
                        isActive
                          ? "border-red-600 text-slate-900"
                          : "border-transparent text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-5 flex-1 flex flex-col">
              {activeTab === "summary" && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-50 border border-red-200 text-red-600 text-xs font-semibold">
                        <SkillIcon name={latestSummary?.skill || selectedSkill} />
                        {latestSummary?.skill || selectedSkill}
                      </span>
                      {readMinutes > 0 && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-xs font-medium surface-subtle">
                          <Clock className="w-3 h-3" /> อ่าน ~{readMinutes} นาที
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setLargeFont(!largeFont)}
                        title="สลับขนาดตัวอักษร"
                        className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${
                          largeFont
                            ? "border-red-200 bg-red-50 text-red-600"
                            : "border-slate-200 hover:bg-slate-50 text-slate-600 surface-subtle"
                        }`}
                      >
                        <Type className="w-3.5 h-3.5" />
                        {largeFont ? "ใหญ่" : "ปกติ"}
                      </button>
                      {latestSummary && (
                        <button
                          onClick={async () => {
                            await navigator.clipboard.writeText(latestSummary.content);
                            setCopiedSummary(true);
                            setTimeout(() => setCopiedSummary(false), 1800);
                          }}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 surface-subtle"
                        >
                          {copiedSummary ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 text-slate-500" />
                          )}
                          {copiedSummary ? "คัดลอกแล้ว" : "คัดลอก Markdown"}
                        </button>
                      )}
                    </div>
                  </div>

                  {busyStudio === "summary" ? (
                    <div className="space-y-4 py-4 animate-pulse">
                      <div className="flex items-center gap-2 text-xs font-semibold text-red-600">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        AI Agent กำลังสรุปเนื้อหา{detailLevel === "สรุปละเอียด" ? "และแคปภาพประกอบจากคลิป" : ""}...
                      </div>
                      <div className="h-5 bg-slate-200 rounded-md w-2/3" />
                      <div className="h-4 bg-slate-100 rounded-md w-full" />
                      <div className="h-4 bg-slate-100 rounded-md w-5/6" />
                      <div className="h-44 bg-slate-100 rounded-xl w-full" />
                      <div className="h-4 bg-slate-100 rounded-md w-4/5" />
                    </div>
                  ) : !latestSummary ? (
                    <div className="py-20 text-center text-slate-400 text-sm">
                      กดปุ่ม <strong className="text-slate-700">ถอดความและสรุป</strong> ในแผง Studio ด้านขวาเพื่อให้ AI Agent วิเคราะห์เนื้อหา
                    </div>
                  ) : (
                    <article className={`markdown-body ${largeFont ? "markdown-large" : ""}`}>
                      <MarkdownWithTimestamps
                        content={latestSummary.content}
                        canSeek={!!ytEmbedId}
                        onSeek={(sec) => setVideoStartSec(sec)}
                      />
                    </article>
                  )}
                </div>
              )}

              {activeTab === "mindmap" && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                    <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                      <Network className="w-4 h-4 text-red-600" /> แผนภาพ Mindmap สรุปโครงสร้างความรู้
                    </span>
                    {latestMindmap && (
                      <button
                        onClick={() => setShowMindmapModal(true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
                      >
                        <Maximize2 className="w-3.5 h-3.5" /> ขยายเต็มจอ
                      </button>
                    )}
                  </div>
                  {!latestMindmap ? (
                    <div className="py-20 text-center text-slate-400 text-sm">
                      กดปุ่ม <strong className="text-slate-700">สร้าง Mindmap</strong> ในแผง Studio ด้านขวา
                    </div>
                  ) : (
                    <div className="rounded-xl border border-slate-200 p-4 bg-slate-50/50">
                      <MermaidView chart={latestMindmap.content} />
                    </div>
                  )}
                </div>
              )}

              {activeTab === "transcript" && (
                <div className="space-y-3">
                  {!activeVideoSource ? (
                    <p className="text-sm text-slate-400 text-center py-16">ยังไม่มีข้อความที่ถอดได้</p>
                  ) : (
                    <>
                      <div className="flex items-center gap-2">
                        <div className="relative flex-1">
                          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                          <input
                            value={transcriptSearch}
                            onChange={(e) => setTranscriptSearch(e.target.value)}
                            placeholder="ค้นหาคำในบทความ/คลิป..."
                            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm"
                          />
                        </div>
                        <button
                          onClick={() => {
                            const blob = new Blob([activeVideoSource.content], { type: "text/plain;charset=utf-8" });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement("a");
                            a.href = url;
                            a.download = `${activeVideoSource.title.slice(0, 40)}.txt`;
                            a.click();
                            URL.revokeObjectURL(url);
                          }}
                          className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-slate-50"
                        >
                          <Download className="w-3.5 h-3.5" /> .txt
                        </button>
                      </div>

                      <div className="max-h-[520px] overflow-y-auto space-y-1.5 pr-1 text-xs leading-relaxed text-slate-700">
                        {activeVideoSource.content
                          .split("\n")
                          .filter((l) =>
                            transcriptSearch.trim()
                              ? l.toLowerCase().includes(transcriptSearch.toLowerCase())
                              : true
                          )
                          .map((line, i) => {
                            const m = line.match(/^\[(\d{1,2}:\d{2}(?::\d{2})?)\]\s*(.*)$/);
                            if (m && ytEmbedId) {
                              return (
                                <div key={i} className="flex items-start gap-2 py-0.5">
                                  <button
                                    onClick={() => setVideoStartSec(parseTimestampSec(m[1]))}
                                    className="shrink-0 px-1.5 py-0.5 rounded bg-slate-100 hover:bg-red-50 text-red-600 font-mono text-[11px]"
                                  >
                                    {m[1]}
                                  </button>
                                  <span>{m[2]}</span>
                                </div>
                              );
                            }
                            return <p key={i}>{line}</p>;
                          })}
                      </div>
                    </>
                  )}
                </div>
              )}

              {activeTab === "chat" && (
                <div className="flex flex-col h-[540px]">
                  <div className="flex items-center justify-between pb-2 mb-3 border-b border-slate-100">
                    <span className="text-xs font-semibold text-slate-500">
                      ถาม-ตอบจากแหล่งข้อมูลที่เปิดใช้งาน ({activeCount} รายการ)
                    </span>
                    {detail?.messages.length ? (
                      <button
                        onClick={async () => {
                          await fetch(`/api/notebooks/${currentNbId}/chat`, { method: "DELETE" });
                          loadDetail(currentNbId);
                        }}
                        className="text-xs text-slate-400 hover:text-red-600"
                      >
                        ล้างแชต
                      </button>
                    ) : null}
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                    {!detail?.messages.length && (
                      <p className="text-sm text-slate-400 text-center py-20">
                        ถามอะไรก็ได้เกี่ยวกับคลิปและเอกสารใน Notebook นี้
                      </p>
                    )}
                    {detail?.messages.map((m) => (
                      <div
                        key={m.id}
                        className={`p-3.5 rounded-2xl text-sm ${
                          m.role === "user"
                            ? "bg-slate-900 text-white ml-10"
                            : "bg-slate-50 border border-slate-200 text-slate-800 mr-6"
                        }`}
                      >
                        <div className={m.role === "user" ? "text-sm leading-relaxed" : "markdown-body"}>
                          <MarkdownWithTimestamps
                            content={m.content}
                            canSeek={!!ytEmbedId}
                            onSeek={(sec) => setVideoStartSec(sec)}
                          />
                        </div>
                      </div>
                    ))}
                    {busyChat && (
                      <div className="flex items-center gap-2 text-xs text-slate-500 p-2">
                        <Loader2 className="w-4 h-4 animate-spin text-red-600" /> กำลังค้นคำตอบจากแหล่งข้อมูล...
                      </div>
                    )}
                  </div>

                  <div className="pt-3 mt-2 border-t border-slate-100 flex gap-2">
                    <input
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleSendChat()}
                      placeholder="ถามเจาะลึกเกี่ยวกับคลิปหรือเอกสาร..."
                      className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-red-500/20"
                    />
                    <button
                      onClick={handleSendChat}
                      disabled={busyChat || !chatInput.trim()}
                      className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white disabled:opacity-40"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* ── PANE 3 (Right, 3 cols): Video Player + Studio Dock ── */}
          <aside className="lg:col-span-3 lg:sticky lg:top-20 space-y-4">
            {/* Embedded Video Card */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden surface-card">
              {ytEmbedId ? (
                <div className="aspect-video bg-black">
                  <iframe
                    key={`${ytEmbedId}_${videoStartSec}`}
                    src={`https://www.youtube.com/embed/${ytEmbedId}?start=${videoStartSec}&autoplay=${videoStartSec > 0 ? 1 : 0}`}
                    className="w-full h-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              ) : (
                <div className="aspect-video bg-slate-50 flex flex-col items-center justify-center text-slate-400 p-4 text-center">
                  <Video className="w-8 h-8 mb-1.5 text-slate-300" />
                  <p className="text-xs font-medium text-slate-600">
                    {activeVideoSource ? activeVideoSource.title : "YouTube Video Player"}
                  </p>
                </div>
              )}
              {activeVideoSource && (
                <div className="p-3 border-t border-slate-100">
                  <p className="text-xs font-semibold text-slate-900 line-clamp-2">{activeVideoSource.title}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {activeVideoSource.kind} • {activeVideoSource.method}
                  </p>
                </div>
              )}
            </div>

            {/* Studio Actions Card */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-3 surface-card">
              <h3 className="text-sm font-bold text-slate-900">Studio AI Actions</h3>

              {/* Compact skill/lang controls for smaller screens */}
              <div className="xl:hidden space-y-2">
                <select
                  value={selectedSkill}
                  onChange={(e) => setSelectedSkill(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold"
                >
                  {skills.map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <button
                onClick={() => handleRunStudio("summary")}
                disabled={!!busyStudio || !detail?.sources.length}
                className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-40 shadow-xs"
              >
                {busyStudio === "summary" ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4" />
                )}
                ถอดความและสรุป
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => handleRunStudio("mindmap")}
                  disabled={!!busyStudio || !detail?.sources.length}
                  className="py-2 px-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 disabled:opacity-40"
                >
                  {busyStudio === "mindmap" ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Network className="w-3.5 h-3.5 text-red-600" />
                  )}
                  Mindmap
                </button>
                <button
                  onClick={() => handleRunStudio("podcast")}
                  disabled={!!busyStudio || !detail?.sources.length}
                  className="py-2 px-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 disabled:opacity-40"
                >
                  {busyStudio === "podcast" ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Headphones className="w-3.5 h-3.5 text-red-600" />
                  )}
                  Podcast
                </button>
              </div>

              {/* Audio Overview Player inside Studio Dock */}
              {latestPodcast && (
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <p className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                    <Headphones className="w-3.5 h-3.5 text-red-600" /> Audio Overview
                  </p>
                  {latestPodcast.audio_file && (
                    <audio controls className="w-full h-9" src={`/audio/${latestPodcast.audio_file}`} />
                  )}
                  <details className="text-[11px] text-slate-600">
                    <summary className="cursor-pointer font-medium text-slate-500 hover:text-slate-800">
                      ดูสคริปต์บทสนทนา
                    </summary>
                    <div className="mt-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 whitespace-pre-wrap max-h-48 overflow-y-auto">
                      {latestPodcast.content}
                    </div>
                  </details>
                </div>
              )}
            </div>
          </aside>
        </div>
      </main>

      {showMindmapModal && latestMindmap && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowMindmapModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-5xl max-h-[90vh] overflow-auto p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Network className="w-4 h-4 text-red-600" /> Mindmap สรุปภาพรวม
              </h3>
              <button
                onClick={() => setShowMindmapModal(false)}
                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <MermaidView chart={latestMindmap.content} />
          </div>
        </div>
      )}
    </div>
  );
}
