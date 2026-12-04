/**
 * opencode-notifications — a small attention inbox for OpenCode Desktop.
 *
 * Aggregates pending permission requests, failed recent sessions and MCP
 * servers that failed or need a sign-in. A titlebar item shows the count.
 */

const { Command, MenuItem, Panel, Plugin, TitlebarItem } = require("@opencode/plugin/gui")
const { Schema } = require("effect")
const { createEffect, createSignal, onCleanup } = require("solid-js")

const BELL_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none"><path d="M8 2.25a3.75 3.75 0 0 0-3.75 3.75v3l-1.1 2.25h9.7L11.75 9V6A3.75 3.75 0 0 0 8 2.25Z" stroke="currentColor" stroke-linejoin="round"/><path d="M6.5 13.25a1.55 1.55 0 0 0 3 0" stroke="currentColor" stroke-linecap="round"/></svg>'

const EVENT_TYPES = [
  "permission.asked",
  "permission.replied",
  "session.idle",
  "session.status",
  "session.execution.failed",
  "session.deleted",
  "mcp.status.changed",
]

/* ------------------------------------------------------------------ i18n */

const i18n = {
  en: {
    "inbox.title": "Notifications",
    "inbox.short": "Alerts",
    "command.title": "Open Notifications",
    "command.description": "Approvals, failed sessions and MCP errors",
    "inbox.empty": "Nothing needs attention",
    "inbox.sessions": "Sessions",
    "inbox.mcp": "MCP",
    "alert.permission": "Approval required",
    "alert.failed": "Session failed",
    "alert.mcpAuth": "Sign-in required",
    "alert.mcpFailed": "MCP server failed",
    "refresh": "Refresh",
    "inbox.readAll": "Mark all read",
    "toast.noSession": "Open a session to see notifications",
  },
  ru: {
    "inbox.title": "Уведомления",
    "inbox.short": "Оповещения",
    "command.title": "Открыть уведомления",
    "command.description": "Подтверждения, ошибки сессий и MCP",
    "inbox.empty": "Ничего не требует внимания",
    "inbox.sessions": "Сессии",
    "inbox.mcp": "MCP",
    "alert.permission": "Нужно подтверждение",
    "alert.failed": "Сессия завершилась ошибкой",
    "alert.mcpAuth": "Нужен вход",
    "alert.mcpFailed": "MCP-сервер упал",
    "refresh": "Обновить",
    "inbox.readAll": "Прочитать все",
    "toast.noSession": "Откройте сессию, чтобы увидеть уведомления",
  },
}

/* ------------------------------------------------------------------ data */

async function collectAlerts(ctx) {
  const alerts = []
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
      // A server that does not answer is skipped.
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
      // MCP listing is optional.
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
      // Session history is optional.
    }
  }

  return alerts
}

/* -------------------------------------------------------------------- ui */

function el(tag, props, ...children) {
  const node = document.createElement(tag)
  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (value === undefined || value === null) continue
      if (key === "class") node.className = value
      else if (key === "text") node.textContent = value
      else if (key === "style") node.style.cssText = value
      else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2).toLowerCase(), value)
      else node.setAttribute(key, value)
    }
  }
  for (const child of children.flat(4)) {
    if (child === undefined || child === null || child === false) continue
    node.append(child)
  }
  return node
}

function openAlert(ctx, alert) {
  if (alert.kind === "mcp") {
    ctx.layout.settings("servers")
    return
  }
  if (!alert.sessionID) return
  ctx.tabs.open({ server: alert.server, id: alert.sessionID }, { focus: true })
}

function renderPanel(ctx, unread, reload, markRead, markAll) {
  const root = el("div", {
    class: "flex h-full min-h-0 flex-col",
    style: "background: var(--v2-background-bg-base);",
  })
  const list = el("div", { class: "min-h-0 flex-1 overflow-y-auto px-2 pb-2" })
  const count = el("span", { class: "text-[11px] text-v2-text-text-faint" })
  const refresh = el(
    "button",
    {
      type: "button",
      class: "flex size-6 shrink-0 items-center justify-center rounded-[6px] text-v2-icon-icon-muted hover:bg-v2-overlay-simple-overlay-hover",
      title: ctx.t("refresh"),
      "aria-label": ctx.t("refresh"),
      onclick: () => reload(),
    },
    el("span", { text: "↻" }),
  )
  const readAll = el(
    "button",
    {
      type: "button",
      class: "flex h-6 shrink-0 items-center rounded-[6px] px-1.5 text-[11px] text-v2-text-text-muted hover:bg-v2-overlay-simple-overlay-hover",
      title: ctx.t("inbox.readAll"),
      onclick: () => markAll(),
    },
    el("span", { text: ctx.t("inbox.readAll") }),
  )
  root.append(
    el(
      "div",
      { class: "flex shrink-0 items-center gap-2 px-2 pb-1 pt-2" },
      el("div", { class: "min-w-0 flex-1 truncate px-1 text-[13px] font-medium text-v2-text-text-base", text: ctx.t("inbox.title") }),
      count,
      readAll,
      refresh,
    ),
    list,
  )

  createEffect(() => {
    const items = unread()
    count.textContent = String(items.length)
    readAll.style.display = items.length ? "flex" : "none"
    list.replaceChildren()
    if (!items.length) {
      list.append(el("div", { class: "px-1 py-2 text-[12px] text-v2-text-text-faint", text: ctx.t("inbox.empty") }))
      return
    }
    for (const kind of ["permission", "failed", "mcp"]) {
      const group = items.filter((item) => item.kind === kind)
      if (!group.length) continue
      list.append(
        el("div", {
          class: "px-1.5 pb-0.5 pt-2 text-[10px] uppercase tracking-wide text-v2-text-text-faint",
          text: kind === "mcp" ? ctx.t("inbox.mcp") : ctx.t("inbox.sessions"),
        }),
      )
      for (const alert of group) {
        const row = el(
          "button",
          {
            type: "button",
            class: "flex w-full items-start gap-2 rounded-[6px] px-1.5 py-1.5 text-left hover:bg-v2-overlay-simple-overlay-hover",
            onclick: () => {
              markRead(alert.id)
              openAlert(ctx, alert)
            },
          },
          el("span", {
            class: "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full text-[10px] font-medium",
            style:
              alert.tone === "danger"
                ? "background: color-mix(in srgb, var(--v2-state-fg-danger) 18%, transparent); color: var(--v2-state-fg-danger);"
                : "background: color-mix(in srgb, var(--v2-state-fg-warning) 18%, transparent); color: var(--v2-state-fg-warning);",
            text: kind === "mcp" ? "M" : "!",
          }),
          el(
            "span",
            { class: "min-w-0 flex-1" },
            el("span", { class: "block truncate text-[12px] text-v2-text-text-base", text: alert.title }),
            el("span", { class: "block truncate text-[10px] text-v2-text-text-faint", text: alert.detail }),
          ),
        )
        list.append(row)
      }
    }
  })
  return root
}

