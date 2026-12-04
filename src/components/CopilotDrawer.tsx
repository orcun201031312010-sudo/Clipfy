import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Brain,
  FileUp,
  Loader2,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import type { Campaign } from '../../shared/types';
import { api } from '../lib/api';

interface CopilotDrawerProps {
  open: boolean;
  campaign: Campaign | null;
  onClose: () => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  modelUsed?: string;
}

const QUICK_PROMPTS = [
  'Write 5 viral 3-sec hooks',
  'Generate compliant caption',
  'Summarize prohibited rules',
];

export function CopilotDrawer({
  open,
  campaign,
  onClose,
}: CopilotDrawerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [highThinking, setHighThinking] = useState(true);
  const [loading, setLoading] = useState(false);
  const [analyzingFile, setAnalyzingFile] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendPrompt(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    setError(null);
    const userMsg: ChatMessage = {
      id: `m_${Date.now()}_u`,
      role: 'user',
      text: trimmed,
    };
    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInput('');
    setLoading(true);

    try {
      const res = await api.copilotChat({
        campaignId: campaign?.id,
        message: trimmed,
        history: nextMessages.map((m) => ({ role: m.role, text: m.text })),
        highThinking,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `m_${Date.now()}_a`,
          role: 'assistant',
          text: res.reply,
          modelUsed: res.modelUsed,
        },
      ]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gemini Copilot failed to respond.'
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setError(null);
    setAnalyzingFile(true);

    const promptText =
      input.trim() ||
      `Analyze ${file.name} and extract actionable hooks, compliance rules, or key findings.`;

    setMessages((prev) => [
      ...prev,
      {
        id: `m_${Date.now()}_fu`,
        role: 'user',
        text: `[Uploaded ${file.name}] ${promptText}`,
      },
    ]);
    setInput('');

    try {
      const res = await api.analyzeFile(file, promptText, campaign?.id);
      setMessages((prev) => [
        ...prev,
        {
          id: `m_${Date.now()}_fa`,
          role: 'assistant',
          text: res.analysis,
          modelUsed: res.modelUsed,
        },
      ]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'File analysis failed.'
      );
    } finally {
      setAnalyzingFile(false);
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm"
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.aside
            initial={{ x: '100%', opacity: 0.8 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: '100%', opacity: 0.8 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            aria-label="AI Copilot Drawer"
            className="fixed inset-y-0 right-0 z-50 w-[360px] max-w-[92vw] bg-[#121216]/95 backdrop-blur-2xl border-l border-white/10 flex flex-col h-screen shadow-[-16px_0_48px_rgba(0,0,0,0.65)]"
          >
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-[#06B6D4]/15 border border-[#06B6D4]/30 flex items-center justify-center text-[#06B6D4] shrink-0">
                  <Sparkles className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-[#FAFAFA] truncate">
                    AI Copilot
                  </h2>
                  <p className="text-[11px] text-[#71717A] truncate">
                    {campaign ? campaign.title : 'Global Creator Assistant'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Copilot"
                className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/10 cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* High Thinking Toggle + Quick Prompt Chips */}
            <div className="p-4 border-b border-white/10 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs text-[#A1A1AA] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={highThinking}
                    onChange={(e) => setHighThinking(e.target.checked)}
                    className="rounded border-white/15 bg-[#09090B] accent-[#06B6D4]"
                  />
                  <Brain className="w-3.5 h-3.5 text-[#06B6D4]" />
                  <span>High Thinking Mode</span>
                </label>
                <span className="text-[11px] text-[#71717A]">
                  {highThinking ? 'Deep Reasoning' : 'Fast Lite'}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {QUICK_PROMPTS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    disabled={loading || analyzingFile}
                    onClick={() => sendPrompt(chip)}
                    className="px-2.5 py-1 rounded-md bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-xs text-[#FAFAFA] transition-colors cursor-pointer"
                  >
                    {chip}
                  </button>
                ))}
              </div>

              {/* Multimodal Doc & Video Analyzer */}
              <label className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#09090B]/80 hover:bg-white/[0.06] border border-white/10 text-xs font-medium text-[#06B6D4] cursor-pointer transition-colors">
                {analyzingFile ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileUp className="w-3.5 h-3.5" />
                )}
                <span>
                  {analyzingFile
                    ? 'Analyzing File with Gemini...'
                    : 'Analyze Brief Doc or Video (.pdf, .docx, .xlsx, .pptx, .mp4)'}
                </span>
                <input
                  type="file"
                  accept=".pdf,.docx,.xlsx,.pptx,.txt,.mp4,.mov,.webm"
                  onChange={handleFileUpload}
                  className="sr-only"
                />
              </label>
            </div>

            {/* Chat Transcript */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.length === 0 ? (
                <div className="py-12 text-center">
                  <p className="text-xs text-[#71717A]">
                    Ask anything about this brief
                  </p>
                </div>
              ) : (
                messages.map((m) => (
                  <motion.div
                    key={m.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2 }}
                    className={`p-3.5 rounded-xl text-xs whitespace-pre-wrap break-words ${
                      m.role === 'user'
                        ? 'bg-white/[0.06] border border-white/15 text-[#FAFAFA] ml-6'
                        : 'bg-[#09090B]/85 border border-white/10 text-[#FAFAFA] mr-2'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] text-[#71717A] mb-1">
                      <span>{m.role === 'user' ? 'You' : 'Clipfy Copilot'}</span>
                      {m.modelUsed && <span>{m.modelUsed}</span>}
                    </div>
                    {m.text}
                  </motion.div>
                ))
              )}

              {(loading || analyzingFile) && (
                <div className="p-3 rounded-xl bg-[#09090B]/85 border border-white/10 flex items-center gap-2 text-xs text-[#A1A1AA]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#06B6D4]" />
                  <span>Thinking through campaign context...</span>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-[#F43F5E]/10 border border-[#F43F5E]/30 text-xs text-[#F43F5E]"
                >
                  {error}
                </div>
              )}
            </div>

            {/* Prompt Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendPrompt(input);
              }}
              className="p-4 border-t border-white/10 flex items-center gap-2"
            >
              <label htmlFor="copilot-input" className="sr-only">
                Ask AI Copilot
              </label>
              <input
                id="copilot-input"
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask Copilot about this brief..."
                className="flex-1 px-3.5 py-2 rounded-lg bg-[#09090B]/90 border border-white/10 focus:border-[#06B6D4] focus:outline-none text-xs text-[#FAFAFA]"
              />
              <button
                type="submit"
                disabled={loading || analyzingFile || !input.trim()}
                aria-label="Send prompt"
                className="p-2 rounded-lg bg-[#06B6D4] hover:bg-[#0891B2] disabled:opacity-50 text-[#09090B] cursor-pointer transition-colors"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
