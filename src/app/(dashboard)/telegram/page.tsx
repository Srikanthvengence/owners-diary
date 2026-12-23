'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Bot,
  Link,
  Copy,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Info,
  ExternalLink,
  Unlink,
  Check,
} from 'lucide-react';

export default function TelegramPage() {
  const [connected, setConnected] = useState(false);
  const [chatId, setChatId] = useState<string | null>(null);
  const [botUsername, setBotUsername] = useState<string | null>(null);
  const [botConfigured, setBotConfigured] = useState(false);
  const [botError, setBotError] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [deepLink, setDeepLink] = useState<string | null>(null);
  const [expires, setExpires] = useState<number>(0);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchStatus = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch('/api/telegram/connect');
      if (res.ok) {
        const data = await res.json();
        setConnected(Boolean(data.connected));
        setChatId(data.chatId ?? null);
        setBotUsername(data.botUsername ?? null);
        setBotConfigured(Boolean(data.botConfigured));
        setBotError(data.botError ?? null);
        if (data.connected) {
          setCode(null);
          setDeepLink(null);
        }
      }
    } catch {
      if (!silent) setError('Failed to check Telegram bot status');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStatus(false);
  }, [fetchStatus]);

  // Countdown timer and auto-polling while waiting for user to tap /start in Telegram
  useEffect(() => {
    if (!code || connected) return;
    const tickId = setInterval(() => setNowTick(Date.now()), 1000);
    const pollId = setInterval(() => fetchStatus(true), 3000);
    return () => {
      clearInterval(tickId);
      clearInterval(pollId);
    };
  }, [code, connected, fetchStatus]);

  const generateLink = async () => {
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch('/api/telegram/connect', { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setCode(data.code);
        setDeepLink(data.deepLink ?? null);
        if (data.botUsername) setBotUsername(data.botUsername);
        setExpires(Date.now() + (data.expiresInMinutes || 10) * 60 * 1000);
        setNowTick(Date.now());
      } else {
        setError(data.error || 'Failed to generate linking code');
      }
    } catch {
      setError('Network error generating linking code');
    } finally {
      setGenerating(false);
    }
  };

  const disconnect = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/telegram/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'disconnect' }),
      });
      if (res.ok) {
        setConnected(false);
        setChatId(null);
      }
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => {});
  };

  const remainingSec = Math.max(0, Math.floor((expires - nowTick) / 1000));
  const botDisplay = botUsername ? `@${botUsername}` : '@ownersdiary_bot';

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <Bot className="w-6 h-6 text-[#C8A56A]" /> Telegram Bot
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Connect your account to <strong>{botDisplay}</strong> for quick updates, payment recording, and overdue alerts.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => fetchStatus(false)}
            className="flex items-center gap-1.5 px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-md text-xs font-semibold text-gray-700 dark:text-gray-300 hover:border-[#C8A56A]"
            title="Refresh connection status"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {connected ? (
            <button
              onClick={disconnect}
              className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-md text-sm font-semibold hover:bg-red-700"
            >
              <Unlink className="w-4 h-4" /> Disconnect
            </button>
          ) : (
            <button
              onClick={generateLink}
              disabled={generating}
              className="flex items-center gap-2 px-4 py-2 bg-[#C8A56A] text-[#171719] rounded-md text-sm font-semibold hover:bg-[#E3C994] disabled:opacity-50"
            >
              {generating ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Link className="w-4 h-4" />}
              {generating ? 'Generating…' : code ? 'New Code' : 'Connect Bot'}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-500 text-xs">
          {error}
        </div>
      )}

      {!loading && !botConfigured && botError && (
        <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-300 text-xs">
          Bot API notice: {botError}
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div className="flex items-center gap-2 text-gray-500 dark:text-gray-400 text-sm">
          <RefreshCw className="w-4 h-4 animate-spin" /> Checking Telegram bot status…
        </div>
      )}

      {/* Connection status */}
      {!loading && (
        <div
          className={
            connected
              ? 'bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700 rounded-lg p-4'
              : 'bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-700 rounded-lg p-4'
          }
        >
          {connected ? (
            <>
              <p className="flex items-center gap-2 text-green-800 dark:text-green-300 font-medium mb-2">
                <CheckCircle2 className="w-5 h-5" /> Bot Connected ({botDisplay})
              </p>
              <p className="text-sm text-gray-700 dark:text-gray-300">Chat ID: {chatId}</p>
            </>
          ) : (
            <>
              <p className="flex items-center gap-2 text-yellow-800 dark:text-yellow-300 font-medium mb-2">
                <AlertTriangle className="w-5 h-5" /> Not Connected
                {botConfigured && botUsername && (
                  <span className="ml-2 px-2 py-0.5 text-[11px] rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 font-semibold">
                    Bot Online: @{botUsername}
                  </span>
                )}
              </p>
              {code && (
                <div className="mt-3 space-y-3">
                  <p className="text-sm text-gray-700 dark:text-gray-300">
                    Click <strong>Open in Telegram</strong> below or send <code>/start {code}</code> to <strong>{botDisplay}</strong>:
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <code className="px-3 py-1.5 bg-[#171719] text-[#C8A56A] rounded-md text-lg font-mono tracking-wider">
                      /start {code}
                    </code>
                    <button
                      onClick={() => copyToClipboard(`/start ${code}`)}
                      className="flex items-center gap-1.5 px-3 py-1.5 border border-[#C8A56A]/40 rounded-md text-xs font-semibold text-[#C8A56A] hover:bg-[#C8A56A]/10"
                      title="Copy /start command"
                    >
                      {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      {copied ? 'Copied' : 'Copy Command'}
                    </button>
                    {deepLink && (
                      <a
                        href={deepLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1.5 px-4 py-1.5 bg-[#C8A56A] text-[#171719] rounded-md text-xs font-bold hover:bg-[#E3C994]"
                      >
                        <ExternalLink className="w-4 h-4" />
                        Open in Telegram
                      </a>
                    )}
                  </div>
                  {remainingSec > 0 ? (
                    <p className="text-xs text-gray-600 dark:text-gray-400">
                      Waiting for confirmation in Telegram… Expires in {remainingSec}s (auto-refreshing).
                    </p>
                  ) : (
                    <p className="text-xs text-red-500">Code expired — click &quot;New Code&quot; above.</p>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Instructions */}
      <div className="bg-white dark:bg-[#242428] rounded-lg border border-gray-200 dark:border-[#C8A56A]/20 p-5">
        <h2 className="font-semibold text-gray-900 dark:text-white flex items-center gap-2 mb-3">
          <Info className="w-5 h-5 text-[#C8A56A]" /> How to connect
        </h2>
        <ol className="list-decimal list-inside space-y-2 text-sm text-gray-700 dark:text-gray-300">
          <li>Click <strong>Connect Bot</strong> above to generate your 6‑digit linking code.</li>
          <li>Click <strong>Open in Telegram</strong> (or search for <strong>{botDisplay}</strong> in Telegram).</li>
          <li>Tap <strong>Start</strong> or send <code>/start {code || '<code>'}</code> in the Telegram chat.</li>
          <li>This page will automatically show <strong>Bot Connected</strong> within a few seconds.</li>
        </ol>
        <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
          The code is valid for 10 minutes and can be regenerated at any time.
        </p>
      </div>
    </div>
  );
}
