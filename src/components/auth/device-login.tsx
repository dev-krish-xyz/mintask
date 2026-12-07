"use client"

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from "react"
import Link from "next/link"
import { CircleX, Loader2, ShieldAlert, SquareTerminal, TimerOff } from "lucide-react"

import {
  approveDeviceLogin,
  denyDeviceLogin,
  lookupDeviceLogin,
  type DeviceDecisionResult,
  type DeviceLookupResult,
} from "@/app/(auth)/device/actions"
import { AuthBody, AuthSubtitle, AuthTitle } from "@/components/auth/auth-shell"
import { SubmitButton } from "@/components/auth/buttons"
import { authInputClass, describe, Field } from "@/components/auth/field"
import { bannerLinkClass, FormAlert, type Banner } from "@/components/auth/form-alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { CliLoginView } from "@/lib/tickets/server/cli-login"
import { cn } from "@/lib/utils"

/** What /device shows: a lookup result, or the code form before any lookup. */
type DeviceView = CliLoginView | { state: "enter" }

type Pending = Extract<CliLoginView, { state: "pending" }>

const CODE_ERROR = "Enter the 8-character code from your terminal."
const SIGNED_OUT: Banner = { tone: "error", message: "You were signed out. Reload this page to sign in again." }
const OFFLINE: Banner = { tone: "error", message: "Couldn't reach mintask. Check your connection and try again." }
const pillClass = "h-11 w-full rounded-full text-3 font-medium md:h-10"

/** "Started 2 minutes ago", from the server's count, so it renders the same on both sides. */
function startedAgo(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  if (minutes < 1) return "Started less than a minute ago"
  return `Started ${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`
}

function Command({ children }: { children: ReactNode }) {
  return <code className="font-mono text-foreground">{children}</code>
}

/**
 * The approval card for `mt login`. It always starts at the code form; the
 * typed code's lookup result lives only in this component's state, so no
 * link can open the confirm step.
 */
export function DeviceLogin() {
  const [view, setView] = useState<DeviceView>({ state: "enter" })
  const [step, setStep] = useState(0)
  const titleRef = useRef<HTMLHeadingElement>(null)

  // After each step swaps the card in place, move focus to the new heading.
  // The confirm card focuses its heading too, never Approve, so Enter alone
  // cannot approve a login.
  useEffect(() => {
    if (step > 0) titleRef.current?.focus()
  }, [step])

  function show(next: DeviceView) {
    setView(next)
    setStep((n) => n + 1)
  }

  switch (view.state) {
    case "enter":
    case "not_found":
      return <EnterCode titleRef={titleRef} notFound={view.state === "not_found"} onFound={show} />
    case "pending":
      return <Confirm titleRef={titleRef} login={view} onDecided={show} />
    case "approved":
      return (
        <Outcome titleRef={titleRef} icon={<SquareTerminal />} title="Login approved">
          <p>Return to your terminal. mt finishes signing in on its own, and you can close this tab.</p>
        </Outcome>
      )
    case "denied":
      return (
        <Outcome titleRef={titleRef} icon={<CircleX />} title="Login denied">
          <p>
            mt was not signed in. If you meant to sign in, run <Command>mt login</Command> again.
          </p>
        </Outcome>
      )
    case "used":
    case "expired":
      return (
        <Outcome titleRef={titleRef} icon={<TimerOff />} title="This code no longer works">
          <p>
            It expired or was already used. Run <Command>mt login</Command> in your terminal for a
            new code.
          </p>
        </Outcome>
      )
    case "too_many_tries":
      return (
        <Outcome titleRef={titleRef} icon={<ShieldAlert />} title="Too many tries">
          <p>Too many wrong codes were entered. Wait 10 minutes, then reload this page and type the code again.</p>
        </Outcome>
      )
  }
}

type TitleRef = { titleRef: RefObject<HTMLHeadingElement | null> }

function Outcome({ titleRef, icon, title, children }: TitleRef & { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <>
      <span aria-hidden="true" className="mb-4 block text-muted-foreground [&_svg]:size-5">
        {icon}
      </span>
      <AuthTitle ref={titleRef}>{title}</AuthTitle>
      <AuthBody>{children}</AuthBody>
    </>
  )
}

type EnterCodeProps = TitleRef & {
  notFound: boolean
  onFound: (view: CliLoginView) => void
}

