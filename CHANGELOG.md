# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

### Added

- Run Gladys scenes from the iOS Shortcuts app and Siri: a shortcut calls the
  integration with the "Get Contents of URL" action (GET, or POST in JSON or
  form), with a secret token, at home or through Gladys Plus.
- Scene trigger "Shortcut received", filtered by the name of the shortcut and
  its sender, with the text, the number, the sender and the time as variables.
- Scene action "Answer the shortcut": the shortcut waits for it (parameter
  `wait`) and gets the text back in its JSON answer, for Siri to say.
- Device "iOS Shortcuts" with the last shortcut and the last text received.
- Dashboard widget "Last shortcuts".
- Action "Simulate a shortcut" in the configuration, to test a scene without
  the phone.
- The configuration screen shows the URL of the shortcut and the steps to
  create it, in English, French, German and Spanish.

[Unreleased]: https://github.com/guim31/gladys-raccourcis-ios/commits/main
