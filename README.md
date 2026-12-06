# opencode-notifications

Небольшой центр уведомлений для OpenCode Desktop: подтверждения, упавшие сессии и проблемы MCP.

В заголовке окна появляется иконка с количеством; клик открывает панель **Notifications**. Команда `/inbox` делает то же.

## Что собирает

- **Approval required** — заявки на подтверждение от сессий;
- **Session failed** — сессии с `outcome: failed` за последние 7 дней;
- **MCP** — серверы в состоянии `failed` или `needs_auth`.

Клик по сессии открывает её вкладку; клик по MCP открывает **Settings → Servers**.

Обновление событийное: подписка на `permission.*`, `session.idle`, `session.status`, `session.execution.failed`, `session.deleted`, `mcp.status.changed`. Кнопка **Refresh** и открытие панели перечитывают состояние вручную.

## Установка

```bash
git clone https://github.com/ckotch47/opencode-notifications.git \
  ~/.config/opencode/plugins/opencode-notifications
```

Перезапустите Desktop или **Settings → Extensions → Plugins → `opencode-notifications` → Reload**.

Открыть: `/inbox`, иконка в titlebar или пункт **Notifications** в меню «+».

## Ограничения

- Пока только Desktop (GUI-плагин).
- Учитываются только серверы, которые приложение уже показывает.
- «Прочитано» сохраняется только для уведомлений об упавших сессиях; активные запросы на подтверждение и ошибки MCP остаются видимыми, пока не разрешатся.
- Отдельного архива прочитанных уведомлений нет: завершённые/прочитанные ошибки сессий исчезают из списка уведомлений.

## Разработка

```bash
npm test
```

Тест проверяет агрегацию заявок, MCP-ошибок и упавших сессий на фейковом сервере.

## Лицензия

MIT. См. [LICENSE](LICENSE).

# Implementation layout

The build writes the self-contained GUI bundle to `gui-experimental.cjs`;
`src/app/titlebar-item.cjs` owns titlebar state presentation. The inbox alert
collection/refresh use case lives in `src/features/inbox/alerts.cjs`; the custom
titlebar bell asset/variant is in `src/shared/bell-icon.cjs`. This intentionally
keeps the pilot to useful `app`, `features`, and `shared` boundaries rather than
introducing empty FSD layers.

The panel distinguishes initial loading, empty, partial source failures and
total refresh failure. Refresh failures retain the previous alerts; retry is
available through Refresh. The titlebar keeps its custom bell silhouette with
an unread-only dot, while the numeric count label and translated accessible
title communicate unread count.
