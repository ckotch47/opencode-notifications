const assert = require("node:assert")
const Module = require("node:module")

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
  createEffect: (fn) => fn(),
  onCleanup: () => {},
}
const loads = Module._load
Module._load = function (request, parent, isMain) {
  if (request === "@opencode/plugin/gui") return gui
  if (request === "solid-js") return solid
  return loads.call(this, request, parent, isMain)
}

const plugin = require("../gui-experimental.cjs")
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
  t,
}

;(async () => {
  const alerts = await plugin.__test.collectAlerts(ctx)
  assert.strictEqual(alerts.length, 3)
  assert.deepStrictEqual(alerts.map((alert) => alert.kind).sort(), ["failed", "mcp", "permission"])
  assert.ok(alerts.some((alert) => alert.title === t("alert.permission")))
  assert.ok(alerts.some((alert) => alert.detail.includes("boom")))
  assert.ok(alerts.some((alert) => alert.sessionID === "s2"))
  console.log("OK opencode-notifications aggregation")
})().catch((error) => {
  console.error("[FAIL]", error)
  process.exit(1)
})
