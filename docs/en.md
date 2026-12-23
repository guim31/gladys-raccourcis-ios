# iOS Shortcuts

Run Gladys scenes from the **Shortcuts** app of iPhone, iPad, Mac and Apple Watch, and so
with **Siri** ("Hey Siri, Goodnight"), from the Home Screen, the Control Center or an
automation of iOS (an alarm stopped, a CarPlay connection, an NFC tag...). The shortcut calls
Gladys with the "Get Contents of URL" action; Gladys fires the scene trigger "Shortcut
received", with the name of the shortcut, a text and a number. A scene can even answer: the
shortcut gets the text back, and Siri says it.

> Developed without the hardware: feedback welcome. The integration was written and tested
> against the requests the Shortcuts app sends, without an iPhone at hand. Tell us how it goes
> on [GitHub](https://github.com/guim31/gladys-raccourcis-ios/issues).

## What you need

- Gladys 5.2 or later.
- An iPhone, iPad, Mac or Apple Watch with the Shortcuts app (built in since iOS 13).
- At home: the phone on the same network as Gladys (Wi-Fi of the house). Away from home: Gladys
  Plus, a VPN or a reverse proxy (see "Away from home" below).

## Getting started

### 1. Install the integration

Integrations → search for "iOS Shortcuts" → Install. The integration starts a second small
container, `receiver`, which listens for the shortcuts on a port Gladys chooses.

### 2. Choose a token

In the configuration of the integration, choose a **secret token** of 12 characters at least
(letters and digits, no space: it goes in a URL) and save. Every shortcut sends it; a request
without it is refused.

### 3. Create the shortcut

The configuration screen shows the URL to use, with the address and the port of your Gladys,
for example `http://192.168.1.20:41235/shortcut`. In the Shortcuts app:

1. Tap **+** (new shortcut), name it, for example **Goodnight**.
2. **Add Action** → search for **Get Contents of URL**.
3. In the URL field, type the URL of the configuration screen followed by
   `?shortcut=Goodnight&token=` and your token.

That is a complete shortcut: run it, and the scenes whose trigger is "Shortcut received" with
the name `Goodnight` start. The action shows the URL in blue, and "Show More" unfolds Method,
Headers and Request Body.

To send a text or a number, unfold **Show More**:

1. **Method**: POST.
2. **Request Body**: JSON.
3. **Add new field** → Text, key `shortcut`, value `Goodnight`; again for `text` (for example
   the variable of a "Dictate Text" action placed before) and, as Number, `number`.

The token can then stay in the URL (`?token=...`), or go in a Text field `token`, or in a header
`Authorization` with the value `Bearer` followed by a space and the token.

### 4. Ask Siri

Siri runs a shortcut by its name: "Hey Siri, Goodnight". The shortcut also shows up in the
Shortcuts widget, on the Apple Watch and in the automations of the Shortcuts app (Automation tab
→ +), which run it on an event of the phone.

## Parameters

| Parameter  | Where               | What                                                             |
| ---------- | ------------------- | ---------------------------------------------------------------- |
| `shortcut` | query, JSON or form | Name of the shortcut, required, 100 characters at most           |
| `text`     | query, JSON or form | Free text (a dictated sentence...), cut at 1000 characters       |
| `number`   | query, JSON or form | A number; `21.5` and `21,5` are both read                        |
| `sender`   | query, JSON or form | Who runs it (a person, a phone), 64 characters at most           |
| `wait`     | query, JSON or form | Seconds to wait for the answer of a scene: 0 (default) to 25     |
| `token`    | query, JSON or form | The secret token (or the header `Authorization: Bearer <token>`) |

A name with spaces or accents is easier in the JSON body than in the URL.

## The answer

Gladys always answers in JSON, for example:

```json
{ "ok": true, "shortcut": "Goodnight", "text": "Sent to Gladys.", "answered": false }
```

`text` is what the shortcut can show or have Siri say: add **Get Dictionary Value** (key
`text`), then **Speak Text** or **Show Result**. Without `wait`, the answer comes at once with
the default text. With `wait` (for example 5 in the JSON), Gladys keeps the request open until a
scene answers it with the action "Answer the shortcut", and `text` is that answer (`answered`
is then `true`). Without an answer within `wait` seconds, the default text comes back.

On an error, `ok` is `false`, `error` gives the code and `text` the explanation, in the language
of the configuration: missing token (401), missing `shortcut` or unreadable `number` (400), too
many shortcuts at once (429), integration not ready (503).

## Away from home

The URL of the configuration screen only works on the network of the house.

- **Gladys Plus**: create an Open API key in Gladys Plus (Settings → Open API) and paste it in the "Gladys Plus webhooks" block at the bottom of the configuration screen. The block then shows a public URL (it contains your Gladys Plus Open API key, keep it private). Use it in the
  shortcut followed by `?token=` and your token. The parameters are the same; Gladys waits 4
  seconds at most there for the answer of a scene (`wait` is capped at 4). An answer Gladys
  could not give comes back with the status 424.
- **VPN** (WireGuard, Tailscale...): the URL of the house works as is.
- **Reverse proxy**: expose the port of the receiver in HTTPS only (the token travels in the request). Every request then comes from the address of the proxy: wrong tokens sent to it (about one per second) also slow down your phones.

The address shown by the configuration screen is the one your browser uses to reach Gladys:
open it from the network of the house to get the local address.

## The device

The integration offers one device, **iOS Shortcuts**, in the Discovery tab. Added to Gladys, it
shows:

- **Last shortcut**: the name of the last shortcut received, with its sender when it sends one;
- **Last text received**: the `text` of the last shortcut that sent one (cut at 200
  characters).

The scenes do not need the device: the trigger carries everything.

## Dashboard

The widget **Last shortcuts** lists the last five shortcuts received, newest first: their name,
time and sender, and a green badge when a scene answered. Tapping one shows its text and number.
The setting "Show the text and the number" hides them on a dashboard others see.

## Scenes

### Trigger

**Shortcut received**: a shortcut called Gladys. Filters: the name of the shortcut and the
sender, exact (case counts), empty for any. Variables for the actions: name of the shortcut, text
received, number received, sender and time.

### Action

**Answer the shortcut**: the text the shortcut gets back, for Siri to say. The text accepts the
variables of the scene, for example `It is {{0.0.last_value}} °C in the living room` after an
action that reads the temperature sensor. It answers the oldest shortcut still waiting, or the one whose name is given: put the variable "Name of the shortcut" of the trigger in that field to answer exactly the shortcut that started the scene. The shortcut must send `wait`, otherwise nobody waits and the action fails.

### Scene ideas

- "Hey Siri, Goodnight": turn off the lights, close the shutters, arm the alarm.
- "Hey Siri, temperature": read the temperature sensor, then "Answer the shortcut" with the
  value; the shortcut says it.
- An iOS automation "when I stop the alarm" runs a shortcut `Wake up`: heating and coffee maker.
- A shortcut "Note for the house" dictates a sentence (Dictate Text) and sends it as `text`: the
  scene sends it as a message to the family, with the variable "Text received".

## Testing without the phone

In the configuration of the integration, the action **Simulate a shortcut** fires "Shortcut
received" as if the phone had sent it (sender "Gladys"): enough to test a scene. From a computer
of the network, `curl "http://<gladys>:<port>/shortcut?shortcut=Test&token=<token>"` does the
same through the receiver.

## Troubleshooting

- **The shortcut shows "Wrong or missing token."**: the token of the URL is not the one of the
  configuration (case counts).
- **"The integration ... is not ready"**: the integration is starting or stopped; check it is
  running in Integrations.
- **Nothing happens and the shortcut waits**: the phone is not on the network of the house, or
  the port is wrong (the configuration screen shows the right one once the integration runs).
- **The scene does not start**: the name of the trigger must be exactly the `shortcut` sent;
  check the widget, which shows the name received.
- **Siri says "Sent to Gladys." instead of the answer**: add `wait` to the shortcut, and check
  that the scene reaches "Answer the shortcut" within that time.

## Limits

- Two shortcuts per second per phone (ten at once at most); 25 seconds of wait at most (4 through
  Gladys Plus).
- The name of the shortcut is compared exactly (case and accents count).
- Nothing is buffered: if Gladys is unreachable, the shortcut gets an error, and its scenes do
  not start later.
- The integration does not see who runs a shortcut: send `sender` if it matters.
- The history (last 20 shortcuts, with their text) is kept under `/data` of the integration.
