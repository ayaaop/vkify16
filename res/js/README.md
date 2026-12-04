# JavaScript layout

Keep the 2019 VK snapshot's filenames and feature boundaries where they map to
OpenVK. The folders describe responsibility, not how a script is loaded:

| Folder | Responsibility |
| --- | --- |
| `core` | Shared runtime (`common.js`), router, and asset bootstrap |
| `navigation` | Page behavior, site chrome, sidebar, search, and notifications |
| `social` | Profiles, wall, likes, friends, groups, and polls |
| `media` | Media catalogs, upload, playback, and viewers |
| `composer` | Attachment selection, previews, and shared editing controls |
| `messenger` | Messenger entry point and OpenVK renderer components |
| `settings` | Site and theme preferences |
| `ui` | Reusable controls, tooltips, and dialogs |
| `utils` | Shared loading, fetching, and upload helpers |
| `compat` | Bridges to OpenVK stock globals and behavior |

Shared scripts are listed in `tpl/_includeJS.latte`. Use
`vkify-route-files` for page-specific classic scripts and `stManager.add()`
for interaction-only assets. Keep the `module` flag for files with native
imports. Update the template, loader, and test paths together when moving an
entry point.
