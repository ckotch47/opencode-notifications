const assert = require("node:assert")
const fs = require("node:fs")
const Module = require("node:module")

class Element {
  constructor(tag) {
    this.tagName = tag
    this.children = []
    this.attrs = {}
    this.style = {}
    this.className = ""
    this.textContent = ""
    this.listeners = {}
  }
  append(...nodes) { this.children.push(...nodes) }
  replaceChildren(...nodes) { this.children = nodes }
  setAttribute(name, value) { this.attrs[name] = value }
  addEventListener(type, handler) { (this.listeners[type] ||= []).push(handler) }
}
global.document = { createElement: (tag) => new Element(tag) }
const effects = []
function walk(node, visit) {
  visit(node)
  for (const child of node.children || []) if (child && child.children) walk(child, visit)
}

const gui = {
  Plugin: { define: (definition) => definition },
  Panel: { kind: "panel" },
  Command: { kind: "command" },
  MenuItem: { kind: "menu-item" },
  TitlebarItem: { kind: "registry", id: "titlebar" },
}
const solid = {
  createSignal: (value) => {
    let current = value
    return [() => current, (next) => (current = typeof next === "function" ? next(current) : next)]
  },
  createEffect: (fn) => {
    effects.push(fn)
    fn()
  },
  onCleanup: () => {},
}
const loads = Module._load
Module._load = function (request, parent, isMain) {
  if (request === "@opencode/plugin/gui") return gui
  if (request === "solid-js") return solid
  return loads.call(this, request, parent, isMain)
}

