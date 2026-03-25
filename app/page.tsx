'use client';

import React, { useState } from 'react';
import { Shield, Terminal, Zap, CheckCircle, XCircle, Loader2, Database, Lock, Activity } from 'lucide-react';

// --- Types ---
type OSState = 'login' | 'idle' | 'governance_review' | 'executing' | 'completed' | 'error';

// --- Design Tokens (Mapped from circuittelligence_web_visual_standard.jsx) ---
const T = {
  surface0: 'bg-[#050A18]',
  surface1: 'bg-[#0F172A]',
  surface2: 'bg-[#1E293B]',
  borderSubtle: 'border-[#334155]',
  textPri: 'text-[#F8FAFC]',
  textSec: 'text-[#94A3B8]',
  brandGold: 'text-[#C9A94E]',
  signalInfo: 'text-[#3B82F6]',
  signalSuccess: 'text-[#10B981]',
  signalError: 'text-[#EF4444]',
  signalDisabled: 'text-[#475569]',

  // Custom utility classes based on the Sovereign standard
  labelStandard: 'text-[9px] font-bold tracking-[0.2em] text-[#475569] uppercase',
  panelBorder: 'border border-[#334155]',
  inputStandard: 'bg-[#050A18] border border-[#334155] rounded-[4px] text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-[#3B82F6]/50 focus:border-[#3B82F6] transition-all placeholder:text-[#475569]',
};

