import {
  DELETE as projectDELETE,
  PATCH as projectPATCH,
} from "@/app/api/v1/projects/[id]/route"
import { DELETE as ownKeyDELETE } from "@/app/api/v1/me/key/route"
import { GET as meGET } from "@/app/api/v1/me/route"
import { GET as projectsGET, POST as projectsPOST } from "@/app/api/v1/projects/route"
import { POST as importPOST } from "@/app/api/v1/tickets/import/route"
import { POST as notesPOST } from "@/app/api/v1/tickets/[id]/notes/route"
import {
  DELETE as ticketDELETE,
  GET as ticketGET,
  PATCH as ticketPATCH,
} from "@/app/api/v1/tickets/[id]/route"
import { GET as ticketsGET, POST as ticketsPOST } from "@/app/api/v1/tickets/route"

import { ctx, readJson, request, type ApiBody } from "./helpers"

export type Result = { res: Response; status: number; json: ApiBody }

async function done(res: Response): Promise<Result> {
  return { res, status: res.status, json: await readJson(res) }
}

/**
 * A tiny typed-ish client that calls the route handlers directly. `headers`
 * (for example `x-mintask-model`) go on ticket writes: create, patch, note
 * and import.
 */
export function client(key: string | null, headers: Record<string, string> = {}) {
  return {
    me: async () => done(await meGET(request("GET", "/api/v1/me", key))),
    /** `204` with an empty body on success, so the body is left unread. */
    revokeOwnKey: async () => {
      const res = await ownKeyDELETE(request("DELETE", "/api/v1/me/key", key))
      return { res, status: res.status }
    },
    listProjects: async () => done(await projectsGET(request("GET", "/api/v1/projects", key))),
    createProject: async (body: unknown) =>
      done(await projectsPOST(request("POST", "/api/v1/projects", key, body))),
    renameProject: async (projectKey: string, body: unknown) =>
      done(
        await projectPATCH(
          request("PATCH", `/api/v1/projects/${encodeURIComponent(projectKey)}`, key, body),
          ctx(projectKey)
        )
      ),
    /** Sends `X-Confirm-Project: projectKey` unless `confirm` says otherwise (`null` omits it). */
    deleteProject: async (projectKey: string, confirm: string | null = projectKey) =>
      done(
        await projectDELETE(
          request(
            "DELETE",
            `/api/v1/projects/${encodeURIComponent(projectKey)}`,
            key,
            undefined,
            confirm === null ? {} : { "x-confirm-project": confirm }
          ),
          ctx(projectKey)
        )
      ),
    listTickets: async (query = "") =>
      done(await ticketsGET(request("GET", `/api/v1/tickets${query ? `?${query}` : ""}`, key))),
    createTicket: async (body: unknown) =>
      done(await ticketsPOST(request("POST", "/api/v1/tickets", key, body, headers))),
    getTicket: async (id: string) =>
      done(await ticketGET(request("GET", `/api/v1/tickets/${encodeURIComponent(id)}`, key), ctx(id))),
    patchTicket: async (id: string, body: unknown) =>
      done(
        await ticketPATCH(
          request("PATCH", `/api/v1/tickets/${encodeURIComponent(id)}`, key, body, headers),
          ctx(id)
        )
      ),
    deleteTicket: async (id: string) =>
      done(
        await ticketDELETE(request("DELETE", `/api/v1/tickets/${encodeURIComponent(id)}`, key), ctx(id))
      ),
    addNote: async (id: string, body: unknown) =>
      done(
        await notesPOST(
          request("POST", `/api/v1/tickets/${encodeURIComponent(id)}/notes`, key, body, headers),
          ctx(id)
        )
      ),
    importTickets: async (body: unknown, dryRun = false) =>
      done(
        await importPOST(
          request(
            "POST",
            `/api/v1/tickets/import${dryRun ? "?dry_run=1" : ""}`,
            key,
            body,
            headers
          )
        )
      ),
  }
}

export type Client = ReturnType<typeof client>
