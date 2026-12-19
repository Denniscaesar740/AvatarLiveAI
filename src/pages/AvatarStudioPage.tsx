import { useRef, useState, type DragEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Save,
  Trash2,
  Video,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { validateImageDimensions } from '@/lib/validation';
import { uploadReferenceImage } from '@/services/vidu/vidu-client';
import { useAppStore } from '@/store/app-store';
import type { ViduCallMode } from '@/types/vidu';

export function AvatarStudioPage() {
  const navigate = useNavigate();
  const addAvatar = useAppStore((s) => s.addAvatar);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [persona, setPersona] = useState(
    'You are a warm, articulate AI assistant. Respond naturally and concisely in real-time conversation.'
  );
  const [voice, setVoice] = useState('');
  const [callMode, setCallMode] = useState<ViduCallMode>('video');
  const [enableRecording, setEnableRecording] = useState(false);
  const [consentConfirmed, setConsentConfirmed] = useState(false);

  const [imageUrl, setImageUrl] = useState('');
  const [externalUrlInput, setExternalUrlInput] = useState('');
  const [imageMeta, setImageMeta] = useState<{
    name?: string;
    size?: number;
    width?: number;
    height?: number;
    publicReachable?: boolean;
  }>({});

  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const handleFile = async (file: File) => {
    setError(null);
    setSavedNotice(null);

    const validation = await validateImageDimensions(file);
    if (!validation.valid) {
      setError(validation.error || 'Invalid image file');
      return;
    }

    setIsUploading(true);
    try {
      const uploaded = await uploadReferenceImage(file);
      setImageUrl(uploaded.url);
      setImageMeta({
        name: file.name,
        size: uploaded.size,
        width: validation.width,
        height: validation.height,
        publicReachable: uploaded.publicUrlReachableByVidu,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload reference image');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  const handleApplyExternalUrl = () => {
    setError(null);
    const trimmed = externalUrlInput.trim();
    if (!trimmed.startsWith('https://') && !trimmed.startsWith('http://')) {
      setError('Reference image URL must start with https:// or http://');
      return;
    }
    setImageUrl(trimmed);
    setImageMeta({ name: 'External URL', publicReachable: true });
  };

  const handleClearImage = () => {
    setImageUrl('');
    setImageMeta({});
    setExternalUrlInput('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const validateForm = (): string | null => {
    if (!name.trim()) return 'Please provide an avatar name.';
    if (!imageUrl.trim()) return 'Please upload a reference portrait or provide an image URL.';
    if (!persona.trim()) return 'Please provide persona instructions for the avatar.';
    if (!consentConfirmed) {
      return 'Please confirm you have authorization/consent to use this reference image.';
    }
    return null;
  };

  const saveAvatar = (startCallAfter: boolean) => {
    const validationErr = validateForm();
    if (validationErr) {
      setError(validationErr);
      return;
    }
    setError(null);

    const created = addAvatar({
      name: name.trim(),
      description: description.trim(),
      referenceImageUrl: imageUrl.trim(),
      referenceImageName: imageMeta.name,
      referenceImageSize: imageMeta.size,
      referenceImageWidth: imageMeta.width,
      referenceImageHeight: imageMeta.height,
      consentConfirmed,
      configuration: {
        persona: persona.trim(),
        voice: voice.trim(),
        callMode,
        enableRecording,
      },
    });

    if (startCallAfter) {
      navigate(`/live-call?avatarId=${encodeURIComponent(created.id)}`);
    } else {
      setSavedNotice(`Avatar "${created.name}" saved to your local workspace.`);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">Avatar Studio</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Upload a reference portrait and configure your Vidu S3 real-time persona. Uploading an
            image prepares the <code className="text-violet-300">image_uri</code> for session
            creation; live video is generated by Vidu S3 when you start a call.
          </p>
        </div>

        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-red-400 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {savedNotice && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200 flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
            <span>{savedNotice}</span>
          </div>
        )}

        <div className="grid lg:grid-cols-12 gap-6">
          {/* Left: Reference Image Upload & Preview */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl border border-zinc-800/80 bg-zinc-950/80 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white">Reference Portrait</h2>
                <span className="text-[11px] font-mono text-zinc-500">JPG, PNG, WebP • Max 10MB</span>
              </div>

              {!imageUrl ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`aspect-[4/3] rounded-xl border-2 border-dashed flex flex-col items-center justify-center p-6 text-center cursor-pointer transition-colors ${
                    isDragging
                      ? 'border-violet-500 bg-violet-500/10'
                      : 'border-zinc-800 hover:border-zinc-700 bg-zinc-900/40'
                  }`}
                >
                  {isUploading ? (
                    <Loader2 className="w-8 h-8 text-violet-400 animate-spin" />
                  ) : (
                    <>
                      <ImagePlus className="w-9 h-9 text-zinc-500 mb-3" />
                      <p className="text-sm font-medium text-zinc-200">
                        Drag & drop portrait or click to browse
                      </p>
                      <p className="text-xs text-zinc-500 mt-1">
                        Clear front-facing portrait recommended for identity consistency
                      </p>
                    </>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="aspect-[4/3] rounded-xl overflow-hidden border border-zinc-800 bg-zinc-900 relative">
                    <img
                      src={imageUrl}
                      alt="Reference preview"
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute top-2.5 left-2.5 text-[10px] font-mono px-2 py-0.5 rounded-full bg-black/75 text-zinc-200 border border-white/10">
                      Reference Image (Static)
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span className="truncate">
                      {imageMeta.name || 'Portrait'}
                      {imageMeta.width && imageMeta.height
                        ? ` (${imageMeta.width}×${imageMeta.height})`
                        : ''}
                    </span>
                    <button
                      type="button"
                      onClick={handleClearImage}
                      className="inline-flex items-center gap-1 text-red-400 hover:text-red-300 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  </div>

                  {imageMeta.publicReachable === false && (
                    <div className="rounded-lg border border-blue-500/30 bg-blue-500/10 p-3 text-xs text-blue-200 leading-relaxed">
                      <strong>Local Upload Ready:</strong> Since you are running on localhost, your
                      uploaded portrait will automatically be encoded as a Base64 Data URI when
                      starting the Vidu S3 session.
                    </div>
                  )}
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/jpg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFile(file);
                }}
              />

              {/* Optional Public URL input */}
              <div className="pt-2 border-t border-zinc-800/80 space-y-2">
                <label className="block text-xs font-medium text-zinc-400">
                  Or paste a public HTTPS image URL
                </label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={externalUrlInput}
                    onChange={(e) => setExternalUrlInput(e.target.value)}
                    placeholder="https://example.com/portrait.png"
                    className="flex-1 rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500"
                  />
                  <button
                    type="button"
                    onClick={handleApplyExternalUrl}
                    className="px-3 py-2 rounded-xl text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-200 cursor-pointer"
                  >
                    Use URL
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Avatar Configuration */}
          <div className="lg:col-span-7">
            <div className="rounded-2xl border border-zinc-800/80 bg-zinc-950/80 p-5 sm:p-6 space-y-5">
              <h2 className="text-sm font-semibold text-white">Avatar Configuration</h2>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                    Avatar Name *
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Aria — Executive Concierge"
                    className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-violet-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                    Voice Profile ID (Optional)
                  </label>
                  <input
                    type="text"
                    value={voice}
                    onChange={(e) => setVoice(e.target.value)}
                    placeholder="Leave blank for Vidu default"
                    className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-violet-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                  Short Description
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional summary of this avatar's role"
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-violet-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                  Persona Instructions (<code className="text-violet-300">avatar.persona</code>) *
                </label>
                <textarea
                  rows={4}
                  value={persona}
                  onChange={(e) => setPersona(e.target.value)}
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-violet-500"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                    Call Mode
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['video', 'audio'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setCallMode(mode)}
                        className={`py-2.5 rounded-xl text-xs font-medium border capitalize cursor-pointer transition-colors ${
                          callMode === mode
                            ? 'bg-violet-600/20 border-violet-500/50 text-white'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-end">
                  <label className="flex items-center gap-2.5 text-xs text-zinc-300 cursor-pointer py-2.5">
                    <input
                      type="checkbox"
                      checked={enableRecording}
                      onChange={(e) => setEnableRecording(e.target.checked)}
                      className="rounded border-zinc-700 bg-zinc-900 text-violet-500 focus:ring-violet-500"
                    />
                    Request Vidu session recording (when supported)
                  </label>
                </div>
              </div>

              <label className="flex items-start gap-2.5 rounded-xl border border-zinc-800 bg-zinc-900/50 p-3.5 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentConfirmed}
                  onChange={(e) => setConsentConfirmed(e.target.checked)}
                  className="mt-0.5 rounded border-zinc-700 bg-zinc-900 text-violet-500 focus:ring-violet-500"
                />
                <span>
                  I confirm I have the legal right and consent to use this portrait as a reference
                  likeness for real-time AI generation, and will not use it for unauthorized
                  impersonation.
                </span>
              </label>

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => saveAvatar(false)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-100 transition-colors cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  Save Avatar
                </button>
                <button
                  type="button"
                  onClick={() => saveAvatar(true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 text-white shadow-lg shadow-violet-600/20 transition-all cursor-pointer"
                >
                  <Video className="w-4 h-4" />
                  Save & Start Live Session
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
