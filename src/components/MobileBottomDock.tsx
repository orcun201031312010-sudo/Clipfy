import React from 'react';
import { motion } from 'framer-motion';
import { Compass, DollarSign, FileText, Film, Home } from 'lucide-react';
import type { MainWorkspaceView } from './Sidebar';

export type DockDestination =
  | 'home'
  | 'workspace'
  | 'radar'
  | 'clips'
  | 'tracker';

interface MobileBottomDockProps {
  activeView: MainWorkspaceView;
  activeTab: string;
  hasCampaign: boolean;
  topVideosCount: number;
  clipsCount: number;
  onNavigate: (dest: DockDestination) => void;
}

export function MobileBottomDock({
  activeView,
  activeTab,
  hasCampaign,
  topVideosCount,
  clipsCount,
  onNavigate,
}: MobileBottomDockProps) {
  const currentDest: DockDestination =
    activeView === 'home'
      ? 'home'
      : activeView === 'radar'
      ? 'radar'
      : activeView === 'tracker'
      ? 'tracker'
      : activeTab === 'clips'
      ? 'clips'
      : 'workspace';

  const items: {
    id: DockDestination;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
    disabled?: boolean;
  }[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'workspace', label: 'Brief', icon: FileText, disabled: !hasCampaign },
    { id: 'radar', label: 'Radar', icon: Compass },
    {
      id: 'clips',
      label: 'Clips',
      icon: Film,
      badge: clipsCount > 0 ? clipsCount : undefined,
      disabled: !hasCampaign,
    },
    { id: 'tracker', label: 'Tracker', icon: DollarSign },
  ];

  return (
    <nav
      aria-label="Mobile quick dock"
      className="md:hidden fixed bottom-2 left-3 right-3 z-40 pb-safe"
    >
      <div className="h-14 rounded-2xl bg-[#121216]/90 backdrop-blur-2xl border border-white/15 shadow-[0_12px_36px_rgba(0,0,0,0.75)] grid grid-cols-5 items-center px-1">
        {items.map((item) => {
          const Icon = item.icon;
          const active = currentDest === item.id;
          return (
            <motion.button
              key={item.id}
              type="button"
              disabled={item.disabled}
              whileTap={{ scale: 0.92 }}
              onClick={() => onNavigate(item.id)}
              className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors cursor-pointer disabled:opacity-40 ${
                active ? 'text-[#06B6D4]' : 'text-[#A1A1AA]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="mobile-dock-active"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-1 rounded-xl bg-[#06B6D4]/12 border border-[#06B6D4]/30"
                />
              )}
              <div className="relative z-10 flex items-center justify-center">
                <Icon className="w-4 h-4" />
                {typeof item.badge === 'number' && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#06B6D4] text-[#09090B] text-[9px] font-mono-num font-bold flex items-center justify-center">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </div>
              <span className="relative z-10 text-[10px] font-medium leading-none">
                {item.label}
              </span>
            </motion.button>
          );
        })}
      </div>
    </nav>
  );
}
