'use client';

import { useState } from 'react';
import { motion } from 'motion/react';
import { 
  FileCode, 
  CloudLightning, 
  Server, 
  Braces, 
  CheckCircle2,
  Copy,
  Check
} from 'lucide-react';
import CodeViewer from '@/components/CodeViewer';
import { 
  TYPESCRIPT_KERNEL, 
  CLOUDFLARE_WORKER_KERNEL, 
  NODE_SERVICE_KERNEL, 
  PYTHON_PYDANTIC_KERNEL 
} from '@/lib/kernel-versions';

type Runtime = 'typescript' | 'cloudflare' | 'node' | 'python';

const RUNTIMES: { id: Runtime; label: string; icon: any; desc: string; lang: string }[] = [
  { 
    id: 'typescript', 
    label: 'Natural TypeScript', 
    icon: FileCode, 
    desc: 'The core deterministic kernel logic, type-safe and environment-agnostic.',
    lang: 'typescript'
  },
  { 
    id: 'cloudflare', 
    label: 'Cloudflare Workers', 
    icon: CloudLightning, 
    desc: 'Adapted for Edge execution with Env bindings and Request/Response handling.',
    lang: 'typescript'
  },
  { 
    id: 'node', 
    label: 'Node.js Service', 
    icon: Server, 
    desc: 'Wrapped in an Express service with middleware and error handling.',
    lang: 'typescript'
  },
  { 
    id: 'python', 
    label: 'Python / Pydantic', 
    icon: Braces, 
    desc: 'Zero-loss translation using Pydantic models for strict validation.',
    lang: 'python'
  },
];

const CODE_MAP: Record<Runtime, string> = {
  typescript: TYPESCRIPT_KERNEL,
  cloudflare: CLOUDFLARE_WORKER_KERNEL,
  node: NODE_SERVICE_KERNEL,
  python: PYTHON_PYDANTIC_KERNEL,
};

export default function RuntimeExplorer() {
  const [activeRuntime, setActiveRuntime] = useState<Runtime>('typescript');
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(CODE_MAP[activeRuntime]);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex flex-col lg:flex-row gap-8 min-h-[600px]">
      {/* Sidebar Selector */}
      <div className="w-full lg:w-80 flex-shrink-0 space-y-4">
        <div className="space-y-2">
          <h2 className="text-sm font-medium text-white/50 uppercase tracking-wider px-2">Select Runtime</h2>
          <div className="space-y-1">
            {RUNTIMES.map((runtime) => {
              const Icon = runtime.icon;
              const isActive = activeRuntime === runtime.id;
              
              return (
                <button
                  key={runtime.id}
                  onClick={() => setActiveRuntime(runtime.id)}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-left transition-all duration-200 ${
                    isActive 
                      ? 'bg-white/10 text-white shadow-lg ring-1 ring-white/10' 
                      : 'text-white/60 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <Icon className={`w-5 h-5 ${isActive ? 'text-blue-400' : 'text-white/40'}`} />
                  <div>
                    <div className="font-medium text-sm">{runtime.label}</div>
                  </div>
                  {isActive && (
                    <motion.div 
                      layoutId="active-indicator"
                      className="ml-auto w-1.5 h-1.5 rounded-full bg-blue-400 shadow-[0_0_8px_rgba(96,165,250,0.6)]"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-blue-500/5 border border-blue-500/10">
          <h3 className="text-blue-400 text-xs font-bold uppercase tracking-wider mb-2 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            Zero Loss Guarantee
          </h3>
          <p className="text-xs text-blue-200/70 leading-relaxed">
            All runtimes implement the exact same deterministic logic for admission control. 
            The <strong>FORMASystem Kernel</strong> ensures that regardless of the execution environment, 
            the decision to ADMIT, REJECT, or DEFER remains consistent.
          </p>
        </div>
      </div>

      {/* Main Code Area */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-xl font-semibold text-white tracking-tight">
              {RUNTIMES.find(r => r.id === activeRuntime)?.label}
            </h2>
            <p className="text-sm text-white/50 mt-1">
              {RUNTIMES.find(r => r.id === activeRuntime)?.desc}
            </p>
          </div>
          <button
            onClick={handleCopy}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-white/70 hover:text-white text-xs font-medium transition-colors border border-white/5"
          >
            {copied ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copied' : 'Copy Code'}
          </button>
        </div>

        <motion.div
          key={activeRuntime}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
        >
          <CodeViewer 
            code={CODE_MAP[activeRuntime]} 
            language={RUNTIMES.find(r => r.id === activeRuntime)?.lang || 'typescript'} 
          />
        </motion.div>
      </div>
    </div>
  );
}
