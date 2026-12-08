# Launch runbook: the real crew

For the owner, on launch day. You post one WhatsApp message with an invite link, then watch the first few days. Tasks: t64 (launch), t67 and t35 (open checks), t84 (this page).

## Before you post

Two checks still need your own phone. Do them first.

1. **t67, in-app browsers.** On a real iPhone and a real Android phone, open a join link from inside WhatsApp. Check that the guest session survives closing and reopening, and that *Save your account* works or shows a clear fallback. Google sign-in is blocked in many in-app browsers, so tell people to use the email link or open the link in Safari/Chrome.
2. **t35, phone drag.** On your phone, drag across days in your own row, then scroll the page starting from that row. Scrolling should still work.

If either fails, file the fix before inviting anyone.

## Pre-flight checklist

1. **Live site answers.** `curl -s -o /dev/null -w "%{http_code}\n" https://juholyde.github.io/snow-window/` prints `200`. (Checked 2026-12-08: 200.)
2. **Link preview tags are there.** The page has `og:title` "Snow Window — when can the crew ski?", a description, and `og:image` `https://juholyde.github.io/snow-window/art/share-card.jpg` (1200x630, also returns 200 as of 2026-12-08). Paste the plain site URL into a WhatsApp chat with yourself and check the card shows the title and the mountain picture. If it shows a bare link, WhatsApp cached the URL before the tags existed: add `?v=1` before the `#` (`.../snow-window/?v=1#join=<code>`) and try again.
3. **Test join in a clean browser profile.** Start a crew in your normal browser, copy its invite link, open it in a fresh profile or private window. Pick a name and emoji, join, mark a day, and see it appear on your side. Then delete the test crew (leave it, or rename it) so it does not count as real use.
4. **Check the guest limit** (next section) so you know how fast people can join.

## Where to copy the invite link

Start the crew on the live site: *Start a crew*, give it a name. Then open the crew sheet and tap **Copy invite link** (the same button shows on the empty board right after you make the crew). The link looks like `https://juholyde.github.io/snow-window/#join=<code>`. Paste it straight into WhatsApp. Anyone with it can join, up to 20 people. If it leaks, **Make a new link** in the crew sheet; the old link stops working.

## The WhatsApp message

Replace `<code>` with the real code from the copied link (or paste the whole copied link).

> Ski season! I made a board so we can find the days we're all free: https://juholyde.github.io/snow-window/#join=<code>
>
> Open it, pick a name and an emoji, then tap the days you could go (drag to fill a stretch). It takes a minute and needs no sign-up. The board shows where everyone overlaps.
>
> If it opens in a strange in-app window, use "Open in browser". Please mark your days by Sunday.

## Guest sign-in limit and staggering joins

Everyone is signed in as an anonymous guest on first visit. Supabase limits anonymous sign-ins per hour per IP address, and a crew on one wifi (or one mobile carrier address) shares one IP.

- The sandbox's local config (`~/projects/supabase-sandbox/supabase/config.toml`, `anonymous_users`) says **30 per hour per IP**. The hosted project's value is a dashboard setting and may differ. I could not read it. Check it: Supabase dashboard, project `nodpzopicnfevgmhaaot`, Authentication, Rate limits, "Anonymous sign-ins".
- A crew of 5 to 20 is well under 30 per hour, so a normal launch is fine. The risk is a crew plus testing on the same wifi, or friends who open the link several times in fresh browsers.
- If the limit hits, the app shows: "Too many new guests from this network right now. Try again in an hour, or sign in with your saved account." (`guest_limit`, `src/lib/store.ts` `ERROR_COPY`.)
- To stay clear: post to the group once, ask people to join over a few hours rather than all at the same minute, and do your own test joins before posting, not after. Anyone blocked can switch from wifi to mobile data (a different IP) or wait an hour.

## What to watch

Run from the repo root (needs the one-time `supabase link` from the README):

```bash
bun run usage
```

It prints counts only: `crews`, `members_with_days`, `trips`, `trips_on`, `trips_on_all_going`. Read-only, no names.

1. **Right after posting, then every few hours on day one.** `members_with_days` should climb toward the number of friends. A person who joined but marked nothing does not show here, so ask quietly if it sits low.
2. **Day 3 (t64's check).** Note how many joined, how many marked days, and where anyone stalled. Each stall becomes a task.
3. **Later.** `trips` and `trips_on` show whether the crew moves from days to a plan; `trips_on_all_going` shows trips everyone said yes to.

`usage` does not count joined-but-empty members or sign-in failures. For those, ask in the group.

## If something breaks

- **Site down (not 200).** Check the latest run of the deploy workflow in the GitHub repo (Actions). Re-run it if it failed. Tell the group "give me an hour".
- **"Too many new guests" for several people.** See the limit section: tell them to retry in an hour or use mobile data. Raise the limit in the dashboard only if it is clearly low.
- **Link preview is a bare URL.** Add `?v=1` before the `#` and resend.
- **"That invite link no longer works".** The link was reset or the code is wrong. Copy a fresh one from the crew sheet.
- **Google sign-in blocked in WhatsApp's browser.** Ask the person to open the link in Safari/Chrome, or use the email link.
- **Someone joined the wrong crew or a stranger got the link.** Crew sheet, remove the person, then **Make a new link**.
- **Someone lost their guest session** (cleared storage, new browser) and shows twice in the crew. If they saved an account they sign in with it and the old row is theirs again. If not, the old row is stale: open the crew sheet, tap **Remove** on it (the owner's remove-member action), then they join again from the invite link as new.
- **Crew full (20).** Start a second crew, or remove inactive people.
- **Anything else.** Screenshot it, then write it down as a task with what the person did and what they saw. Do not edit the database by hand.
