# Browser testing

- Run browser tests only in the isolated local preview, using fictional chats and its separate preview storage.
- Use the Codex in-app browser for preview QA. Do not test in the user's actual Dia/Chrome browser or profile, and do not install, reload, navigate or interact with that browser as part of validation.
- Do not read or modify real tracked chats for testing. Keep test fixtures and screenshots in ignored `outputs/` and restore temporary preview data and browser overrides after QA.
- If a check requires the real browser/profile, state that limitation and leave that check to the user unless they explicitly request otherwise.
