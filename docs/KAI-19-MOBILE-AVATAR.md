# Mobile web and Avatar release scope

The published client in this repository is the responsive web application. There
is no native iOS or Android app build or store release. Chromium and WebKit
CI checks emulate compact and phone-size viewports against a fixture backend.
Neither engine check certifies a real phone, iOS Safari, or Android Chrome.

## Avatar Settings

Avatar Settings stores Brand-level style, background, and voice preferences as
a draft. The media previews are existing design illustrations, not uploaded
identity media or generated results. Saving cannot upload, enroll, clone, render,
or publish. Even if a provider reports capability, this Settings screen offers
no private clip generation action.

A private test rollout would require opt-in authorization, a confirmed provider
configuration and verified test-only storage; document access, deletion,
retention and isolation before collecting any media. No such pipeline is enabled.

## Phone release checks still due on hardware

Confirm on iOS Safari and Android Chrome: sign in, switch test Brand, open
Home, Discover, Content, and Calendar, and verify scrolling, focus, touch targets,
and draft/reload behavior. Check Avatar Settings with store-and-reload of
preferences on a dedicated test Brand. Do not upload identity media, schedule, or
send a public item during smoke. Record device/browser version and observed
result before claiming real device support.
