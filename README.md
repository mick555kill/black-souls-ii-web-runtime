# Black Souls II on the Web

**[▶ Play the game in your browser](https://mick555kill.github.io/black-souls-ii-web-runtime/)**

Once the webpage is open, click **Select Game Folder** and choose the `BLACK SOULS II` folder that contains the `Game.rgss3a` file.

## Android offline

Install the signed BS2 Offline APK on Android 8 or newer with an up-to-date Android System WebView. Extract your game into a local folder on the phone. On each launch, tap **Select Game Folder** and choose the folder containing `Game.rgss3a` with its loose graphics and audio. Runtime assets ship in the APK. Manual saves and autosaves use the app's local WebView storage. Use **Saves** to transfer saves between the browser and the app.

To build, install Android SDK platform 35 and build-tools 35.0.0, set `ANDROID_HOME`, and run `bash android/build.sh` with a JDK and zip on PATH. The output is `android/out/BS2-Offline.apk`. Keep the signing key for future updates.