async function refreshAlerts(ctx, alerts) {
  try {
    const next = await collectAlerts(ctx)
    alerts(next)
  } catch {
    // Keep the previous list on a transient failure.
  }
}

function openInbox(ctx) {
  const session = ctx.sessions.current() || ctx.sessions.list()[0]
  if (!session) {
    ctx.toast.show({ title: ctx.t("inbox.title"), description: ctx.t("toast.noSession"), variant: "warning" })
    return
  }
  const key = `${ctx.id}:inbox`
  if (!ctx.layout.side.opened(session)) ctx.layout.side.toggle(session)
  ctx.layout.open(key, session, { tab: "select" })
}

module.exports = Plugin.define({
  i18n,
  icons: { inbox: BELL_ICON },
  stores: {
    inbox: {
      scope: "global",
      schema: Schema.Struct({ data: Schema.String }),
      initial: { data: "" },
    },
  },
  setup(ctx) {
    const [alerts, setAlerts] = createSignal([])
    const inbox = ctx.stores.inbox
    const readIds = () => {
      try {
        const parsed = JSON.parse(inbox.value && inbox.value.data ? inbox.value.data : "{}")
        return new Set(Array.isArray(parsed.read) ? parsed.read : [])
      } catch {
        return new Set()
      }
    }
    const markRead = (id) => {
      const ids = readIds()
      ids.add(id)
      inbox.set({ data: JSON.stringify({ read: [...ids].slice(-500) }) })
    }
    const markAll = () => {
      const ids = readIds()
      for (const alert of alerts()) ids.add(alert.id)
      inbox.set({ data: JSON.stringify({ read: [...ids].slice(-500) }) })
    }
    const unread = () => {
      const ids = readIds()
      return alerts().filter((alert) => !ids.has(alert.id))
    }
    const controller = new AbortController()
    const started = new Set()
    let timer

    const schedule = () => {
      if (timer) return
      timer = setTimeout(() => {
        timer = undefined
        void refreshAlerts(ctx, setAlerts)
      }, 500)
      if (timer.unref) timer.unref()
    }

    const listen = async (server) => {
      try {
        for await (const event of server.client.event.subscribe({ types: EVENT_TYPES }, { signal: controller.signal })) {
          void event
          schedule()
        }
      } catch {
        // A server without an event stream just stays on manual refresh.
      }
    }

    createEffect(() => {
      for (const id of ctx.servers.list()) {
        if (started.has(id)) continue
        const server = ctx.servers.get(id)
        if (!server) continue
        started.add(id)
        void listen(server)
      }
    })

    void refreshAlerts(ctx, setAlerts)

    ctx.add(Panel, () => ({
      id: "inbox",
      region: "side",
      width: 320,
      list: () => [{ id: "inbox", title: ctx.t("inbox.title") }],
      render: () => renderPanel(ctx, unread, () => void refreshAlerts(ctx, setAlerts), markRead, markAll),
    }))

    ctx.add(TitlebarItem, () => {
      const items = unread()
      return {
        id: "inbox",
        label: items.length ? String(items.length) : "",
        title: ctx.t("inbox.title"),
        icon: items.length ? "notifications" : ctx.icons.inbox,
        run: () => openInbox(ctx),
      }
    })

    ctx.add(Command, () => ({
      id: "inbox",
      title: ctx.t("command.title"),
      description: ctx.t("command.description"),
      keywords: "notifications notifications уведомления approval mcp failed",
      slash: { name: "inbox" },
      run: () => {
        openInbox(ctx)
        void refreshAlerts(ctx, setAlerts)
      },
    }))

    ctx.add(MenuItem, () => ({
      menu: "session.panel",
      id: "inbox",
      title: ctx.t("inbox.title"),
      icon: "notifications",
      run: () => openInbox(ctx),
    }))

    onCleanup(() => {
      controller.abort()
      if (timer) clearTimeout(timer)
    })
  },
})

module.exports.default = module.exports
module.exports.__esModule = true
module.exports.__test = { collectAlerts }
