import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Cookie,
  DollarSign,
  Home,
  LayoutGrid,
  LogOut,
  Plus,
  Settings,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import type { Campaign, PublicUser } from '../../shared/types';
import { PWAInstallButton } from './PWAInstallButton';
import { AnimatedCounter } from './ui/AnimatedCounter';

export type MainWorkspaceView = 'home' | 'workspace' | 'radar' | 'tracker';

interface SidebarProps {
  user: PublicUser;
  campaigns: Campaign[];
  activeCampaignId: string | null;
  activeView: MainWorkspaceView;
  mobileOpen: boolean;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onCloseMobile: () => void;
  onSelectView: (view: MainWorkspaceView) => void;
  onSelectCampaign: (id: string) => void;
  onOpenNewCampaign: () => void;
  onOpenConnectCr: () => void;
  onOpenSettings: () => void;
  onOpenAdmin: () => void;
  onSignOut: () => void;
}

export function Sidebar({
  user,
  campaigns,
  activeCampaignId,
  activeView,
  mobileOpen,
  collapsed = false,
  onToggleCollapse,
  onCloseMobile,
  onSelectView,
  onSelectCampaign,
  onOpenNewCampaign,
  onOpenConnectCr,
  onOpenSettings,
  onOpenAdmin,
  onSignOut,
}: SidebarProps) {
  const crConnected = user.personalCrStatus === 'connected';
  const crExpired = user.personalCrStatus === 'expired';
  const canOpenConsole = Boolean(user.is_admin || user.isModerator);

  const navItems: {
    id: MainWorkspaceView;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    accentClass: string;
    badge?: number;
  }[] = [
    {
      id: 'home',
      label: 'Home',
      icon: Home,
      accentClass: 'text-[#06B6D4]',
    },
    {
      id: 'workspace',
      label: 'Campaign Workspace',
      icon: LayoutGrid,
      accentClass: 'text-[#06B6D4]',
      badge: campaigns.length > 0 ? campaigns.length : undefined,
    },
    {
      id: 'radar',
      label: 'Campaign Radar',
      icon: Compass,
      accentClass: 'text-[#06B6D4]',
    },
    {
      id: 'tracker',
      label: 'Earnings & Tracker',
      icon: DollarSign,
      accentClass: 'text-[#10B981]',
    },
  ];

  const recentCampaigns = campaigns.slice(0, 4);

  const sidebarContent = (isMobile = false) => {
    const isIconOnly = collapsed && !isMobile;

    return (
      <div
        className={`flex flex-col h-full bg-[#121216]/92 backdrop-blur-2xl border-r border-white/10 transition-all duration-300 ${
          isMobile ? 'w-[280px]' : isIconOnly ? 'w-[68px]' : 'w-[240px]'
        } shrink-0`}
      >
        {/* Brand Header */}
        <div
          className={`px-3 py-3.5 border-b border-white/10 flex items-center ${
            isIconOnly ? 'justify-center' : 'justify-between'
          }`}
        >
          <div
            onClick={() => onSelectView('home')}
            className="flex items-center gap-2.5 min-w-0 cursor-pointer group"
          >
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#06B6D4]/25 to-[#10B981]/20 border border-[#06B6D4]/40 flex items-center justify-center text-[#06B6D4] font-display font-bold text-sm shrink-0 shadow-[0_0_16px_rgba(6,182,212,0.2)] group-hover:scale-105 transition-transform">
              C
            </div>
            {!isIconOnly && (
              <div className="min-w-0">
                <div className="text-sm font-bold text-[#FAFAFA] tracking-tight truncate">
                  Clipfy
                </div>
              </div>
            )}
          </div>

          {/* Collapse / Expand Toggle Button for Desktop */}
          {!isMobile && onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label={isIconOnly ? 'Expand sidebar' : 'Collapse sidebar'}
              title={isIconOnly ? 'Expand sidebar («)' : 'Collapse sidebar (»)'}
              className={`p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/5 cursor-pointer transition-colors ${
                isIconOnly ? 'mt-2' : ''
              }`}
            >
              {isIconOnly ? (
                <ChevronRight className="w-4 h-4" />
              ) : (
                <ChevronLeft className="w-4 h-4" />
              )}
            </button>
          )}

          {/* Close button for Mobile Drawer */}
          {isMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close sidebar"
              className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/5 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Primary Action Button */}
        <div className={`p-3 border-b border-white/10 ${isIconOnly ? 'flex justify-center' : ''}`}>
          {isIconOnly ? (
            <button
              type="button"
              onClick={onOpenNewCampaign}
              title="New Campaign"
              className="btn-shimmer w-10 h-10 rounded-xl bg-gradient-to-r from-[#06B6D4] to-[#22D3EE] text-[#09090B] flex items-center justify-center shadow-[0_0_18px_rgba(6,182,212,0.22)] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          ) : (
            <motion.button
              type="button"
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => {
                onOpenNewCampaign();
                if (isMobile) onCloseMobile();
              }}
              className="btn-shimmer w-full py-2 px-3 rounded-xl bg-gradient-to-r from-[#06B6D4] to-[#22D3EE] text-[#09090B] font-semibold text-xs shadow-[0_0_20px_rgba(6,182,212,0.22)] flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>+ New Campaign</span>
            </motion.button>
          )}

          {/* Navigation Items */}
          <nav aria-label="Primary sections" className="space-y-1 mt-2.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <motion.button
                  key={item.id}
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  onClick={() => {
                    onSelectView(item.id);
                    if (isMobile) onCloseMobile();
                  }}
                  title={isIconOnly ? item.label : undefined}
                  className={`relative w-full rounded-lg transition-colors cursor-pointer flex items-center ${
                    isIconOnly
                      ? 'justify-center h-10 px-0'
                      : 'px-3 py-2 text-xs font-medium gap-2.5'
                  } ${
                    isActive
                      ? 'text-[#FAFAFA]'
                      : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="sidebarNavPill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-white/[0.08] border border-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                    />
                  )}
                  <Icon className={`relative z-10 w-4 h-4 shrink-0 ${item.accentClass}`} />
                  {!isIconOnly && (
                    <span className="relative z-10 truncate flex-1 text-left">
                      {item.label}
                    </span>
                  )}
                  {!isIconOnly && typeof item.badge === 'number' && (
                    <span className="relative z-10 text-[10px] font-mono-num font-semibold px-1.5 py-0.2 rounded-full bg-white/10 text-[#FAFAFA]">
                      {item.badge}
                    </span>
                  )}
                </motion.button>
              );
            })}
          </nav>
        </div>

        {/* Compact Recent Campaigns List (Only when expanded) */}
        {!isIconOnly && (
          <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1 min-h-0">
            <div className="px-2 pt-1 pb-1.5 flex items-center justify-between text-[11px] font-medium text-[#71717A] uppercase tracking-wider">
              <span>Recent Campaigns</span>
              <span className="text-[10px] font-mono-num">{campaigns.length}</span>
            </div>

            {campaigns.length === 0 ? (
              <div className="px-2 py-4 text-xs text-[#71717A]">
                No campaigns yet.
              </div>
            ) : (
              recentCampaigns.map((camp) => {
                const isActive =
                  activeView === 'workspace' && camp.id === activeCampaignId;
                return (
                  <button
                    key={camp.id}
                    type="button"
                    onClick={() => {
                      onSelectCampaign(camp.id);
                      onSelectView('workspace');
                      if (isMobile) onCloseMobile();
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs transition-colors flex items-center gap-2 cursor-pointer ${
                      isActive
                        ? 'bg-white/[0.08] text-[#FAFAFA] border border-white/15 font-medium'
                        : 'text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.03]'
                    }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] shrink-0" />
                    <span className="truncate flex-1">{camp.title}</span>
                  </button>
                );
              })
            )}
          </div>
        )}

        {isIconOnly && <div className="flex-1" />}

        {/* Bottom Account & System Dock */}
        <div className="p-2.5 border-t border-white/10 space-y-2">
          {!isIconOnly ? (
            <>
              {/* Compact user profile pill */}
              <div className="px-2.5 py-2 rounded-xl bg-[#09090B]/90 border border-white/10 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#FAFAFA] truncate">
                    {user.name}
                  </div>
                  <div className="text-[10px] text-[#71717A]">
                    {user.is_admin ? 'Administrator' : 'Creator Account'}
                  </div>
                </div>
                <div className="px-2 py-0.5 rounded-md bg-[#06B6D4]/10 border border-[#06B6D4]/30 text-[11px] font-mono-num font-semibold text-[#06B6D4] whitespace-nowrap shrink-0 flex items-center gap-1 shadow-[0_0_12px_rgba(6,182,212,0.12)]">
                  <Sparkles className="w-2.5 h-2.5" />
                  <AnimatedCounter value={user.credits} format="integer" suffix=" cr" />
                </div>
              </div>

              {/* Bot Pool Ready status */}
              <div className="flex items-center justify-between px-2 text-[10px]">
                <span className="text-[#A1A1AA]">Shared Bot Failover</span>
                <span className="px-1.5 py-0.5 rounded bg-[#10B981]/15 border border-[#10B981]/30 text-[#10B981] font-semibold flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                  Bot Pool Ready
                </span>
              </div>

              {/* Settings & Admin Buttons */}
              <div className="flex items-center gap-1 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onOpenSettings();
                    if (isMobile) onCloseMobile();
                  }}
                  className="flex-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.05] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>Settings</span>
                </button>

                {canOpenConsole && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenAdmin();
                      if (isMobile) onCloseMobile();
                    }}
                    className="flex-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#06B6D4] hover:bg-[#06B6D4]/10 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Shield className="w-3.5 h-3.5" />
                    <span>Admin</span>
                  </button>
                )}
              </div>

              {/* Sign Out */}
              <button
                type="button"
                onClick={onSignOut}
                className="w-full px-2 py-1 rounded-lg text-[11px] text-[#71717A] hover:text-[#F43F5E] hover:bg-white/[0.03] transition-colors flex items-center justify-center gap-1 cursor-pointer"
              >
                <LogOut className="w-3 h-3" />
                <span>Sign Out</span>
              </button>
            </>
          ) : (
            /* Icon-Only Bottom Dock */
            <div className="flex flex-col items-center gap-2">
              <div
                title={`${user.name} (${user.credits} cr)`}
                className="w-8 h-8 rounded-lg bg-[#06B6D4]/10 border border-[#06B6D4]/30 flex items-center justify-center text-[10px] font-mono-num font-bold text-[#06B6D4]"
              >
                {user.credits}
              </div>

              <div
                title="Bot Pool Ready"
                className="w-2 h-2 rounded-full bg-[#10B981] my-0.5"
              />

              <button
                type="button"
                onClick={onOpenSettings}
                title="Settings"
                className="p-2 rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/5 cursor-pointer"
              >
                <Settings className="w-4 h-4" />
              </button>

              {canOpenConsole && (
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  title="Admin Panel"
                  className="p-2 rounded-lg text-[#06B6D4] hover:bg-[#06B6D4]/10 cursor-pointer"
                >
                  <Shield className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={onSignOut}
                title="Sign Out"
                className="p-2 rounded-lg text-[#71717A] hover:text-[#F43F5E] hover:bg-white/5 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <aside className="hidden lg:flex h-screen sticky top-0 z-20">
        {sidebarContent(false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <motion.aside
            initial={{ x: -280 }}
            animate={{ x: 0 }}
            exit={{ x: -280 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            className="relative z-10 h-full"
          >
            {sidebarContent(true)}
          </motion.aside>
        </div>
      )}
    </>
  );
}
