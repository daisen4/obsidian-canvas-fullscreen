# Canvas Fullscreen

Maximize an entire Canvas, or selected groups and cards, inside Obsidian or in fullscreen with one click. Exit to return to your original viewport.

## Status

Version 0.1.0 is experimental. This plugin has not been submitted to the community directory. The core operations of this display-mode revision were manually checked on macOS with Obsidian 1.15.1. This is not a claim that every environment or edge case has been tested.

## Usage

1. Open a Canvas and click its fixed expand icon to display the entire Canvas.
2. Select a group or cards. Click the expand icon next to the built-in zoom-to-selection icon in the selection toolbar.
3. By default, the Canvas fills the Obsidian work area, without entering OS fullscreen or changing your split layout. Press Esc, or click the same target icon again, to restore the original view. Esc used by an editor or another dialog is not intercepted.
4. To use OS fullscreen instead, open **Settings → Canvas Fullscreen → Display mode** and select **Fullscreen**. Press Esc to leave OS fullscreen. There is no exit button or right-click mode menu.

The default **Display mode** is **Maximize in Obsidian**. The setting applies to both icons and takes effect on the next activation; an active session keeps its original mode. Hover over an icon to see the selected mode.

The selected mode is saved in the plugin's local `data.json` for this vault. It is not included in release files or public source history. Configuration-folder syncing may carry it to your other devices; it is not guaranteed to be device-only. Missing or invalid settings fall back to Maximize in Obsidian. Save failures keep the previous mode.

The plugin fits a rectangle 1.1 times the target width and height. Small targets may zoom beyond 100%. It does not crop the selection or hide objects outside a group.

## Manual installation

When distributed, place `main.js`, `manifest.json`, and `styles.css` in your Vault's `.obsidian/plugins/canvas-fullscreen/` folder and enable the plugin in Community plugins. Preparing this candidate does not install it automatically.

Do not enable the older `canvas-fullscreen-trial` plugin at the same time. Migration from that trial requires your confirmation.

## Requirements and limitations

- Desktop only, requiring Obsidian 1.15.1 or later. Mobile is not supported.
- Manual checks on macOS with Obsidian 1.15.1 covered whole-Canvas, single and multiple selections, small and large targets, restoration in both display modes, mode switching, in-app resize behavior, editor Esc handling, and setting retention after disabling and re-enabling the plugin. Windows and Linux remain untested. Nested child fullscreen and setting retention after restarting Obsidian have not been manually checked.
- The plugin relies on Canvas internal APIs. Compatibility after Obsidian updates is not guaranteed. Moving a Canvas into a pop-out window, or using it there, is not supported.
- Fullscreen uses the original Canvas, not a read-only copy. Edits are saved normally.
- In-app maximization requires the Popover API and an identifiable Obsidian work area. It does not resize the OS window and does not move Canvas DOM nodes. Visible title and bottom status bars are excluded.
- If a video or another child element enters fullscreen, exit that view first. The plugin does not force another element out of fullscreen.
- API rejections and restoration failures produce a notice. Full restoration cannot be guaranteed if the underlying viewport API itself fails.
- The plugin makes no network requests, sends no telemetry, performs no self-updates, and does not write notes. Only an explicit change to Display mode writes the private plugin setting.

## Demo

`demo.canvas` is a standalone synthetic example. It contains no real notes, personal information, or actual data. Its sample content is in Japanese.

## Contributing and support

Issues and pull requests are welcome. This is a personal project: there is no guarantee of a reply, fix, or merge. Requests that are out of scope may be declined.

For a bug report, include your Obsidian version, operating system, steps to reproduce, expected and actual results, and a small synthetic example. Do not post private data or personal notes.

Please open an issue before implementing a pull request so the change can be discussed first.

If maintenance ends, this will be stated in the README. Any removal or transfer obligations agreed to with a listing service will also be followed. This candidate has not yet been submitted or entered into such an agreement.

## Development and tests

From the public-source root, install the pinned test dependencies and run the synthetic browser suite. Node.js 24 or later is required.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npx --no-install playwright install chromium
npm test
```

The suite uses the real Fullscreen and Popover APIs with a synthetic Canvas DOM. It does not replace testing inside Obsidian or on each operating system. CI has read-only repository permissions and runs tests only; it does not publish anything.

## Release files

Only `main.js`, `manifest.json`, and `styles.css` are required as release attachments and for plugin installation. Do not copy the full development tree, test dependencies, or CI files into the plugin folder.

## License

MIT. See LICENSE for details.
