import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Sparkles,
  Video,
  History,
  Settings,
  Radio,
  Wand2,
} from 'lucide-react';

interface AppShellProps {
  children: ReactNode;
  wide?: boolean;
}

const navItems = [
  { to: '/character-replacement', label: 'Character Replacement', icon: Wand2 },
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/avatar-studio', label: 'Avatar Studio', icon: Sparkles },
  { to: '/live-call', label: 'Avatar Call', icon: Video },
  { to: '/history', label: 'History', icon: History },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function AppShell({ children, wide = false }: AppShellProps) {
  const location = useLocation();

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex flex-col md:flex-row">
      {/* Sidebar */}
      <aside className="w-full md:w-64 border-b md:border-b-0 md:border-r border-zinc-800/80 bg-zinc-950/80 backdrop-blur-xl flex flex-col shrink-0">
        <div className="h-16 px-5 flex items-center justify-between border-b border-zinc-800/80">
          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-500 to-blue-500 flex items-center justify-center shadow-lg shadow-violet-500/20">
              <Radio className="w-4 h-4 text-white" />
            </div>
            <span className="font-semibold tracking-tight text-sm text-white group-hover:text-violet-300 transition-colors">
              AVATAR LIVE AI
            </span>
          </Link>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-violet-500/10 text-violet-300 border border-violet-500/20">
            vidu-s3
          </span>
        </div>

        <nav className="p-3 flex md:flex-col gap-1 overflow-x-auto">
          {navItems.map((item) => {
            const active = location.pathname === item.to;
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all whitespace-nowrap ${
                  active
                    ? 'bg-gradient-to-r from-violet-600/20 to-blue-600/15 text-white border border-violet-500/30 shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900/70 border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? 'text-violet-400' : 'text-zinc-500'}`} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden md:block mt-auto p-4 border-t border-zinc-800/80">
          <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3.5">
            <p className="text-xs font-medium text-zinc-300">Vidu S3 Real-Time</p>
            <p className="text-[11px] text-zinc-500 mt-1 leading-relaxed">
              WebSocket control + AliRTC media pipeline. Local workspace mode active.
            </p>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 flex flex-col">
        <div
          className={`flex-1 p-4 sm:p-6 lg:p-6 w-full mx-auto ${
            wide ? 'max-w-[1680px]' : 'max-w-7xl'
          }`}
        >
          {children}
        </div>
      </main>
    </div>
  );
}
