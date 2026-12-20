# Active Chats

Keep a short list of ChatGPT conversations to pick up later. This Manifest V3 extension for Chrome and Dia stores titles and links in your browser profile. It has no server, runtime dependencies or analytics. [Privacy policy](PRIVACY.md)

## Install from source

1. Clone this repository and run `npm run build` with Node.js 22 or newer.
2. Open `chrome://extensions/` and enable **Developer mode**.
3. Choose **Load unpacked** and select the generated **dist** directory.
4. Pin **Active Chats**, open a saved conversation on chatgpt.com and choose a category in the popup.
5. Click **Open tracker** to see your list.

**Moving to a Web Store installation?** Export a backup from the unpacked extension first. Separate installations can have separate storage. Restore the backup in the new installation and verify the list before removing the old one.

## Daily use

- Save a chat by opening its extension popup and clicking a category. The chosen category turns green with a checkmark while the instruction and layout stay in place. You can pick another category while that add popup stays open; later selections move the same chat without resetting its added date. No success banner or archive action appears in that add popup. No messages or credentials are read or copied.
- The tracker starts empty, with **Emotional exploration** and **Development-oriented**. Add or rename categories as needed. A category can only be deleted once both its active and archived chats have been moved elsewhere; keep at least one category.
- Click a chat’s title to reopen it in your browser. Your normal ChatGPT account/workspace access still applies.
- To change category, use the category selector beside the row (revealed on hover/focus on wider screens, or the small arrow on narrow screens).
- Check a chat off to archive it **only inside this tracker**. Undo immediately, or open Archive and use the restore arrow later. Archiving never modifies ChatGPT.
- Star an Active chat using the star beside its checkbox. Both empty and filled stars are always visible. Starred chats come first within their category, with oldest-added chats first in each group. Archive keeps recently finished chats first, and restoring a chat retains its star.
- Active categories show up to five chats, or all their starred chats if there are more than five. Stars count toward the normal limit: two stars leave room for three ordinary chats; six stars show those six. Archive keeps its five-chat limit. Use **Show more…** to reveal the rest and **Show less** to return to the normal limit, keeping every Active star visible. The controls appear only when there are extra chats and underline on hover or keyboard focus. Category counts always include every chat. Click a heading or chevron to collapse/expand a category. Active and Archive keep separate layout choices while the page stays open; reloading resets categories to open at their normal limits.
- Age labels use the local calendar date when a chat was **first added to this tracker**: Today, Yesterday, 2d, 3d, and so on. At **five calendar days** the label turns amber. Hover for the exact local date. Labels refresh every minute while the tracker is visible.
- A conversation can only be added once. Reopen its popup to see “This chat has already been added.” For an active chat, the softly red archive-box button archives it without opening the tracker. It stays the same size and changes to a stronger rose **Archived** state with a checkmark. Use the gentle **Undo** text beside it to restore the chat; the completed button itself does not perform an action. Already-archived chats show that indication without an archive shortcut when reopened. Move chats or restore older archives from the tracker. Repeat saves never change the original entry or date. Existing stored dates are preserved; dates overwritten by older versions cannot be recovered.

## Backups and local storage

Open the **···** menu at the top right to **Export backup** or **Restore backup**. Restore validates the entire file, explains what it contains, and asks before replacing the tracker. You can export the current tracker from that confirmation dialog first.

Data lives in `chrome.storage.local` in your browser profile. It survives browser restarts and ordinary extension reloads/updates, but **uninstalling the extension or deleting the browser profile removes its data**. It does not sync to other devices. Export a backup before moving profiles, removing the extension, or moving its folder. Keep `dist` at this stable location.

Backup JSON contains private conversation titles and links. Store it somewhere you trust. Personal backups and QA artifacts are ignored by Git.

## Development

Requires Node.js 22 or newer. No dependency installation is needed.

```sh
npm test
npm run build
npm run preview
```

- `npm test` runs the model, storage, worker and Chrome-client tests using Node’s built-in test runner.
- `npm run build` copies `extension/` into `dist/`, generates the PNG icons, and checks the minimal permission list. It does not publish anything.
- `npm run preview` prints a loopback-only URL. This is an optional development preview, **not** the installed tracker. It uses explicitly labeled fictional chats in separate browser storage. Its save popup also uses a fictional chat. The preview adapter and sample data are excluded from `dist`.
- After editing, rebuild and click **Reload** on Active Chats in `chrome://extensions/`. Reopen the popup and refresh the tracker page. Reload the same installation rather than removing it.

Source lives in `extension/`. `model.js` owns chat/category/backup rules. `repository.js` serializes changes through the background worker, preventing competing popup/dashboard writes from overwriting one another. `client.js` is the thin Chrome API boundary. The interface uses plain DOM elements and CSS, with no framework or remote assets.

## Permissions

- **`activeTab`**: temporarily reads the selected tab’s title and URL when you click the extension.
- **`storage`**: saves categories, links, dates and archive status on this device.

There are no host permissions, content scripts, message scraping, external requests, analytics, cookies or account credentials. Home pages, shared links and temporary chats cannot be saved; a saved conversation must have a private conversation URL.

## Verification and remaining check

See [VERIFICATION.md](VERIFICATION.md) for automated and browser results. Browser QA runs only in the isolated local preview with fictional records; the user's real Dia/Chrome profile is not used for testing. After building, reload the existing extension yourself to use the latest changes. Full browser-restart persistence remains a manual check.

Official references: [Chromium activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab), [local extension storage](https://developer.chrome.com/docs/extensions/reference/api/storage), and [Dia release notes](https://www.diabrowser.com/changelog).
