/**
 * opencode-notifications — a small attention inbox for OpenCode Desktop.
 *
 * Aggregates pending permission requests, failed recent sessions and MCP
 * servers that failed or need a sign-in. A titlebar item shows the count.
 */

const { Command, MenuItem, Panel, Plugin, TitlebarItem } = require("@opencode/plugin/gui")
const { Schema } = require("effect")
const { createEffect, createSignal, onCleanup } = require("solid-js")
const { EVENT_TYPES, collectAlerts, refreshAlerts } = require("../features/inbox/alerts.cjs")
const { BELL_ICON, bellIcon } = require("../shared/bell-icon.cjs")
const { createTitlebarItem } = require("./titlebar-item.cjs")
const { i18n, renderPanel } = require("../pages/inbox-panel.cjs")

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
  icons: { inbox: BELL_ICON, inboxUnread: bellIcon(1) },
  stores: {
    inbox: {
      scope: "global",
      schema: Schema.Struct({ data: Schema.String }),
      initial: { data: "" },
    },
  },
  setup(ctx) {
    const [status, setStatus] = createSignal({ alerts: [], errors: [], error: false, loading: true })
    const alerts = () => status().alerts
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

    const reload = () => refreshAlerts(ctx, setStatus)
    const schedule = () => {
      if (timer) return
      timer = setTimeout(() => {
        timer = undefined
        void reload()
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

    void reload()

    ctx.add(Panel, () => ({
      id: "inbox",
      region: "side",
      list: () => [{ id: "inbox", title: ctx.t("inbox.title") }],
      render: () => renderPanel(ctx, unread, status, () => void reload(), markRead, markAll),
    }))

    ctx.add(TitlebarItem, () => createTitlebarItem(ctx, unread(), () => openInbox(ctx)))

    ctx.add(Command, () => ({
      id: "inbox",
      title: ctx.t("command.title"),
      description: ctx.t("command.description"),
      keywords: "notifications notifications уведомления approval mcp failed",
      slash: { name: "inbox" },
      run: () => {
        openInbox(ctx)
        void reload()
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
module.exports.__test = { collectAlerts, refreshAlerts, createTitlebarItem, renderPanel }
