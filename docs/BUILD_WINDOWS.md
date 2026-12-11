# Build the store APK on Windows (Android Studio)

The other way to get the signed YAWA ZONE APK for the Solana dApp Store, without GitHub secrets.
Everything runs on your own computer; your keystore never leaves it.

## Once: install the tools

1. **Git**: <https://git-scm.com/download/win> (defaults are fine).
2. **Node.js 24**: <https://nodejs.org> (the "LTS" installer, version 24 or newer).
3. **Android Studio**: <https://developer.android.com/studio>. Open it once and let the setup
   wizard install the Android SDK (Standard install).
4. In Android Studio: **More Actions → SDK Manager** (or **Tools → SDK Manager**):
   - **SDK Platforms** tab: tick **Android 17 (API 37)**.
   - **SDK Tools** tab: tick **Android SDK Build-Tools** and **Android SDK Platform-Tools**.
   - Press **Apply** and accept the licences.

## Once: get the code

Open **PowerShell** and run:

```powershell
cd $HOME\Documents
git clone https://github.com/jossyd11/chronicle-of-chagy.git
cd chronicle-of-chagy
```

## Every release: build the APK

In PowerShell, inside the `chronicle-of-chagy` folder:

```powershell
git pull
powershell -ExecutionPolicy Bypass -File scripts\build-release.ps1 -Keystore "C:\path\to\yawa-zone-dappstore.keystore"
```

Use the real path of your keystore file. (In File Explorer, Shift + right-click the file →
**Copy as path**, then paste it between the quotes.)

The script asks for your keystore password and key password. **Nothing shows while you type**:
type it and press Enter. For the key password, just press Enter if it is the same.

It then installs packages, builds the game in store mode, builds and signs the APK (the first
time takes 10 minutes or more while Gradle downloads what it needs), and checks the result.
At the end it prints:

```
DONE: C:\Users\you\Documents\chronicle-of-chagy\out\YAWA-ZONE-1.0.0-1.apk
```

That file is what you upload in the Publisher Portal (publish.solanamobile.com → Releases →
New Version). The signature check above it should show `Verifies` and your name in the
`certificate DN` line.

## If something goes wrong

| Message | Fix |
|---|---|
| `Java not found` | Android Studio is installed somewhere else: add `-Jdk "D:\Android Studio\jbr"` (its `jbr` folder). |
| `Android SDK not found` | Open Android Studio once, or add `-Sdk "<folder>"` (shown in SDK Manager as *Android SDK Location*). |
| `Node.js ... too old` / not installed | Install Node.js 24 and open a new PowerShell window. |
| `keytool could not open alias` | Wrong password, or a different alias: run `keytool -list -keystore "<file>"` (it asks for the password) and add `-Alias <name>`. |
| `running scripts is disabled` | Use the exact command above, which starts with `powershell -ExecutionPolicy Bypass`. |
| A Gradle error mentioning `platforms;android-37` or licences | Install API 37 in SDK Manager (step 4 above) and run the script again. |

For the next update: raise `chagy.androidVersionCode` in `package.json` by 1 (and `version` for a
new version name), commit, then `git pull` and run the script again. Always sign with the same
keystore.
