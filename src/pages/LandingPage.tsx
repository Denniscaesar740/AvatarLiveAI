import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Cpu,
  Mic,
  Radio,
  ShieldCheck,
  Sparkles,
  Video,
  Waves,
} from 'lucide-react';

export function LandingPage() {
  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex flex-col">
      {/* Navigation */}
      <header className="sticky top-0 z-40 border-b border-zinc-800/70 bg-[#09090b]/80 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-500 to-blue-500 flex items-center justify-center shadow-lg shadow-violet-500/20">
              <Radio className="w-4 h-4 text-white" />
            </div>
            <span className="font-semibold tracking-tight text-white">AVATAR LIVE AI</span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm text-zinc-400">
            <a href="#features" className="hover:text-white transition-colors">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-white transition-colors">
              How It Works
            </a>
            <Link to="/dashboard" className="hover:text-white transition-colors">
              Dashboard
            </Link>
            <Link to="/history" className="hover:text-white transition-colors">
              History
            </Link>
          </nav>

          <div className="flex items-center gap-3">
            <Link
              to="/avatar-studio"
              className="hidden sm:inline-flex items-center px-3.5 py-2 rounded-lg text-sm font-medium text-zinc-300 hover:text-white hover:bg-zinc-900 transition-colors"
            >
              Avatar Studio
            </Link>
            <Link
              to="/live-call"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 text-white shadow-lg shadow-violet-500/20 transition-all"
            >
              Start Talking
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden pt-16 pb-24 sm:pt-24 sm:pb-32">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-violet-600/20 via-blue-600/5 to-transparent" />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-7">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-zinc-900/90 border border-zinc-800 text-xs text-zinc-300">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Powered by Vidu Avatar Real-Time Edition (<span className="font-mono text-violet-300">vidu-s3</span>)
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white leading-[1.08]">
              Meet Your AI.{' '}
              <span className="bg-gradient-to-r from-violet-400 via-blue-400 to-cyan-300 bg-clip-text text-transparent">
                Face-to-Face.
              </span>{' '}
              In Real Time.
            </h1>

            <p className="text-base sm:text-lg text-zinc-400 leading-relaxed max-w-xl">
              Upload a reference portrait, configure your AI persona and voice, and engage in
              low-latency, bidirectional voice and video conversations streamed directly from Vidu S3.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                to="/character-replacement"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl text-sm font-semibold bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 text-white shadow-xl shadow-violet-600/25 transition-all"
              >
                <Sparkles className="w-4 h-4" />
                Character Replacement Pro
              </Link>
              <Link
                to="/avatar-studio"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl text-sm font-semibold bg-zinc-900 hover:bg-zinc-800 text-zinc-100 border border-zinc-800 transition-all"
              >
                <Video className="w-4 h-4 text-blue-400" />
                Avatar Studio
              </Link>
            </div>
          </div>

          {/* Large Avatar Preview Card */}
          <div className="lg:col-span-6">
            <div className="relative rounded-2xl border border-zinc-800/90 bg-zinc-950/90 p-3 shadow-2xl shadow-violet-950/30">
              <div className="aspect-video rounded-xl bg-gradient-to-br from-zinc-900 via-zinc-950 to-zinc-900 border border-zinc-800/80 flex flex-col items-center justify-center relative overflow-hidden p-6 text-center">
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_rgba(139,92,246,0.14),_transparent_65%)]" />
                <div className="relative z-10 flex flex-col items-center gap-4">
                  <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-violet-500/20 to-blue-500/20 border border-violet-500/30 flex items-center justify-center">
                    <Video className="w-9 h-9 text-violet-300" />
                  </div>
                  <div className="space-y-1.5">
                    <p className="text-sm font-semibold text-white">
                      Live Vidu S3 Video Stage
                    </p>
                    <p className="text-xs text-zinc-400 max-w-sm">
                      Real-time avatar video renders here once a Vidu S3 session is initialized and
                      the AliRTC media stream connects.
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] font-mono text-zinc-400 bg-zinc-900/90 border border-zinc-800 px-3.5 py-1.5 rounded-full">
                    <span className="text-violet-300">WS: /live/ws/live/connect</span>
                    <span className="text-zinc-600">•</span>
                    <span className="text-blue-300">RTC: AliRTC</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="py-20 border-t border-zinc-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="max-w-2xl mb-12">
            <h2 className="text-2xl sm:text-3xl font-bold text-white">
              Engineered for Real-Time AI Video
            </h2>
            <p className="text-zinc-400 mt-3 text-sm sm:text-base">
              Built directly on the official Vidu Avatar Real-Time Edition architecture — separating
              control signaling from low-latency RTC media transport.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              {
                icon: Sparkles,
                title: 'Identity-Preserving Avatars',
                desc: 'Upload JPG, PNG, or WebP portraits and pass validated reference URIs directly to Vidu S3.',
              },
              {
                icon: Waves,
                title: 'Synchronized Voice & Video',
                desc: 'Speak naturally via microphone; receive real-time lip-synced avatar video and audio over AliRTC.',
              },
              {
                icon: Cpu,
                title: 'Strict Protocol Lifecycle',
                desc: 'Enforces conn_init handshake, conn_init_ack verification, and clean hangup status polling.',
              },
              {
                icon: ShieldCheck,
                title: 'Server-Side Key Isolation',
                desc: 'Your VIDU_API_KEY stays strictly on the backend — never exposed to browser JavaScript.',
              },
            ].map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="rounded-2xl border border-zinc-800/80 bg-zinc-950/60 p-6 hover:border-violet-500/40 transition-colors"
                >
                  <div className="w-10 h-10 rounded-xl bg-violet-500/10 border border-violet-500/20 flex items-center justify-center mb-4">
                    <Icon className="w-5 h-5 text-violet-400" />
                  </div>
                  <h3 className="font-semibold text-white text-base">{feat.title}</h3>
                  <p className="text-sm text-zinc-400 mt-2 leading-relaxed">{feat.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="py-20 border-t border-zinc-900 bg-zinc-950/40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <h2 className="text-2xl sm:text-3xl font-bold text-white mb-10">How It Works</h2>
          <div className="grid md:grid-cols-4 gap-6">
            {[
              {
                step: '01',
                icon: Sparkles,
                title: 'Upload & Configure',
                desc: 'Upload a reference portrait in Avatar Studio, define persona instructions, and confirm likeness consent.',
              },
              {
                step: '02',
                icon: Cpu,
                title: 'Create Vidu S3 Session',
                desc: 'Backend calls POST /live/s_avatar/realtime with model="vidu-s3" and receives RTC & session credentials.',
              },
              {
                step: '03',
                icon: Radio,
                title: 'WS Handshake & AliRTC',
                desc: 'Control WebSocket completes conn_init_ack, then AliRTC joins the room and publishes microphone audio.',
              },
              {
                step: '04',
                icon: Mic,
                title: 'Converse & Review',
                desc: 'Talk naturally in real time. End call triggers hangup, media cleanup, and session status verification.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="rounded-2xl border border-zinc-800/80 bg-[#09090b] p-6 relative"
                >
                  <span className="font-mono text-xs text-violet-400">{item.step}</span>
                  <div className="mt-3 flex items-center gap-2.5">
                    <Icon className="w-4 h-4 text-blue-400" />
                    <h3 className="font-semibold text-white">{item.title}</h3>
                  </div>
                  <p className="text-sm text-zinc-400 mt-2.5 leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto border-t border-zinc-900 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
          <div className="flex items-center gap-2">
            <Radio className="w-3.5 h-3.5 text-violet-400" />
            <span>AVATAR LIVE AI — Vidu S3 Real-Time Platform</span>
          </div>
          <div className="flex items-center gap-5">
            <Link to="/dashboard" className="hover:text-zinc-300">
              Dashboard
            </Link>
            <Link to="/avatar-studio" className="hover:text-zinc-300">
              Avatar Studio
            </Link>
            <Link to="/settings" className="hover:text-zinc-300">
              Diagnostics
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
