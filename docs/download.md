---
title: Download
---

[Price PoE2 Checker releases](https://github.com/DiabloodOfficial/Price-PoE2-Checker/releases)

When a release is available, choose the installer for automatic updates on Windows or the portable version for manual updates. This fork has its own release channel.

### Requirements

- PoE display mode
  - ✔ Windowed Fullscreen, Windowed
  - ❌ Fullscreen
- PoE language
  - ✔ English, Russian, Portuguese, French, German, Spanish, Korean, Traditional Chinese, Japanese, Thai
  - ❌ Simplified Chinese, Turkish

Translation status for each language:

[![Translation status](https://translate.codeberg.org/widget/exiled-exchange-2/exiled-exchange-2/multi-auto.svg)](https://translate.codeberg.org/engage/exiled-exchange-2/)

No Administrator rights required, but\
⚠ **If you run PoE client as Admin, OS security boundaries take effect.
In order for Price PoE2 Checker to have access to the PoE window, it must be started with Administrator rights.**

❌ **Not compatible with "GeForce Now" or any other cloud gaming service that do not forward clipboard data.**

---

### Moving from POE1/Awakened PoE Trade

**IMPORTANT:** If you are following this, all steps are required. Most problems occur with not doing step 7.

1. Download latest release from above
2. Run installer
3. Run Price PoE2 Checker
4. Launch PoE2 to generate correct files
5. Quit PoE2 and Price PoE2 Checker after seeing the banner popup that Price PoE2 Checker loaded
6. Copy `apt-data` from `%APPDATA%\awakened-poe-trade` to `%APPDATA%\price-poe2-checker` to copy your previous settings
  - Resulting directory structure should look like this:
  - `%APPDATA%\price-poe2-checker\apt-data\`
    - `config.json`
7. **IMPORTANT:** Edit `config.json` and change the value of "windowTitle": "Path of Exile" to instead be "Path of Exile 2", otherwise it will open only for poe1
8. Start Price PoE2 Checker and PoE2
