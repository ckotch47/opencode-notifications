const { bellIcon } = require("../shared/bell-icon.cjs")

function createTitlebarItem(ctx, items, run) {
  const count = items.length
  const label = count ? String(count) : ""
  const title = count ? ctx.t("inbox.unread", { count }) : ctx.t("inbox.title")
  return {
    id: "inbox",
    label,
    title,
    ariaLabel: title,
    icon: count ? ctx.icons.inboxUnread : ctx.icons.inbox,
    run,
  }
}

module.exports = { createTitlebarItem }
