import { useEffect } from 'react'
import { motion, useSpring, useTransform } from 'framer-motion'

export default function StatCard({ title, value, subtitle, icon: Icon, trend, formatFn }) {
  const spring = useSpring(0, { bounce: 0, duration: 1500 })
  const display = useTransform(spring, (current) => {
    return formatFn ? formatFn(current) : Math.round(current).toString()
  })

  useEffect(() => {
    spring.set(Number(value) || 0)
  }, [value, spring])

  return (
    <div className="bg-card rounded-2xl p-6 shadow-sm border border-gray-100 hover:shadow-md hover:-translate-y-0.5 transition-all duration-300">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-textMuted font-medium text-sm">{title}</p>
          <motion.h3 className="text-2xl font-bold text-textPrimary mt-2">{display}</motion.h3>
          {subtitle && (
            <p className="text-xs text-textMuted mt-1">{subtitle}</p>
          )}
          {trend !== undefined && (
            <div className={`flex items-center gap-1 mt-2 text-sm font-medium ${trend >= 0 ? 'text-success' : 'text-danger'}`}>
              <span>{trend >= 0 ? '↑' : '↓'} {Math.abs(trend)}%</span>
              <span className="text-textMuted font-normal text-xs ml-1">vs yesterday</span>
            </div>
          )}
        </div>
        {Icon && (
          <div className="p-3 bg-primary/10 rounded-xl">
            <Icon size={24} className="text-primary" />
          </div>
        )}
      </div>
    </div>
  )
}
