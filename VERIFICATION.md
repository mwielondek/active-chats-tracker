# Verification

Date: 2026-10-24. Target: Dia on macOS, Chromium Manifest V3. Built locally with the Sites workflow; nothing registered or published.

## Automated

`npm test`: **20 passed, 0 failed**.

- Private personal, project, custom-GPT and legacy conversation URLs; parameter removal; refusal of untrusted or incomplete links.
- Duplicate saves, latest-save age reset, archive/restore, moving categories, unique category names, and safe category deletion rules.
- Five-day amber boundary, same-day labels and future-date clamping.
- Backup round trip, invalid and oversized input, unsupported schemas, duplicate IDs, dangling category references, and extra-field removal.
- Concurrent writes without lost records, failed writes without false success, queue recovery, worker restart with persisted data, and explicit backup recovery from corrupt storage.
- Production background module and client integration with mocked Chrome APIs: caller checks, asynchronous responses, current-tab-only queries, storage change filtering and error propagation.
- Manifest limited to `activeTab` and `storage`, with no host permissions or content scripts.

`npm run build`: **passed**. Preview adapter and fictional samples are excluded from the installed package.

## Browser QA

Performed through the in-app browser against the local preview, using clearly labeled sample data:

- Archive → active/archive counts update; Undo restores the row.
- Archive view → Restore returns the chat to Active.
- Add category, move chat between groups, refuse a duplicate category name visibly, delete an empty category.
- Reload retains the sample tracker’s state.
- Save popup → choose category → success message and live update in the open dashboard.
- Repeat save into a different category updates the same record without duplication.
- Simulated preview storage failure shows an explicit “Not saved” error without a success message; a reload removes the temporary test override.
- Export backup → alter tracker → import → Cancel leaves data unchanged → confirmed replacement restores it.
- Invalid backup files are refused before replacement and leave counts unchanged.
- Keyboard arrow navigation switches Active/Archive; Space finishes a chat and returns focus to the Active tab. Dialogs use native modal focus behavior.
- Light and dark appearance inspected visually; 390px narrow viewport has no horizontal overflow. Amber age badges show the save date on hover and expose it to accessibility tools.

Screenshots and test-only backup files are in ignored `outputs/`.

## Limits

The native Mac was locked when Dia inspection was attempted. The extension was **not installed in the user’s profile**, and real ChatGPT capture, actual chat reopening and persistence across a complete Dia restart remain unverified. The production API boundary was tested with mocks; browser QA used the isolated preview adapter. This does not substitute for the final Dia smoke test described in README.
