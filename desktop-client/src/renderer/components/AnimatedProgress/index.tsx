import React, { memo, useEffect, useRef, useState } from 'react'

interface AnimatedProgressProps {
  percent: number
  status?: 'normal' | 'success' | 'exception' | 'active'
  size?: 'default' | 'small'
  strokeColor?: string
  trailColor?: string
  showInfo?: boolean
}

const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3)

const AnimatedProgress: React.FC<AnimatedProgressProps> = memo(({
  percent,
  status = 'normal',
  size = 'default',
  showInfo = true,
}) => {
  const [displayPercent, setDisplayPercent] = useState(0)
  const targetRef = useRef(percent)
  const currentRef = useRef(0)
  const rafIdRef = useRef<number | null>(null)
  const startTimeRef = useRef<number>(0)
  const startValueRef = useRef<number>(0)

  useEffect(() => {
    targetRef.current = percent
    startValueRef.current = currentRef.current
    startTimeRef.current = performance.now()
    const from = startValueRef.current
    const to = targetRef.current
    const delta = to - from

    if (Math.abs(delta) < 0.5) {
      currentRef.current = to
      setDisplayPercent(to)
      return
    }

    const DURATION = 400

    const animate = (now: number) => {
      const elapsed = now - startTimeRef.current
      const rawProgress = Math.min(1, elapsed / DURATION)
      const eased = easeOutCubic(rawProgress)
      const value = from + delta * eased

      currentRef.current = value
      setDisplayPercent(value)

      if (rawProgress < 1) {
        rafIdRef.current = requestAnimationFrame(animate)
      } else {
        currentRef.current = to
        setDisplayPercent(to)
        rafIdRef.current = null
      }
    }

    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current)
    }
    rafIdRef.current = requestAnimationFrame(animate)

    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current)
        rafIdRef.current = null
      }
    }
  }, [percent])

  const height = size === 'small' ? 8 : 14
  const displayRounded = Math.round(displayPercent)

  let strokeColor = '#1890ff'
  if (status === 'success') strokeColor = '#52c41a'
  else if (status === 'exception') strokeColor = '#ff4d4f'
  else if (status === 'active') strokeColor = '#1890ff'

  const trailColor = '#f5f5f5'

  return (
    <div className="animated-progress" style={{ display: 'flex', alignItems: 'center', width: '100%' }}>
      <div
        style={{
          flex: 1,
          height,
          background: trailColor,
          borderRadius: height / 2,
          overflow: 'hidden',
          position: 'relative',
        }}
      >
        <div
          style={{
            width: `${displayPercent}%`,
            height: '100%',
            background: strokeColor,
            borderRadius: height / 2,
            transition: 'background 0.2s ease',
            position: 'relative',
          }}
        >
          {status === 'active' && (
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.3), transparent)',
                animation: 'animate-progress-shine 1.5s ease-in-out infinite',
              }}
            />
          )}
        </div>
      </div>
      {showInfo && (
        <span
          style={{
            marginLeft: 8,
            minWidth: 42,
            fontSize: 12,
            color: '#666',
            textAlign: 'right',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {displayRounded}%
        </span>
      )}
    </div>
  )
})

AnimatedProgress.displayName = 'AnimatedProgress'

export default AnimatedProgress
