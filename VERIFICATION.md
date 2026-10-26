# Verification

## 2026-10-26: star directly after the title

- Grouped the title link and star together so the star follows the title immediately, while category/date controls remain aligned to the right. The star is a separate button outside the link.
- Copied the updated app module and stylesheet into `dist`. Tests, builds and validation remain skipped at the user's request; manual validation is pending.

## 2026-10-26: checkbox left, star right

- Moved the star to the right end of each Active row, keeping the completion checkbox on the left. Copied the updated app module into `dist` for manual checking.
- Tests, builds and validation were skipped at the user's request. Manual validation is pending with the user.

## 2026-10-26: always-visible stars

- Empty and filled stars now remain visible on desktop without hover or keyboard focus. Their positions are unchanged pending the user's layout choice.
- All 28 tests passed; the preview command rebuilt `dist` successfully. Browser assertions verified full opacity for every empty star off-hover/off-focus, then verified both filled and empty states after starring a sample chat.
- Screenshot: `outputs/always-visible-stars.png`. No new tests or dependencies were added for this CSS-only change.
- Native reload was interrupted by user activity in Dia; the rebuilt files are ready for reload/refresh.

## 2026-10-25: dates and list controls

Date: 2026-10-25. Target: Dia on macOS, Chromium Manifest V3. Built locally; nothing published.

## Automated

`npm test`: **28 passed, 0 failed**.

- Private personal, project, custom-GPT and legacy URLs; untrusted and incomplete links refused.
- Active and archived duplicates refused with an identifiable error, leaving original fields and persisted data unchanged. Simultaneous saves retain only the first entry; duplicates do not attempt a storage write.
- Calendar-based Today, Yesterday, 2d and 3d labels; five-calendar-day amber boundary and future-date clamping. Separate processes verify spring/fall daylight-saving changes and local midnight in Europe/Madrid and America/New_York.
- Starred-first, oldest-added-first Active ordering with deterministic ID tie-breaking. Archive retains recently-finished-first ordering.
- Star/unstar validation, persistence through moves, archive/restore, backup and worker restart. Old records/backups default missing stars to false; invalid star values are refused.
- Existing category, archive/restore, URL, backup-validation and storage-failure recovery tests pass.
- Worker/client integration verifies duplicate error-code delivery, caller checks, current-tab-only metadata access, subscription filtering and error propagation.
- Manifest remains limited to `activeTab` and `storage`, with no host permissions or content scripts.

`npm run build`: **passed**. Preview code/sample data are excluded from `dist`. JavaScript syntax checks and `git diff --check` also passed.

## Browser QA: isolated local preview

Verified using browser assertions and visual inspection with clearly fictional records:

- Star moves a chat ahead of older unstarred chats; stars persist after reload and archive/restore. Archive has no star controls.
- Empty stars are hidden off-hover on desktop, appear on row hover and keyboard focus, and show on a touch viewport. Filled stars stay visible.
- Nine active chats in a category initially render five, including when more than five chats are starred. Show more reveals all nine; Show less returns to five. The header count stays nine.
- Archive independently limits seven chats to five and expands to seven, retaining recently-finished-first order.
- Enter collapses/expands category headings. Editing a collapsed category does not expand it. Active and Archive keep separate collapse/expansion choices.
- Changes survive rerenders after starring and saves from another popup; a page reload resets categories to open with five visible chats.
- Focus stays on a reordered star button when its row remains visible. If unstarring pushes a row below the first five, focus moves to that category's heading.
- A chat added yesterday at 23:59 displays Yesterday despite being less than 24 hours old.
- New popup save succeeds and updates the open tracker. Reopening an existing chat's popup shows the duplicate message with no category save buttons; Open tracker remains available.
- Archived duplicates show: “This chat has already been added. It's in Archived.” A stale popup encountering a concurrent archived duplicate shows this neutral message, hides save choices and does not show false success.
- Desktop light appearance and 390px dark touch appearance inspected visually. The narrow page has no horizontal overflow and all star controls remain visible on touch.
- No page console errors were recorded. Temporary fixture data and emulation overrides were restored after QA.

Screenshots are in ignored `outputs/`: `list-controls-desktop.png`, `list-controls-dark-mobile.png`, and `duplicate-archived-popup.png`.

## Installed Dia verification and limits

The existing Active Chats installation was confirmed in Dia's extension details to load `~/dev/active-chats-tracker/dist`. Reload returned “Reloaded,” and Extension options opened the updated tracker successfully. All **22 existing active chats**, across three categories, remained present. The real tracker showed calendar-correct Yesterday labels, star controls, chevrons, and five rows plus Show more for its largest category.

The Mac locked before follow-up native interaction checks. No real chat was starred, moved, archived or replaced during testing. Feature interactions above used the isolated preview; the production API boundary was covered by automated tests. Actual capture/reopening and persistence across a complete Dia restart remain unverified in this run.
