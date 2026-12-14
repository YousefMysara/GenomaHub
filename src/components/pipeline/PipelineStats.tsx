import { Calendar, Check, Target, X } from 'lucide-react'
import type { PipelineStats as PipelineStatsData } from '../../lib/pipeline'

interface PipelineStatsProps {
  stats: PipelineStatsData
  datePreset: string
  activePresetLabel: string
}

export default function PipelineStats({
  stats,
  datePreset,
  activePresetLabel,
}: PipelineStatsProps) {
  const cards = [
    {
      label: 'Active Pipeline',
      value: `EGP ${stats.activeValue.toLocaleString()}`,
      sub: `${stats.activeCount} deals · Weighted EGP ${stats.weightedValue.toLocaleString()}`,
      color: 'var(--primary-600)',
      icon: <Target size={20} />,
    },
    {
      label: datePreset === 'all' ? 'Won (All Time)' : `Won (${activePresetLabel})`,
      value: stats.wonCount,
      sub: `EGP ${stats.wonValue.toLocaleString()}${
        stats.winRate !== null ? ` · ${stats.winRate}% win rate` : ''
      }`,
      color: 'var(--status-success)',
      icon: <Check size={20} />,
    },
    {
      label: datePreset === 'all' ? 'Lost (All Time)' : `Lost (${activePresetLabel})`,
      value: stats.lostCount,
      sub: `EGP ${stats.lostValue.toLocaleString()} lost`,
      color: 'var(--status-danger)',
      icon: <X size={20} />,
    },
    {
      label: datePreset === 'all' ? 'Closing This Month' : `Closing (${activePresetLabel})`,
      value: stats.closingCount,
      sub: `EGP ${stats.closingValue.toLocaleString()}${
        stats.overdueCount > 0 ? ` · ${stats.overdueCount} overdue` : ''
      }`,
      color: 'var(--status-warning)',
      icon: <Calendar size={20} />,
    },
  ]

  return (
    <div className="pipeline-stats-grid">
      {cards.map((stat) => (
        <div
          key={stat.label}
          className="card"
          style={{
            padding: 'var(--space-md)',
            borderLeft: `4px solid ${stat.color}`,
            display: 'flex',
            gap: 12,
            alignItems: 'center',
          }}
        >
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 'var(--radius-md)',
              background: `${stat.color}18`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: stat.color,
              flexShrink: 0,
            }}
          >
            {stat.icon}
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '1.4rem', fontWeight: 800, lineHeight: 1.1 }}>{stat.value}</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', marginTop: 2 }}>
              {stat.label}
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 1 }}>
              {stat.sub}
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}
