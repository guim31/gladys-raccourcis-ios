# iOS Shortcuts for Gladys Assistant

Gladys Assistant integration that runs Gladys scenes from the **Shortcuts** app
of iPhone, iPad, Mac and Apple Watch, and so with **Siri** ("Hey Siri,
Goodnight"), the Home Screen, the Control Center or the automations of iOS. The
shortcut calls a URL of the integration with the "Get Contents of URL" action,
without any cloud service at home:

- the scene trigger **Shortcut received**, filtered by the name of the shortcut
  (and its sender), with the text, the number, the sender and the time it sent
  as variables of the scene;
- the scene action **Answer the shortcut**: the shortcut waits (parameter
  `wait`) and gets the text back in its JSON answer, for Siri to say ("It is
  21 °C in the living room");
- a device **iOS Shortcuts** with the last shortcut and the last text received,
  a dashboard widget with the last shortcuts, and an action of the
  configuration screen that simulates a shortcut to test a scene.

**Developed without the hardware: feedback welcome.** The tests replay the
requests of the Shortcuts app (GET, JSON, form, bearer) against the real
receiver, and the Docker image was run under the sandbox constraints of Gladys
and called with `curl`; it has not run with a real iPhone nor on a real Gladys
instance yet. Please report how it works on
[the issues](https://github.com/guim31/gladys-raccourcis-ios/issues).

## Requirements

- Gladys Assistant 5.2.0 or later (sub-container ports and Gladys Plus
  webhooks).
- The Shortcuts app (iOS 13 or later, iPadOS, macOS 12 or later, watchOS).
- To run shortcuts away from home: Gladys Plus, a VPN, or a reverse proxy in
  HTTPS.

## Installation

In Gladys: **Integrations → Install from GitHub**, address
`https://github.com/guim31/gladys-raccourcis-ios`. Then choose a secret token
in the configuration: the configuration screen shows the URL of the shortcut,
step by step. Details in [docs/en.md](docs/en.md).

## How it works

- A small `receiver` sub-container publishes an HTTP port (picked by Gladys) and
  accepts `GET` or `POST` (JSON or form) requests carrying the secret token (a
  `token` parameter of the query or the body, or `Authorization: Bearer`),
  compared in constant time. It hands the shortcut to the main container over
  the private network of the integration, and returns its JSON answer.
- From anywhere, the Gladys Plus webhook `shortcut` (sync mode) relays the same
  requests; the token is required there too, and Gladys waits 4 seconds at most
  for the answer of a scene.
- The main container fires the scene trigger, publishes the states of the
  device, and, when the shortcut sends `wait`, keeps the request open until a
  scene answers it (25 seconds at most).

## Limits

- Two shortcuts per second per phone, ten per second in all; 10 shortcuts
  waiting for an answer at once.
- Nothing is buffered: when Gladys is unreachable the shortcut gets an error,
  its scenes never start minutes later.
- Opening the port on the Internet without HTTPS is not recommended: the token
  travels in the request. Use Gladys Plus, a VPN or a reverse proxy in HTTPS.

## Development

```bash
npm ci
npm run format:check && npm run lint && npm test
npx -y github:GladysAssistant/integration-store --skip-image-check .
```

See [CLAUDE.md](CLAUDE.md) for the project rules and the notes on the
shortcuts.

## Credits

- The "Get Contents of URL" action of Apple's Shortcuts app, as documented in
  the [Shortcuts User Guide](https://support.apple.com/guide/shortcuts/welcome/ios).
  In Home Assistant the same need is met by the
  [webhook trigger](https://www.home-assistant.io/docs/automation/trigger/#webhook-trigger)
  of automations (Apache 2.0); no code of it is used here. The requests of the
  fixtures are written from that documentation, the token is invented.
- Built from the official
  [Gladys integration template](https://github.com/GladysAssistant/integration-template-js)
  and on the architecture of [gladys-geofency](https://github.com/guim31/gladys-geofency)
  (receiver sub-container and Gladys Plus webhook).
- Cover: the official icon of the Shortcuts app (Apple Inc.), from
  [Wikimedia Commons](<https://commons.wikimedia.org/wiki/File:Shortcuts_(iOS_26)_app_icon.png>)
  (public domain, too simple for copyright). Shortcuts, Siri, iPhone, iPad, Mac
  and Apple Watch are trademarks of Apple Inc.

Not affiliated with Apple.

## License

Apache-2.0, see [LICENSE](LICENSE).
