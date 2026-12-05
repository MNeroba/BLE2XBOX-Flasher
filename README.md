# BLE2Xbox Flasher

Standalone browser-based USB installer for the BLE2Xbox Pro board (Waveshare ESP32-S3-LCD-1.47, 16 MB flash).

**No firmware is hosted here.** Pick your own local BIN or ZIP. The private firmware repository is not accessed, and files, credentials and flash backups are never uploaded.

## Use

1. Open https://mneroba.github.io/BLE2XBOX-Flasher/ in desktop Chrome or Edge.
2. Connect USB; if required, hold BOOT, tap RESET and release BOOT. Close other serial tools. Select the USB JTAG / serial debug port. The tool automatically reads chip and flash information, the partition table, OTA metadata and both application headers without selecting a firmware file or writing flash. Header identification is not full image verification.
3. Drag a local application BIN, merged BIN or ZIP anywhere onto the page, into the highlighted firmware drop zone, or use Browse files. Files can be inspected before connecting the device; flashing still requires a verified connection. Only one file is accepted at a time, and drops during a busy operation are ignored. The tool detects ESP32-S3 application headers, project/Pro version, image checksums, merged images and standard split bundles. If the ZIP has SHA256SUMS, matching entries are checked. Choose an image if several are present.
4. Review the recommended mode: Update for a recognized compatible boot-selected Pro application, Install for a blank partition table. An unknown layout, app or OTA state never automatically authorizes an update. Full installation requires an explicit complete image.
5. Download a full flash backup before updating or reinstalling. Prepare installation, review the plan and, for updates, confirm the running offset using the bootloader log ("Loaded app from partition at offset"). The tool rechecks the partition table and OTA metadata, verifies the full installed image and requires the confirmed running offset to match the boot-selected slot.
6. Confirm and flash. The flasher verifies read-back bytes and requests reboot. Check LCD, controller and Xbox connection after reboot.

The wizard keeps one stage open at a time. Device inspection advances to firmware selection; Continue advances to installation. Completed stages show OK and can be revisited before a write. Navigation is locked during USB operations. A verified write retains the completion summary until a new session is started. The animation respects reduced-motion preferences.

## Supported layout

| Partition | Address | Size |
| --- | --- | --- |
| NVS | 0x9000 | 24 KiB |
| PHY | 0xF000 | 4 KiB |
| OTA metadata | 0x10000 | 8 KiB |
| ota_0 | 0x20000 | 4 MiB |
| ota_1 | 0x420000 | 4 MiB |

Update writes only the selected app slot; it never erases all flash. Merged installation overwrites intervening sectors including NVS. A split bundle writes only its four known regions, but changes boot metadata and is not an update. This tool is for unencrypted, non-Secure-Boot devices and compatible firmware schemas; it cannot guarantee recovery if power is interrupted. Never flash an arbitrary image or restore a backup from another board. A backup contains sensitive secrets. A first installation or update is not proof of working firmware until the physical device boots.

## Development

Node.js 22:

~~~sh
npm install --ignore-scripts
npm test
npm run build
npm start
~~~

Open http://127.0.0.1:8080. esptool-js and fflate are bundled into same-origin static assets (no runtime CDN). No backend or API token is needed.

## GitHub Pages

In Settings → Pages → Build and deployment → Source select GitHub Actions. The workflow tests and builds on main before deploying. Private repositories need a GitHub plan that supports Pages; the Pages site may be public. The owner must enable Pages in repository settings; the workflow cannot change repository visibility. Expected URL: https://mneroba.github.io/BLE2XBOX-Flasher/ .

## Validation

Experimental 0.2.2. Host tests use synthetic ESP images, partition and OTA metadata and ZIP fixtures. Real USB connection, flash and reboot on Waveshare require physical validation. Do not use on a production device before that validation.

Dependencies: [esptool-js](https://github.com/espressif/esptool-js) (Apache-2.0), [fflate](https://github.com/101arrowz/fflate) (MIT), esbuild (MIT).