const bundle = fs.readFileSync(require.resolve("../gui-experimental.cjs"), "utf8")
assert.doesNotMatch(bundle, /require\(["']\.\.?\//, "GUI bundle must inline local modules")
const pluginModule = require("../gui-experimental.cjs")
const plugin = pluginModule.default || pluginModule
const messages = plugin.i18n.ru
const t = (key, params) => {
  let text = messages[key]
  if (text === undefined) return key
  for (const [name, value] of Object.entries(params || {})) text = text.replaceAll(`{{${name}}}`, String(value))
  return text
}

const server = {
  id: "sidecar",
  client: {
    permission: {
      request: {
        list: async () => ({
          data: [{ id: "p1", sessionID: "s1", action: "write", resources: ["/tmp/x"], message: "Approve the write" }],
        }),
      },
    },
    mcp: {
      list: async () => ({ data: [{ name: "tracker", status: { status: "failed", error: "boom" } }] }),
    },
    session: {
      list: async () => ({
        data: [
          { id: "s2", title: "Broken", outcome: "failed", time: { updated: Date.now() } },
          { id: "s3", title: "Fine", outcome: "succeeded", time: { updated: Date.now() } },
        ],
      }),
    },
  },
}
const ctx = {
  servers: { list: () => ["sidecar"], get: (id) => (id === "sidecar" ? server : undefined) },
  icons: { inbox: "opencode-notifications:inbox", inboxUnread: "opencode-notifications:inboxUnread" },
  t,
}

;(async () => {
  const alerts = await plugin.__test.collectAlerts(ctx)
  assert.strictEqual(alerts.alerts.length, 3)
  assert.deepStrictEqual(alerts.alerts.map((alert) => alert.kind).sort(), ["failed", "mcp", "permission"])
  assert.deepStrictEqual(alerts.errors, [])
  assert.ok(alerts.alerts.some((alert) => alert.title === t("alert.permission")))
  assert.ok(alerts.alerts.some((alert) => alert.detail.includes("boom")))
  assert.ok(alerts.alerts.some((alert) => alert.sessionID === "s2"))

  const { readAlertIds, rememberReadAlerts, isUnread } = plugin.__test
  const oldFailure = { id: "failed:sidecar:s-old:1", kind: "failed" }
  const newFailure = { id: "failed:sidecar:s-new:2", kind: "failed" }
  const approval = { id: "permission:sidecar:p1", kind: "permission" }
  const mcp = { id: "mcp:sidecar:tracker", kind: "mcp" }
  const persisted = JSON.stringify({ read: rememberReadAlerts(new Set(), [oldFailure], oldFailure.id) })
  const restoredRead = readAlertIds(persisted)
  assert.strictEqual(isUnread(oldFailure, restoredRead), false, "read historical failure remains dismissed after persistence")
  assert.strictEqual(isUnread(newFailure, restoredRead), true, "new failure remains visible after an older one was read")
  assert.strictEqual(isUnread(approval, restoredRead), true, "active approval cannot be dismissed")
  assert.strictEqual(isUnread(mcp, restoredRead), true, "current MCP failure cannot be dismissed")
  const bulkRead = new Set(rememberReadAlerts(restoredRead, [oldFailure, newFailure, approval, mcp]))
  assert.strictEqual(isUnread(newFailure, bulkRead), false, "mark-all reads historical failures")
  assert.strictEqual(isUnread(approval, bulkRead), true, "mark-all leaves active approvals visible")
  assert.strictEqual(isUnread(mcp, bulkRead), true, "mark-all leaves current MCP failures visible")
  const retained = rememberReadAlerts(new Set(), Array.from({ length: 510 }, (_, i) => ({ id: `failed:${i}`, kind: "failed" })))
  assert.strictEqual(retained.length, 500, "read state has bounded retention")
  assert.strictEqual(retained[0], "failed:10", "oldest read state is evicted first")

  const bellRead = plugin.__test.createTitlebarItem(ctx, [], () => {})
  const bellUnread = plugin.__test.createTitlebarItem(ctx, [{}, {}, {}], () => {})
  assert.strictEqual(bellRead.label, "")
  assert.strictEqual(bellUnread.label, "3")
  assert.strictEqual(bellRead.title, t("inbox.title"))
  assert.strictEqual(bellUnread.title, t("inbox.unread", { count: 3 }))
  assert.strictEqual(bellUnread.ariaLabel, bellUnread.title)
  assert.strictEqual(bellRead.icon, ctx.icons.inbox)
  assert.strictEqual(bellUnread.icon, ctx.icons.inboxUnread)
  const bellOneUnread = plugin.__test.createTitlebarItem(ctx, [{}], () => {})
  assert.strictEqual(bellOneUnread.label, "1")
  assert.strictEqual(bellOneUnread.icon, ctx.icons.inboxUnread, "one unread notification uses the registered visible bell icon")

  let liveUnread = []
  let markAllCalled = false
  const panel = plugin.__test.renderPanel(ctx, () => liveUnread, () => ({ alerts: [], errors: [], error: false, loading: false }), () => {}, () => {}, () => { markAllCalled = true })
  let refreshButton
  walk(panel, (node) => {
    if (node.attrs && node.attrs["aria-label"] === t("refresh")) refreshButton = node
  })
  assert.ok(refreshButton, "refresh icon control has a localized accessible name")
  assert.match(refreshButton.className, /size-8.*focus-visible:outline/)
  assert.ok(panel.children.some((node) => node.attrs && node.attrs.role === "status"), "panel exposes a semantic status region")
  const count = panel.children[0].children.find((node) => node.attrs && node.attrs.role === "status")
  assert.ok(count, "unread count is announced as a status")
  assert.strictEqual(count.attrs["aria-live"], "polite")
  assert.strictEqual(count.children[0].attrs["aria-hidden"], "true", "visual count is hidden from assistive technology")
  assert.strictEqual(count.children[1].textContent, t("inbox.unread", { count: 0 }), "localized unread count is announced")
  const readAll = panel.children[0].children.find((node) => node.attrs && node.attrs["aria-label"] === t("inbox.readAll"))
  assert.ok(readAll, "mark-all action has an explicit accessible name")
  liveUnread = [{ id: "unread", kind: "failed", title: "Failed task" }]
  effects[effects.length - 1]()
  assert.strictEqual(count.children[1].textContent, t("inbox.unread", { count: 1 }), "live unread count updates its localized announcement")
  for (const handler of readAll.listeners.click) handler()
  assert.ok(markAllCalled, "mark-all action remains operable")

  const partialCtx = {
    ...ctx,
    servers: {
      list: () => ["sidecar"],
      get: () => ({
        client: {
          permission: { request: { list: async () => { throw new Error("unavailable") } } },
          mcp: server.client.mcp,
          session: server.client.session,
        },
      }),
    },
  }
  let state = { alerts: [{ id: "kept" }], errors: [], error: false, loading: false }
  await plugin.__test.refreshAlerts(partialCtx, (next) => {
    state = typeof next === "function" ? next(state) : next
  })
  assert.strictEqual(state.loading, false)
  assert.ok(state.alerts.some((alert) => alert.id === "kept"), "partial refresh keeps previous alerts")
  assert.ok(state.errors.length > 0, "source failure is surfaced as partial load")

  const failingCtx = { servers: { list: () => { throw new Error("offline") } }, t }
  state = { alerts: [{ id: "stale" }], errors: [], error: false, loading: true }
  await plugin.__test.refreshAlerts(failingCtx, (next) => {
    state = typeof next === "function" ? next(state) : next
  })
  assert.deepStrictEqual(state.alerts, [{ id: "stale" }], "total refresh failure retains prior alerts")
  assert.strictEqual(state.error, true)
  console.log("OK opencode-notifications aggregation, bell and load states")
})().catch((error) => {
  console.error("[FAIL]", error)
  process.exit(1)
})