export default function Home() {
  const [osToken, setOsToken] = useState('');
  const [appState, setAppState] = useState<OSState>('login');
  const [proposalText, setProposalText] = useState('');
  const [logs, setLogs] = useState<{ id: string; timestamp: string; message: string; type: 'info' | 'success' | 'warning' | 'error' }[]>([]);
  const [jsonResponse, setJsonResponse] = useState<any>(null);

  const addLog = (message: string, type: 'info' | 'success' | 'warning' | 'error' = 'info') => {
    setLogs(prev => [...prev, {
      id: Math.random().toString(36).substring(7),
      timestamp: new Date().toLocaleTimeString(),
      message,
      type
    }]);
  };

  // --- 1. THE LOGIN GATE ---
  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!osToken.trim()) {
      addLog('OS_API_TOKEN is required for terminal access.', 'error');
      return;
    }
    setAppState('idle');
    addLog('Operator authenticated. Terminal unlocked.', 'success');
  };

  const handleLogout = () => {
    setOsToken('');
    setAppState('login');
    setLogs([]);
    setJsonResponse(null);
  };

  // --- 2. THE EXECUTION DISPATCH (Wiring the Token) ---
  const dispatchProposal = async () => {
    if (!proposalText.trim()) return;

    setAppState('governance_review');
    setJsonResponse(null);
    addLog(`Dispatching proposal to TURNSTILE perimeter...`, 'info');

    try {
      const response = await fetch('/api/v1/propose', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${osToken}`,
          'X-OS-Token': osToken
        },
        body: JSON.stringify({
          proposal_text: proposalText,
          target_domain: 'execution',
          tenant_id: '6f2f4c0e-6f9d-4b8d-9d7e-2a8d3f6c1b71'
        })
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || data.reason || 'Execution failed');

      addLog('TURNSTILE perimeter cleared. FORMA Kernel analyzing...', 'success');
      setAppState('executing');
      addLog('FORMA Authorization granted. Assembling capabilities...', 'info');

      setJsonResponse(data);
      setAppState('completed');
      addLog('Execution cycle completed. Experience memory updated.', 'success');
    } catch (err: any) {
      setAppState('error');
      addLog(`Pipeline Error: ${err.message}`, 'error');
      setJsonResponse({ error: err.message });
    }
  };

  // --- UI RENDERING ---

  // View 1: Login Gate
  if (appState === 'login') {
    return (
      <div className={`min-h-screen ${T.surface0} ${T.textPri} flex flex-col items-center justify-center p-6 font-mono selection:bg-[#3B82F6]/30`}>
        <div className={`max-w-md w-full ${T.surface1} ${T.panelBorder} rounded-[8px] p-8 shadow-2xl shadow-black/50 relative overflow-hidden`}>
          {/* Decorative Top Accent */}
          <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#C9A94E] to-transparent opacity-50"></div>

          <div className="flex flex-col items-center mb-8 text-center">
            <div className="h-16 w-16 bg-[#050A18] rounded-[8px] flex items-center justify-center mb-4 border border-[#334155] shadow-inner shadow-black/50">
              <Shield className={`w-8 h-8 ${T.brandGold}`} strokeWidth={1.5} />
            </div>
            <h1 className="text-lg font-bold tracking-[0.15em] uppercase text-[#F8FAFC]">Circuittelligence OS</h1>
            <p className={T.labelStandard + " mt-3"}>Operator Terminal Auth Gate</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-5">
            <div>
              <label className={`block mb-2 ${T.labelStandard}`}>Master Token (OS_API_TOKEN)</label>
              <div className="relative">
                <Lock className={`absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 ${T.signalDisabled}`} />
                <input
                  type="password"
                  value={osToken}
                  onChange={(e) => setOsToken(e.target.value)}
                  placeholder="Enter secure token..."
                  className={`w-full py-3 pl-10 pr-4 text-sm ${T.inputStandard}`}
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full bg-[#3B82F6] hover:bg-[#2563EB] text-white font-bold tracking-[0.1em] text-[11px] uppercase py-3 rounded-[4px] transition-all flex items-center justify-center gap-2 shadow-[0_0_15px_rgba(59,130,246,0.3)] hover:shadow-[0_0_20px_rgba(59,130,246,0.5)] border border-[#60A5FA]/30"
            >
              <Zap className="w-4 h-4" />
              Initialize Terminal
            </button>
          </form>

          {logs.length > 0 && (
            <div className="mt-6 p-4 bg-[#EF4444]/10 border border-[#EF4444]/30 rounded-[4px] text-[11px] text-[#EF4444] tracking-wide flex items-start gap-2">
              <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
              {logs[logs.length - 1].message}
            </div>
          )}

          {/* Footer Mark */}
          <div className="mt-8 text-center border-t border-[#334155] pt-4">
            <div className={`text-[9px] tracking-[0.3em] ${T.textSec} uppercase font-bold`}>The Sovereign Interface</div>
          </div>
        </div>
      </div>
    );
  }

  // View 2: Main Dashboard
  return (
    <div className={`min-h-screen ${T.surface0} ${T.textPri} font-mono flex flex-col selection:bg-[#3B82F6]/30`}>
      {/* Header */}
      <header className={`${T.surface1} ${T.panelBorder} border-x-0 border-t-0 px-6 py-4 flex items-center justify-between z-10 shadow-md shadow-black/20`}>
        <div className="flex items-center gap-4">
          <div className="w-8 h-8 bg-[#050A18] border border-[#334155] rounded-[4px] flex items-center justify-center">
            <Activity className={`w-4 h-4 ${T.brandGold}`} />
          </div>
          <div>
            <h1 className="font-bold tracking-[0.15em] uppercase text-[12px] text-[#F8FAFC]">Circuittelligence OS</h1>
            <div className={T.labelStandard}>Runtime Explorer</div>
          </div>
        </div>
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2 text-[#10B981] bg-[#10B981]/10 px-3 py-1.5 rounded-[4px] border border-[#10B981]/20 font-bold tracking-widest text-[9px] uppercase shadow-[0_0_10px_rgba(16,185,129,0.1)]">
            <div className="w-1.5 h-1.5 rounded-full bg-[#10B981] animate-pulse"></div>
            System Online
          </div>
          <button onClick={handleLogout} className={`text-[10px] tracking-[0.1em] uppercase font-bold ${T.textSec} hover:text-[#F8FAFC] transition-colors flex items-center gap-1.5`}>
            <Lock className="w-3 h-3" /> Terminate
          </button>
        </div>
      </header>

      {/* Main Layout */}
      <main className="flex-1 flex overflow-hidden">

        {/* Left Column: Input & Logs */}
        <div className={`w-1/2 border-r border-[#334155] flex flex-col ${T.surface1}`}>

          {/* Dispatch Area */}
          <div className={`p-6 border-b border-[#334155] shrink-0 ${T.surface1}`}>
            <div className="flex items-center justify-between mb-4">
              <h2 className={T.labelStandard}>Execute Proposal</h2>
              <div className="text-[9px] text-[#475569] uppercase tracking-wider font-bold">Input Field</div>
            </div>

            <textarea
              value={proposalText}
              onChange={(e) => setProposalText(e.target.value)}
              placeholder="Enter operational intent... (e.g., 'Deploy updated worker to production')"
              className={`w-full h-32 p-4 text-sm resize-none mb-4 ${T.inputStandard}`}
              disabled={appState === 'governance_review' || appState === 'executing'}
            />

            <button
              onClick={dispatchProposal}
              disabled={!proposalText.trim() || appState === 'governance_review' || appState === 'executing'}
              className={`w-full font-bold tracking-[0.1em] text-[11px] uppercase py-3.5 rounded-[4px] transition-all flex items-center justify-center gap-2 border
                ${(appState === 'governance_review' || appState === 'executing')
                  ? 'bg-[#1E293B] border-[#334155] text-[#94A3B8] cursor-not-allowed'
                  : !proposalText.trim()
                    ? 'bg-[#050A18] border-[#334155] text-[#475569] cursor-not-allowed'
                    : 'bg-[#C9A94E] hover:bg-[#B49542] text-[#050A18] border-[#E8CA75] shadow-[0_0_15px_rgba(201,169,78,0.2)] hover:shadow-[0_0_20px_rgba(201,169,78,0.4)]'
                }`}
            >
              {(appState === 'governance_review' || appState === 'executing') ? (
                <><Loader2 className="w-4 h-4 animate-spin" /> Processing Pipeline...</>
              ) : (
                <><Database className="w-4 h-4" /> Dispatch to HUB</>
              )}
            </button>
          </div>

          {/* Execution Log */}
          <div className={`flex-1 overflow-auto p-6 ${T.surface0}`}>
            <h2 className={`${T.labelStandard} mb-4 flex items-center gap-2`}>
              <Terminal className="w-3 h-3" /> System Ledger
            </h2>
            <div className="space-y-3">
              {logs.map(log => (
                <div key={log.id} className="flex items-start gap-3 text-xs leading-relaxed">
                  <span className={`${T.signalDisabled} shrink-0 text-[10px] mt-0.5`}>[{log.timestamp}]</span>

                  {log.type === 'info' && <Terminal className={`w-3.5 h-3.5 ${T.signalInfo} mt-0.5 shrink-0`} />}
                  {log.type === 'success' && <CheckCircle className={`w-3.5 h-3.5 ${T.signalSuccess} mt-0.5 shrink-0`} />}
                  {log.type === 'error' && <XCircle className={`w-3.5 h-3.5 ${T.signalError} mt-0.5 shrink-0`} />}

                  <span className={`
                    ${log.type === 'error' ? T.signalError : ''}
                    ${log.type === 'success' ? T.signalSuccess : ''}
                    ${log.type === 'info' ? T.textPri : ''}
                  `}>
                    {log.message}
                  </span>
                </div>
              ))}
              {logs.length === 0 && (
                <div className={`text-[11px] ${T.signalDisabled} italic`}>Awaiting dispatch instructions...</div>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: JSON Telemetry Visualization */}
        <div className={`w-1/2 flex flex-col ${T.surface0} overflow-hidden`}>
          <div className={`px-6 py-4 border-b border-[#334155] ${T.surface1} flex items-center justify-between shrink-0`}>
            <h2 className={T.labelStandard}>Pipeline Output (KOSMOS Intent)</h2>
            {appState === 'completed' && (
              <span className="text-[9px] font-bold tracking-widest text-[#10B981] px-2 py-1 bg-[#10B981]/10 rounded-[4px] border border-[#10B981]/20 uppercase">
                200 OK
              </span>
            )}
          </div>
          <div className="flex-1 overflow-auto p-6 relative">
            {jsonResponse ? (
              <pre className={`text-[11px] leading-relaxed ${T.signalInfo} whitespace-pre-wrap`}>
                {JSON.stringify(jsonResponse, null, 2)}
              </pre>
            ) : (
              <div className="absolute inset-6 flex items-center justify-center border border-dashed border-[#334155] rounded-[4px] bg-[#0F172A]/50">
                <div className={`text-[11px] font-bold tracking-[0.1em] uppercase ${T.signalDisabled}`}>
                  {appState === 'governance_review' ? 'Waiting on FORMA Kernel...' :
                    appState === 'executing' ? 'HUB is executing capabilities...' :
                      'No output payload generated yet'}
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
