# Security policy

## Reporting a vulnerability

Please do **not** report a security problem in a public issue, pull request or
forum post.

Report it privately through GitHub instead: open the **Security** tab of this
repository, then **Report a vulnerability**.

No such button? Private reporting is not enabled yet: open an issue that only
asks the maintainers for a private contact, without any detail of the problem,
and send the report there.

Include, when you can:

- the version of the integration and of Gladys;
- what an attacker can do, and the steps to reproduce it;
- the log lines that help (remove tokens, passwords and addresses first).

The fix ships as a new version of the integration, and the advisory is
published once users can update.

## Supported versions

Only the latest release receives security fixes: update the integration from
Gladys before reporting a problem.

## Scope

In scope: the code of this repository and the Docker image it publishes, in
particular:

- the receiver (`receiver` sub-container), which listens for the shortcuts on a
  port Gladys publishes on the host: a request without the secret token
  (compared in constant time, one token per request) is refused (401) and
  never forwarded; once a sender has spent its refusal budget, its requests
  get 429 without any comparison, so guessing the token stays at about one
  try per second; requests are size- and rate-limited;
- the Gladys Plus webhook, whose public URL (built by Gladys) contains the Open
  API key of the user: the token of the integration is required there too, and
  neither is ever logged;
- `/data/shortcuts-history.json`, the only file written: the last 20 shortcuts
  received (name, text, number, sender, time). The token is never written
  there.

The secret token is stored by Gladys in the configuration of the integration,
sent to the receiver over the private network of the integration, and never
logged.

Out of scope: Gladys Assistant itself (see its
[security policy](https://github.com/GladysAssistant/Gladys/security/policy)),
the Shortcuts app, and Gladys Plus.
