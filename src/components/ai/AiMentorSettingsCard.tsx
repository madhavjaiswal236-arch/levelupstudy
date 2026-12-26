import React, { useEffect, useState } from 'react';
import { Card } from '../ui/card';
import {
  BrainCircuit,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldCheck,
  Trash2,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import {
  AI_CONFIG_CHANGED_EVENT,
  cleanClientApiKey,
  clearCachedDailyBriefing,
  clearGeminiApiKey,
  getAiMentorConfig,
  getStoredGeminiApiKey,
  maskApiKey,
  saveGeminiApiKey,
  updateAiMentorConfig,
} from '../../lib/ai/aiConfigStore';
import { testGeminiApiKey } from '../../lib/ai/aiMentorClient';

export function AiMentorSettingsCard() {
  const [savedKey, setSavedKey] = useState<string>(() => getStoredGeminiApiKey());
  const [keyInput, setKeyInput] = useState<string>(() => getStoredGeminiApiKey());
  const [showKey, setShowKey] = useState(false);
  const [enabled, setEnabled] = useState<boolean>(() => getAiMentorConfig().enabled);
  const [lastModelUsed, setLastModelUsed] = useState<string | null>(() => getAiMentorConfig().lastModelUsed);
  const [lastVerifiedAt, setLastVerifiedAt] = useState<number | null>(() => getAiMentorConfig().lastVerifiedAt);

  const [isTesting, setIsTesting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  useEffect(() => {
    const syncState = () => {
      const k = getStoredGeminiApiKey();
      const cfg = getAiMentorConfig();
      setSavedKey(k);
      setEnabled(cfg.enabled);
      setLastModelUsed(cfg.lastModelUsed);
      setLastVerifiedAt(cfg.lastVerifiedAt);
    };
    window.addEventListener(AI_CONFIG_CHANGED_EVENT, syncState);
    return () => window.removeEventListener(AI_CONFIG_CHANGED_EVENT, syncState);
  }, []);

  const hasSavedKey = savedKey.length >= 20;

  const handleSaveAndTest = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = cleanClientApiKey(keyInput);
    if (!cleaned) {
      setFeedback({ type: 'error', text: 'Paste your Gemini API key from Google AI Studio before saving.' });
      return;
    }

    setKeyInput(cleaned);
    setIsTesting(true);
    setFeedback(null);
    try {
      const res = await testGeminiApiKey(cleaned);
      saveGeminiApiKey(cleaned);
      updateAiMentorConfig({
        enabled: true,
        lastVerifiedAt: Date.now(),
        lastModelUsed: res.modelUsed,
      });
      setSavedKey(cleaned);
      setEnabled(true);
      setLastModelUsed(res.modelUsed);
      setLastVerifiedAt(Date.now());
      setShowKey(false);
      setFeedback({
        type: 'success',
        text: `Connected successfully using ${res.modelUsed}. AI Mentor & Floating Chatbot are now active.`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Connection test failed. Verify your Gemini API key and try again.',
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleSaveWithoutTest = () => {
    const cleaned = cleanClientApiKey(keyInput);
    if (cleaned.length < 20) {
      setFeedback({ type: 'error', text: 'API key appears incomplete. Paste the full Gemini API key.' });
      return;
    }
    setKeyInput(cleaned);
    saveGeminiApiKey(cleaned);
    updateAiMentorConfig({ enabled: true });
    setSavedKey(cleaned);
    setEnabled(true);
    setShowKey(false);
    setFeedback({
      type: 'info',
      text: 'Key saved on this device for your profile. Click Save & Test Key to verify live access.',
    });
  };

  const handleToggleEnabled = () => {
    const next = !enabled;
    updateAiMentorConfig({ enabled: next });
    setEnabled(next);
    setFeedback({
      type: 'info',
      text: next
        ? 'AI Mentor mode enabled. Your daily briefing and floating chatbot will use Gemini.'
        : 'AI Mentor paused. The app will use the deterministic Offline Mentor until re-enabled.',
    });
  };

  const handleClearKey = () => {
    clearGeminiApiKey();
    setSavedKey('');
    setKeyInput('');
    setLastModelUsed(null);
    setLastVerifiedAt(null);
    setFeedback({
      type: 'info',
      text: 'Gemini API key removed from this device. Offline Mentor remains active.',
    });
  };

  const handleResetDailyCache = () => {
    clearCachedDailyBriefing();
    window.dispatchEvent(new CustomEvent(AI_CONFIG_CHANGED_EVENT));
    setFeedback({
      type: 'info',
      text: 'Daily briefing cache cleared. Your next Dashboard visit will generate a fresh AI analysis.',
    });
  };

  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <span className="text-xs font-mono font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
          03. AI Mentor &amp; Gemini API Key
        </span>
      </div>

      <Card className="p-6 bg-white dark:bg-slate-950 border-slate-200/90 dark:border-slate-800/80 shadow-sm rounded-2xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-900">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 shrink-0">
              <BrainCircuit className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Gemini AI Mentor &amp; Floating Chatbot
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                Connect your own Gemini API key to synthesize all 80+ offline telemetry metrics into daily David Goggins coaching and open the draggable AI Mentor chatbot.
              </p>
              <div className="flex items-center flex-wrap gap-x-2 gap-y-1 mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                <span className={hasSavedKey && enabled ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-slate-600 dark:text-slate-300 font-medium'}>
                  {hasSavedKey ? (enabled ? 'AI Mentor enabled' : 'AI Mode Paused') : 'Offline Mentor Active'}
                </span>
                {lastModelUsed && hasSavedKey && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{lastModelUsed}</span>
                  </>
                )}
                {lastVerifiedAt && hasSavedKey && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Verified {new Date(lastVerifiedAt).toLocaleDateString()}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {hasSavedKey && (
            <button
              type="button"
              onClick={handleToggleEnabled}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                enabled
                  ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-500'
                  : 'bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
              }`}
            >
              {enabled ? 'AI Active (Click to Pause)' : 'Resume AI Mode'}
            </button>
          )}
        </div>

        <form onSubmit={handleSaveAndTest} className="space-y-4">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="gemini-api-key-input"
                className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5"
              >
                <KeyRound className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                Your Gemini API Key
              </label>
              {hasSavedKey && (
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                  Saved: {maskApiKey(savedKey)}
                </span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <input
                  id="gemini-api-key-input"
                  type={showKey ? 'text' : 'password'}
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  placeholder="AIzaSy..."
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl pl-3.5 pr-11 py-2.5 text-sm font-mono text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-cyan-500 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((s) => !s)}
                  aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              <button
                type="submit"
                disabled={isTesting}
                className="px-4 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isTesting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Testing...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Save &amp; Test Key
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center flex-wrap gap-2">
              <button
                type="button"
                onClick={handleSaveWithoutTest}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-400 transition-colors whitespace-nowrap cursor-pointer"
              >
                Save without testing
              </button>
              {hasSavedKey && (
                <>
                  <button
                    type="button"
                    onClick={handleResetDailyCache}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-400 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Refresh Today&apos;s Briefing
                  </button>
                  <button
                    type="button"
                    onClick={handleClearKey}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-500/5 border border-rose-500/20 hover:bg-rose-500/15 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    Remove Key
                  </button>
                </>
              )}
            </div>

            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noreferrer"
              className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline whitespace-nowrap"
            >
              Get a Gemini API key
            </a>
          </div>
        </form>

        {feedback && (
          <div
            className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
              feedback.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                : feedback.type === 'error'
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                  : 'bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            {feedback.type === 'success' && <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />}
            {feedback.type === 'error' && <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />}
            {feedback.type === 'info' && <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-cyan-500" />}
            <span className="leading-relaxed">{feedback.text}</span>
          </div>
        )}

        <div className="pt-3 border-t border-slate-100 dark:border-slate-900 flex items-start gap-2.5 text-xs text-slate-500 dark:text-slate-400">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Your key is saved locally in this browser for your profile until you remove it or delete your account. Testing sends it through our server to Google Gemini. AI requests also send your study context and chat messages. Both the key and local chat history are excluded from cloud sync and backups. Use Offline Mentor to keep study context on this device.
          </p>
        </div>
      </Card>
    </div>
  );
}
