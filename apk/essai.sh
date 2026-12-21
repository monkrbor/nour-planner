U=https://nour-planner.nour-planner.workers.dev
adb shell "echo '_ --disable-fre --no-default-browser-check --no-first-run --disable-digital-asset-link-verification-for-url=\"$U\"' > /data/local/tmp/chrome-command-line"
adb shell am set-debug-app --persistent com.android.chrome
adb shell dumpsys package com.android.chrome | grep -m1 versionName
adb install out/app-release.apk
shot(){ adb exec-out screencap -p > out/$1.png; }
adb shell monkey -p app.nourplanner -c android.intent.category.LAUNCHER 1
sleep 25; shot 1-ouverture
adb shell uiautomator dump /sdcard/u.xml; adb pull /sdcard/u.xml out/u1.xml
adb shell dumpsys activity activities | grep -E "topResumed|mFocusedApp" | head -3
adb shell input keyevent HOME; sleep 2; adb shell input swipe 500 1800 500 300; sleep 4; shot 2-icone
adb logcat -d | grep -iE "nourplanner|TrustedWeb|digital_asset|OriginVerif|FATAL" | tail -40 > out/log.txt; cat out/log.txt
