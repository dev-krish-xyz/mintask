"use client"

import { getDayProgress, type Task } from "@/lib/tasks"
import { surfaceClass } from "@/lib/surface"
import { cn } from "@/lib/utils"

type DayProgressCardProps = {
  tasks: Task[]
  label?: string
}

export function DayProgressCard({
  tasks,
  label = "Overall progress",
}: DayProgressCardProps) {
  const progress = getDayProgress(tasks)
  const empty = progress.leafTotal === 0
  const percent = empty ? 0 : progress.percent

  return (
    <section className={cn(surfaceClass, "px-5 py-4 sm:px-6 sm:py-5")}>
      <div className="flex items-center gap-4">
        <ProgressRing percent={percent} />

        {/* bg-card inside the isolated group gives the difference blend a real
            backdrop; without it the white label blends with nothing and stays
            white on the white light-mode card. */}
        <div className="relative isolate min-h-[72px] min-w-0 flex-1 overflow-hidden rounded-[10px] bg-card">
          {percent > 0 ? (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-y-0 left-0 z-0 flex"
              style={{
                width: `${percent}%`,
                transition: "width 400ms cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            >
              <div className="min-w-0 flex-1 bg-foreground" />
              <div className="relative h-full w-5 shrink-0 overflow-hidden">
                <div className="mintask-edge-wave absolute inset-x-0 top-0 h-[200%] w-full">
                  <svg
                    viewBox="0 0 20 200"
                    preserveAspectRatio="none"
                    className="h-full w-full"
                  >
                    <path
                      d="M0 0 H8 C18 16.67 0 33.33 8 50 C18 66.67 0 83.33 8 100 C18 116.67 0 133.33 8 150 C18 166.67 0 183.33 8 200 H0 Z"
                      className="fill-foreground"
                    />
                  </svg>
                </div>
              </div>
            </div>
          ) : null}

          <div className="relative z-10 flex h-full min-h-[72px] flex-col justify-center px-3 mix-blend-difference">
            <p className="text-[11px] font-medium tracking-[0.04em] text-white uppercase">
              {label}
            </p>
            <p className="mt-1 text-[15px] font-semibold tracking-[-0.02em] text-white">
              {empty
                ? "Nothing logged yet"
                : `${progress.taskCompleted} of ${progress.taskTotal} tasks complete`}
            </p>
            <p className="mt-1.5 text-[12px] text-white/80">
              {empty
                ? "Add a task to start measuring the day."
                : progress.leafTotal === progress.taskTotal
                  ? `${percent}% of the day`
                  : `${progress.leafCompleted} of ${progress.leafTotal} steps`}
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}

function ProgressRing({ percent }: { percent: number }) {
  const size = 72
  const stroke = 6
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (percent / 100) * circumference

  return (
    <div className="relative size-[72px] shrink-0">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          className="stroke-foreground/10"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          className="stroke-foreground"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{
            transition: "stroke-dashoffset 400ms cubic-bezier(0.22, 1, 0.36, 1)",
          }}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-[13px] font-semibold tabular-nums tracking-tight text-foreground">
        {percent}%
      </span>
    </div>
  )
}
