U=https://nour-planner.nour-planner.workers.dev
adb shell settings put global hide_error_dialogs 1
adb shell "echo '_ --disable-fre --no-default-browser-check --no-first-run --disable-digital-asset-link-verification-for-url=\"$U\"' > /data/local/tmp/chrome-command-line"
adb shell am set-debug-app --persistent com.android.chrome
adb install out/app-release.apk
python3 apk/essai.py
