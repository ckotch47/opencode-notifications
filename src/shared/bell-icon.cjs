const BELL_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none"><path d="M8 2.25a3.75 3.75 0 0 0-3.75 3.75v3l-1.1 2.25h9.7L11.75 9V6A3.75 3.75 0 0 0 8 2.25Z" stroke="currentColor" stroke-linejoin="round"/><path d="M6.5 13.25a1.55 1.55 0 0 0 3 0" stroke="currentColor" stroke-linecap="round"/></svg>'

function bellIcon(unreadCount) {
  const dot = unreadCount > 0
    ? '<circle cx="13" cy="3" r="2" fill="currentColor"/>'
    : ""
  return BELL_ICON.replace("</svg>", `${dot}</svg>`)
}

module.exports = { BELL_ICON, bellIcon }
