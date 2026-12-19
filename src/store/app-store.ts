import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Avatar, CreateAvatarInput } from '@/types/avatar';
import type { LiveSessionRecord } from '@/types/session';

interface AppState {
  avatars: Avatar[];
  sessions: LiveSessionRecord[];
  selectedAvatarId: string | null;
  customViduApiKey: string;

  addAvatar: (input: CreateAvatarInput) => Avatar;
  updateAvatar: (id: string, updates: Partial<CreateAvatarInput>) => void;
  deleteAvatar: (id: string) => void;
  setSelectedAvatarId: (id: string | null) => void;
  setCustomViduApiKey: (key: string) => void;

  addSession: (session: LiveSessionRecord) => void;
  updateSession: (id: string, updates: Partial<LiveSessionRecord>) => void;
  clearSessions: () => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      avatars: [],
      sessions: [],
      selectedAvatarId: null,
      customViduApiKey: '',

      setCustomViduApiKey: (key) => set({ customViduApiKey: key.trim() }),

      addAvatar: (input) => {
        const now = new Date().toISOString();
        const avatar: Avatar = {
          id: `av_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          ...input,
          createdAt: now,
          updatedAt: now,
        };
        set((state) => ({
          avatars: [avatar, ...state.avatars],
          selectedAvatarId: avatar.id,
        }));
        return avatar;
      },

      updateAvatar: (id, updates) => {
        set((state) => ({
          avatars: state.avatars.map((av) =>
            av.id === id
              ? { ...av, ...updates, updatedAt: new Date().toISOString() }
              : av
          ),
        }));
      },

      deleteAvatar: (id) => {
        set((state) => ({
          avatars: state.avatars.filter((av) => av.id !== id),
          selectedAvatarId: state.selectedAvatarId === id ? null : state.selectedAvatarId,
        }));
      },

      setSelectedAvatarId: (id) => set({ selectedAvatarId: id }),

      addSession: (session) => {
        set((state) => ({
          sessions: [session, ...state.sessions],
        }));
      },

      updateSession: (id, updates) => {
        set((state) => ({
          sessions: state.sessions.map((s) => (s.id === id ? { ...s, ...updates } : s)),
        }));
      },

      clearSessions: () => set({ sessions: [] }),
    }),
    {
      name: 'avatar-live-ai-storage',
    }
  )
);
