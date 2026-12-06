const EVENT_TYPES = [
  "permission.asked",
  "permission.replied",
  "session.idle",
  "session.status",
  "session.execution.failed",
  "session.deleted",
  "mcp.status.changed",
]

const READ_RETENTION = 500

function readAlertIds(data) {
  try {
    const parsed = JSON.parse(data || "{}")
    return new Set(Array.isArray(parsed.read) ? parsed.read.filter((id) => typeof id === "string") : [])
  } catch {
    return new Set()
  }
}

function rememberReadAlerts(ids, alerts, id) {
  const next = new Set(ids)
  for (const alert of alerts) {
    if (alert.kind === "failed" && (id === undefined || alert.id === id)) next.add(alert.id)
  }
  return [...next].slice(-READ_RETENTION)
}

function isUnread(alert, ids) {
  return alert.kind !== "failed" || !ids.has(alert.id)
}

async function collectAlerts(ctx) {
  const alerts = []
  const errors = []
  const recent = Date.now() - 7 * 24 * 60 * 60 * 1000

  for (const id of ctx.servers.list()) {
    const server = ctx.servers.get(id)
    if (!server || !server.client) continue

    try {
      const response = await server.client.permission.request.list()
      for (const request of response.data || []) {
        const detail = request.message || [request.action, ...(request.resources || [])].filter(Boolean).join(" ")
        alerts.push({
          id: `permission:${id}:${request.id}`,
          kind: "permission",
          server: id,
          sessionID: request.sessionID,
          title: ctx.t("alert.permission"),
          detail,
          tone: "warning",
        })
      }
    } catch {
      errors.push({ source: id, kind: "permission" })
    }

    try {
      const response = await server.client.mcp.list()
      for (const mcp of response.data || []) {
        const status = typeof mcp.status === "string" ? mcp.status : mcp.status && mcp.status.status
        if (status !== "failed" && status !== "needs_auth") continue
        const reason = mcp.status && typeof mcp.status === "object" ? mcp.status.error : undefined
        alerts.push({
          id: `mcp:${id}:${mcp.name}`,
          kind: "mcp",
          server: id,
          title: status === "needs_auth" ? ctx.t("alert.mcpAuth") : ctx.t("alert.mcpFailed"),
          detail: mcp.name + (reason ? ` — ${reason}` : ""),
          tone: "danger",
        })
      }
    } catch {
      errors.push({ source: id, kind: "mcp" })
    }

    try {
      const response = await server.client.session.list({ limit: 50, order: "desc" })
      for (const session of response.data || []) {
        if (session.outcome !== "failed") continue
        if (session.time && session.time.updated && session.time.updated < recent) continue
        alerts.push({
          id: `failed:${id}:${session.id}:${session.time && session.time.updated ? session.time.updated : ""}`,
          kind: "failed",
          server: id,
          sessionID: session.id,
          title: ctx.t("alert.failed"),
          detail: session.title || session.id,
          tone: "danger",
        })
      }
    } catch {
      errors.push({ source: id, kind: "sessions" })
    }
  }

  return { alerts, errors }
}

async function refreshAlerts(ctx, update) {
  try {
    const result = await collectAlerts(ctx)
    update((previous) => {
      const alerts = result.errors.length
        ? [...new Map([...previous.alerts, ...result.alerts].map((alert) => [alert.id, alert])).values()]
        : result.alerts
      return { alerts, errors: result.errors, error: false, loading: false }
    })
    return result
  } catch (error) {
    update((previous) => ({ ...previous, error: true, loading: false }))
    return { error }
  }
}

module.exports = { EVENT_TYPES, READ_RETENTION, readAlertIds, rememberReadAlerts, isUnread, collectAlerts, refreshAlerts }
