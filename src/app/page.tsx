import { TaskApp } from "@/components/task-app"
import { requirePageUserId } from "@/lib/auth/session"

export default async function Home() {
  await requirePageUserId("/")

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <TaskApp />
    </div>
  )
}
