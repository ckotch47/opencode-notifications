const { createEffect } = require("solid-js")
const { el } = require("../shared/dom.cjs")

const i18n = {
  en: {
    "inbox.title": "Notifications",
    "inbox.short": "Alerts",
    "command.title": "Open Notifications",
    "command.description": "Approvals, failed sessions and MCP errors",
    "inbox.empty": "Nothing needs attention",
    "inbox.loading": "Loading notifications…",
    "inbox.error": "Could not load notifications.",
    "inbox.partial": "Some notification sources could not be loaded.",
    "inbox.unread": "{{count}} unread notifications",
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
    "inbox.loading": "Загрузка уведомлений…",
    "inbox.error": "Не удалось загрузить уведомления.",
    "inbox.partial": "Не удалось загрузить часть источников уведомлений.",
    "inbox.unread": "Непрочитанных уведомлений: {{count}}",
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


function openAlert(ctx, alert) {
  if (alert.kind === "mcp") {
    ctx.layout.settings("servers")
    return
  }
  if (!alert.sessionID) return
  ctx.tabs.open({ server: alert.server, id: alert.sessionID }, { focus: true })
}

function renderPanel(ctx, unread, status, reload, markRead, markAll) {
  const root = el("div", {
    class: "flex h-full min-h-0 flex-col",
    style: "background: var(--v2-background-bg-base);",
  })
  const list = el("div", { class: "min-h-0 flex-1 overflow-y-auto px-2 pb-2" })
  const notice = el("div", { class: "px-2 py-1 text-[11px] text-v2-text-text-faint", role: "status", "aria-live": "polite" })
  const count = el("span", {
    class: "text-[11px] text-v2-text-text-faint",
    role: "status",
    "aria-live": "polite",
    "aria-atomic": "true",
  })
  const countValue = el("span", { "aria-hidden": "true" })
  const countAccessible = el("span", { class: "sr-only" })
  count.append(countValue, countAccessible)
  const refresh = el(
    "button",
    {
      type: "button",
      class: "flex size-8 shrink-0 items-center justify-center rounded-[6px] text-v2-icon-icon-muted hover:bg-v2-overlay-simple-overlay-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-v2-border-border-focus",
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
      class: "flex h-8 shrink-0 items-center rounded-[6px] px-2 text-[11px] text-v2-text-text-muted hover:bg-v2-overlay-simple-overlay-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-v2-border-border-focus",
      title: ctx.t("inbox.readAll"),
      "aria-label": ctx.t("inbox.readAll"),
      onclick: () => markAll(),
    },
    el("span", { text: ctx.t("inbox.readAll") }),
  )
  root.append(
    el(
      "div",
      { class: "flex shrink-0 items-center gap-2 px-2 pb-1 pt-2" },
      el("div", { class: "min-w-0 flex-1 truncate px-1 text-[12px] font-medium text-v2-text-text-base", text: ctx.t("inbox.title") }),
      count,
      readAll,
      refresh,
    ),
    notice,
    list,
  )

  createEffect(() => {
    const items = unread()
    const state = status()
    countValue.textContent = String(items.length)
    countAccessible.textContent = ctx.t("inbox.unread", { count: items.length })
    notice.textContent = state.loading && !state.alerts.length
      ? ctx.t("inbox.loading")
      : state.error
        ? ctx.t("inbox.error")
        : state.errors.length
          ? ctx.t("inbox.partial")
          : ""
    notice.setAttribute("role", state.error ? "alert" : "status")
    notice.style.display = notice.textContent ? "block" : "none"
    readAll.style.display = items.length ? "flex" : "none"
    list.replaceChildren()
    if (!items.length) {
      if (state.loading || state.error || state.errors.length) return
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
            class: "flex min-h-8 w-full items-start gap-2 rounded-[6px] px-2 py-1 text-left hover:bg-v2-overlay-simple-overlay-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-v2-border-border-focus",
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


module.exports = { i18n, openAlert, renderPanel }
