// Types for set-password.mjs, so TypeScript tests can import it.

export declare const USAGE: string
export declare const MIN_PASSWORD_LENGTH: number
export declare const MAX_PASSWORD_LENGTH: number

export type SetPasswordArgs = {
  email: string
  name: string | null
  userId: string | null
  confirmHost: string | null
}

export type ExistingUser = { id: string; email: string }

export type SetPasswordPlan =
  | { action: "update"; userId: string }
  | {
      action: "create"
      user: { id: string; email: string; name: string; emailVerified: true }
    }
  | { action: "refuse"; reason: string }

export type PromptState = { value: string; escape: null | "esc" | "csi" | "ss3" }

export declare function initialPromptState(): PromptState
export declare function applyPromptKeys(
  state: PromptState,
  chunk: string
): PromptState & { result: null | "enter" | "cancel" }
export declare function parseArgs(argv: string[]): SetPasswordArgs
export declare function normalizeEmail(value: string): string
export declare function defaultName(email: string): string
export declare function passwordProblem(password: string, confirmation: string): string | null
export declare function planSetPassword(
  args: Pick<SetPasswordArgs, "email" | "name" | "userId">,
  existing: { byEmail: ExistingUser | null; byId: ExistingUser | null },
  newId: string
): SetPasswordPlan