function EnterCode({ titleRef, notFound, onFound }: EnterCodeProps) {
  const [value, setValue] = useState("")
  const [error, setError] = useState<string | undefined>()
  const [banner, setBanner] = useState<Banner | null>(null)
  const [checking, setChecking] = useState(false)
  const running = useRef(false)
  const inputRef = useRef<HTMLInputElement>(null)

  function invalid() {
    setError(CODE_ERROR)
    inputRef.current?.focus()
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (running.current) return
    // Same shape as the server's check; the server rejects any letter outside
    // the code alphabet as malformed, without counting it as a wrong code.
    const typed = value.toUpperCase().replace(/[^A-Z0-9]/g, "")
    if (typed.length !== 8) return invalid()
    setError(undefined)
    setBanner(null)
    running.current = true
    setChecking(true)
    let result: DeviceLookupResult
    try {
      result = await lookupDeviceLogin(`${typed.slice(0, 4)}-${typed.slice(4)}`)
    } catch {
      result = { state: "error" }
    }
    running.current = false
    setChecking(false)
    if (result.state === "malformed") invalid()
    else if (result.state === "signed_out") setBanner(SIGNED_OUT)
    else if (result.state === "error") setBanner(OFFLINE)
    else onFound(result)
  }

  return (
    <>
      <AuthTitle ref={titleRef}>
        {notFound ? "We couldn't find that code" : "Sign in to mt"}
      </AuthTitle>
      <AuthSubtitle>
        {notFound
          ? "Check the code in your terminal and type it again."
          : "Type the code shown in your terminal."}
      </AuthSubtitle>
      <FormAlert banner={banner} />
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="mt-6 flex flex-col gap-4">
        <Field id="login-code" label="Login code" error={error}>
          <Input
            ref={inputRef}
            id="login-code"
            name="code"
            autoComplete="one-time-code"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            autoFocus
            placeholder="ABCD-EFGH"
            maxLength={20}
            value={value}
            onChange={(event) => {
              setValue(event.target.value)
              if (error) setError(undefined)
            }}
            className={cn(authInputClass, "font-mono tracking-[0.08em] uppercase placeholder:normal-case")}
            {...describe("login-code", { error })}
          />
        </Field>
        <SubmitButton pending={checking} pendingLabel="Checking…" className="mt-2">
          Continue
        </SubmitButton>
      </form>
    </>
  )
}

type ConfirmProps = TitleRef & {
  login: Pending
  onDecided: (view: DeviceView) => void
}

function Confirm({ titleRef, login, onDecided }: ConfirmProps) {
  const [busy, setBusy] = useState<"approve" | "deny" | null>(null)
  const [atKeyCap, setAtKeyCap] = useState(login.atKeyCap)
  const [banner, setBanner] = useState<Banner | null>(null)
  const running = useRef(false)

  async function decide(kind: "approve" | "deny") {
    if (running.current) return
    running.current = true
    setBusy(kind)
    setBanner(null)
    let result: DeviceDecisionResult
    try {
      result = await (kind === "approve" ? approveDeviceLogin : denyDeviceLogin)(login.loginCode)
    } catch {
      result = { state: "error" }
    }
    running.current = false
    setBusy(null)
    if (result.state === "key_limit") setAtKeyCap(true)
    else if (result.state === "signed_out") setBanner(SIGNED_OUT)
    else if (result.state === "error") setBanner(OFFLINE)
    // key_limit never reaches the page view: it only hides Approve above.
    else onDecided(result)
  }

  const keyLimit: Banner | null = atKeyCap
    ? {
        tone: "error",
        message: (
          <>
            You have reached the limit of 20 active API keys. Revoke one in the API keys dialog on{" "}
            <Link href="/projects" target="_blank" className={bannerLinkClass}>
              Projects
            </Link>
            , then reload this page and type the code again.
          </>
        ),
      }
    : null

  return (
    <>
      <AuthTitle ref={titleRef}>Approve this login?</AuthTitle>
      <AuthBody>
        <p>
          A computer calling itself{" "}
          <strong className="font-medium break-all text-foreground">{login.machineName}</strong> wants
          to sign in to mt.
        </p>
        <p className="mt-1">
          {startedAgo(login.startedSecondsAgo)}
          {login.location ? ` from ${login.location}` : null}.
        </p>
      </AuthBody>
      <div className="mt-5 rounded-[10px] bg-muted px-4 py-4 text-center">
        <p className="text-3 text-muted-foreground">Does this match the code in your terminal?</p>
        <p className="mt-1.5 font-mono text-7 font-semibold tracking-[0.08em] text-foreground">
          {login.loginCode}
        </p>
      </div>
      <p className="mt-4 flex gap-2 text-3 leading-5 text-foreground">
        <ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <span>
          Only approve if you just ran <Command>mt login</Command> yourself. Approving gives that
          computer full access to your account.
        </span>
      </p>
      {login.replacesKeyName ? (
        <p className="mt-4 text-3 leading-5 text-muted-foreground">
          This replaces your key{" "}
          <span className="font-medium break-all text-foreground">{login.replacesKeyName}</span>, which
          will stop working.
        </p>
      ) : null}
      <FormAlert banner={keyLimit ?? banner} />
      <div className="mt-6 flex flex-col gap-3">
        {atKeyCap ? null : (
          <DecisionButton busy={busy} kind="approve" onClick={() => void decide("approve")}>
            Approve
          </DecisionButton>
        )}
        <DecisionButton busy={busy} kind="deny" onClick={() => void decide("deny")}>
          Deny
        </DecisionButton>
      </div>
    </>
  )
}

/**
 * Approve or Deny. While either runs, both are aria-disabled (not disabled, so
 * focus stays put) and the click handler ignores repeats.
 */
function DecisionButton({
  kind,
  busy,
  onClick,
  children,
}: {
  kind: "approve" | "deny"
  busy: "approve" | "deny" | null
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Button
      type="button"
      variant={kind === "approve" ? "default" : "outline"}
      onClick={onClick}
      aria-disabled={busy ? true : undefined}
      data-pending={busy ? "" : undefined}
      className={cn(pillClass, "data-pending:cursor-default data-pending:opacity-70")}
    >
      {busy === kind ? (
        <>
          <Loader2 aria-hidden="true" className="size-4 animate-spin" />
          {kind === "approve" ? "Approving…" : "Denying…"}
        </>
      ) : (
        children
      )}
    </Button>
  )
}
