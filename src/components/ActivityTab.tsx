import React from 'react';
import { motion } from 'framer-motion';
import {
  Activity as ActivityIcon,
  Bot,
  FileText,
  RefreshCw,
  Search,
  Sparkles,
  Wallet,
} from 'lucide-react';
import type { ActivityItem } from '../../shared/types';
import { SpatialCard3D } from './ui/SpatialCard3D';

interface ActivityTabProps {
  activities: (ActivityItem | any)[];
  onRefresh: () => void;
}

export function ActivityTab({ activities, onRefresh }: ActivityTabProps) {
  const list = Array.isArray(activities) ? activities : [];

  return (
    <SpatialCard3D disableTilt className="p-6 space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-[#FAFAFA]">
          Workspace Audit Feed
        </h3>
        <button
          type="button"
          onClick={onRefresh}
          className="px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-xs font-medium text-[#FAFAFA] flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5 text-[#06B6D4]" />
          Refresh
        </button>
      </div>

      {list.length === 0 ? (
        <div className="py-10 text-center text-xs text-[#71717A]">
          No activity recorded yet.
        </div>
      ) : (
        <div className="divide-y divide-white/10">
          {list.map((rawItem, idx) => {
            const isStr = typeof rawItem === 'string';
            const item = isStr
              ? {
                  id: `str_${idx}`,
                  type: 'gemini_analysis' as const,
                  title: 'Activity Notice',
                  detail: rawItem,
                  creditsDelta: 0,
                  createdAt: new Date().toISOString(),
                }
              : rawItem || {};

            const type = item.type || 'gemini_analysis';
            const Icon =
              type === 'auto_join'
                ? Bot
                : type === 'doc_extraction'
                ? FileText
                : type === 'video_scan'
                ? Search
                : type === 'gemini_analysis'
                ? Sparkles
                : type === 'credit_charge' || type === 'credit_refund'
                ? Wallet
                : ActivityIcon;

            const creditsDelta = typeof item.creditsDelta === 'number' ? item.creditsDelta : 0;
            const deltaLabel =
              creditsDelta > 0
                ? `+${creditsDelta} cr`
                : creditsDelta < 0
                ? `${creditsDelta} cr`
                : null;

            const createdAt = item.createdAt || new Date().toISOString();

            return (
              <motion.div
                key={item.id || `act_${idx}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: Math.min(idx * 0.03, 0.25) }}
                className="py-3.5 first:pt-0 last:pb-0 flex items-start justify-between gap-4"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#09090B]/90 border border-white/10 flex items-center justify-center text-[#06B6D4] shrink-0 mt-0.5">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-sm font-medium text-[#FAFAFA]">
                      {item.title || 'Activity Event'}
                    </div>
                    <p className="text-xs text-[#A1A1AA] break-words">
                      {item.detail || ''}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0 space-y-0.5">
                  {deltaLabel && (
                    <div
                      className={`text-xs font-mono-num font-semibold ${
                        creditsDelta > 0 ? 'text-[#10B981]' : 'text-[#F59E0B]'
                      }`}
                    >
                      {deltaLabel}
                    </div>
                  )}
                  <div className="text-[11px] font-mono-num text-[#71717A]">
                    {new Date(createdAt).toLocaleTimeString()}
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </SpatialCard3D>
  );
}
