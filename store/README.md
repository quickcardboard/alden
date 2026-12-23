# Google Play listing

Upload `app-release.aab` (`npm run build:release`). Pictures in this folder:
`icon-512.png`, `feature-graphic-1024x500.png`, and the numbered phone screenshots.

- **App name:** Alden: Daily Log & To-Do
- **Category:** Productivity. **Contains ads:** no. **In-app purchases:** no.
- **Privacy policy:** https://quickcardboard.com/alden-app/privacy/
- **Terms of service** (only if a form asks): https://quickcardboard.com/alden-app/terms/
- **Website:** https://quickcardboard.com/alden-app/

**Short description** (80 characters at most)

> Your day, one line at a time. Logs and to-dos that sort themselves.

**Full description**

> Write a line and Alden sorts it. "Slept really well" becomes a log of your day. "Dentist Friday 3pm" becomes a to-do with its day, time and reminder.
>
> One timeline holds what you did and what's ahead: logs, notes, photos and to-dos. Tick something off and it becomes part of the day you did it.
>
> - Hold + and talk, and Alden writes it down
> - See your day, tick things off and add lines from the home screen widget
> - Reminders you can snooze or complete from the notification
> - To-dos that repeat, from every weekday to the second Tuesday of the month
> - Optional sync with the calendar on your phone
> - Now and then, a playful card about something Alden noticed in your log
> - A cat or a puppy, your colors, light and dark
>
> Your days stay yours. No account, no ads, no server: your entries are kept on your phone. You choose if a copy goes to a folder or to your own Google backup.

## Forms in Play Console

Suggested answers, from what the code does. Read each question as it is asked: the
wording changes, and the answers are the developer's own statement.

**Data safety**
- Does the app collect or share any of the required user data types? **No.** Alden
  sends nothing to us or to anyone for us; it makes no network requests itself.
- Things to weigh against Google's definitions: dictation hands sound to the
  phone's own speech service, calendar sync writes to the phone's own calendar, and
  the Google backup is Android's, in the person's own account. Each is started by
  the person, and the privacy policy describes all three.

**App content**
- App access: everything works without signing in.
- Target audience: 13 and over (not made for children).
- News, health, finance, government: no.
- Alarms permission: only `SCHEDULE_EXACT_ALARM`, which the person turns on. No declaration for `USE_EXACT_ALARM` is needed.

**Order of work**
1. Create the app in Play Console; keep Play App Signing on.
2. Closed testing: upload the bundle and add testers. Personal accounts made after
   November 13, 2023 need 12 testers opted in for 14 days in a row.
3. Apply for production.
