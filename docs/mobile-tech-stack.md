# Choosing the mobile tech stack

December 2026. Covers Android now and iOS later.

## Decision

**Build the native app in React Native with Expo.**

- **It performs well enough.** In our test it was smooth on a fast phone and usable on a slow one. The slow-phone problems we found are mostly in our app code and can be fixed.
- **It reuses the most work.** The calculators (about 15,900 lines of TypeScript), the shared API package and about 3,000 lines of the earlier React Native app carry over.
- **It covers Android and iOS from one codebase**, in the language the web app already uses.

**Choose Kotlin Multiplatform (KMP) instead if** speed on cheap Android phones matters most and someone on the team will own a Kotlin codebase. It is the fastest option on Android, but the screens have to be written again.

**Don't choose Flutter for this product.** It is a good framework, but it means a full rewrite in Dart, and the published tests we found don't show it beating React Native on startup or memory.

## Comparison

| | React Native + Expo | KMP + Compose | Flutter |
| --- | --- | --- | --- |
| Language | TypeScript | Kotlin | Dart |
| Reuse of our code | High: calculators, shared package, earlier app | Low: calculators can run in an embedded JavaScript engine | Very low |
| Android speed | Good | Best | Good |
| iOS speed | Good | About the same as React Native | Not compared here |
| Android download size (published test) | 15.8 MB | 2.0 MB | Not compared here |
| Maturity on iOS | Long established | Shared UI stable since May 2025 | Long established |
| Developers using it (2026 survey) | 40.9% | About 20%, rising fast | 37.7% |
| Main cost | Tuning for slow phones | New language, rewritten screens | New language, rewritten everything |

The survey is JetBrains' and allows several answers. JetBrains makes Kotlin, so its KMP figure may run high ([analysis](https://sharpnado.com/state-of-cross-platform-mobile-2026/)).

## Our React Native test

We ran a release build of the earlier app on two Android 15 emulators, using a local test server, a 50-message chat and a streamed answer of about 9 seconds.

| | Low-spec phone | High-spec phone |
| --- | --- | --- |
| Setup | 4 slow cores, about 2.5 GB RAM, 720p | 6 fast cores, 6 GB RAM, 1080p |
| First screen after launch | 1.6 s | 0.22 s |
| Chat ready after launch | 3.9 s | 0.55 s |
| Scrolling | 37 fps | 62 fps |
| While an answer streams | 28 fps | 44 fps |
| Memory | 230 MB | 233 MB |

Launch and frame-rate figures are medians.

**High-spec: it holds.** Scrolling is smooth. The streamed text arrives about 40 times a second, so 44 fps keeps up with it.

**Low-spec: usable, but needs work.** Launch is well under the 5 seconds that [Google counts as excessive](https://developer.android.com/topic/performance/vitals/launch-time). Scrolling is visibly uneven, and streaming falls behind the incoming text.

### What to fix if we go ahead

1. **Long chats can open in the wrong place.** On the high-spec phone, 6 of 15 launches never reached the newest answer. The one we inspected had stopped at answer 14 of 25.
2. **The keyboard covers the question box on Android**, so you can't see what you type.
3. **Streaming is too heavy on slow phones.** Update the text less often, and avoid redrawing the whole answer each time.
4. **Saved chats aren't stored on the phone**, so each one loads from the network.
5. **Tables show as raw text.** The web app has the same problem.
6. **Missing features:** continuing an old chat, calculator screens, study groups, document upload and case analysis. PDF viewing and redaction need native replacements.

### Will it be faster than the current app?

Not automatically. On the low-spec phone, the current web-based app launched at about the same speed (chat ready in 4.1 s) and was smoother while streaming (39 fps). Move to React Native for a native feel, better device features and a stronger iOS app, not for speed alone.

## Published results for the other options

We did not build Medeula in KMP or Flutter. These numbers come from other teams' apps, so don't compare them directly with ours.

**KMP vs React Native, same app built twice** ([Software Mansion, July 2026](https://swmansion.com/insights/we-built-the-same-app-in-kmp-and-react-native-here-s-what-we-found/)):

| Time to first screen | KMP | React Native |
| --- | --- | --- |
| Pixel 7 | 158 ms | 410 ms |
| Motorola Edge 60 | 245 ms | 527 ms |
| Huawei P40 Lite (older, slower) | 221 ms | 838 ms |
| iPhone 16 | 822 ms | 850 ms |

KMP wins clearly on Android. On iPhone they are nearly equal.

**All three on one budget-class Android phone** ([Qiita, September 2026](https://qiita.com/mitsuharu_e/items/20642e8f1a8de2a47b36), each embedded in a native app):

| | Native | KMP | Expo | Flutter |
| --- | --- | --- | --- | --- |
| Cold start | 161 ms | 169 ms | 198 ms | 212 ms |
| Memory after a search | 46 MB | 45 MB | 94 MB | 95 MB |

If we choose KMP, the calculators could stay in JavaScript through [Zipline](https://github.com/cashapp/zipline) or [quickjs-kt](https://github.com/dokar3/quickjs-kt). We have not tried this.

## Other options

| Option | Verdict |
| --- | --- |
| Two separate native apps (Kotlin and Swift) | Best result on each platform, but every feature is built twice. Too much for a small team. |
| [Expo DOM components](https://docs.expo.dev/guides/dom-components/) | Lets a React Native app show existing web screens. Useful for moving complex screens, such as case analysis, later. |
| [.NET MAUI](https://sharpnado.com/state-of-cross-platform-mobile-2026/) | Makes sense for C# teams. We have no C# code. |
| [Skip](https://skip.dev/blog/skip-is-free/) | One Swift codebase for both platforms. Free since January 2026, but a small community and no reuse for us. |
| [NativeScript](https://blog.nativescript.org/nativescript-9-2-announcement/) | Uses TypeScript and is still maintained, but far less used than React Native. |
| Lynx | From ByteDance. Promising, but its ecosystem is young. |
| [Tauri 2](https://federicocalo.dev/en/blog/tauri-mobile-android-ios) | Strong on desktop. Mobile plugins are limited. |
| [Installable web app](https://progressivewebapps.com/installation/trusted-web-activity/) | Cheapest route to Google Play, but it is still the website. |

## Next step

Before committing to the full move, fix items 1 to 3 above and test on two real phones: one budget Android phone and the S25.

- **If scrolling and streaming feel smooth on the budget phone,** continue with React Native.
- **If they still don't,** build only the chat screen in KMP and compare the two on the same phone.

## Limits of our test

- Emulators are not real phones. Graphics ran on the Mac, and heat and battery were not tested.
- The low-spec processor was about 4 to 5 times slower than the high-spec one. We estimate the cheapest phones run at about half the speed of our low-spec one, so test on a real one.
- The Mac was in use during the runs, so small differences are not meaningful.
- The chat server was local, so real network delays come on top.
- "Chat ready" means the newest answer had been laid out. The high-spec figure leaves out the 6 launches that never got there.
- iOS was not tested.
